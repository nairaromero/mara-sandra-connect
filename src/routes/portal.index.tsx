// Tela inicial do portal do cliente: "Meu acompanhamento". Lê só o que a RLS do
// cliente deixa (o próprio caso) — casos, linha do tempo (andamentos marcados
// visivel_cliente), perícias (pericias_do_caso) e documentos compartilhados.
// Somente leitura. Nada aqui decide acesso: isso é no banco.
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, Download, FileText, Loader2, MapPin } from "lucide-react";
import { clienteSemAceite } from "@shared/termos";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/lib/supabase";
import { lerLista } from "@/lib/leitura";
import { chaveDiaBR, dataHoraBR, hojeChaveBR } from "@/lib/fuso";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

export const Route = createFileRoute("/portal/")({
  component: PortalInicio,
});

interface Caso {
  id: string;
  tipo_beneficio: string | null;
  fase: string | null;
  status: string | null;
  natureza: string | null;
  created_at: string;
}
interface Andamento {
  id: string;
  titulo: string | null;
  descricao: string | null;
  data_evento: string | null;
  origem: string | null;
}
interface Pericia {
  fonte: string;
  id: string;
  titulo: string | null;
  start_at: string | null;
  local: string | null;
  tipo_evento: string | null;
  natureza: string | null;
}
interface Documento {
  id: string;
  nome_arquivo: string | null;
  tipo: string | null;
  created_at: string | null;
  download_cliente: boolean;
  storage_path: string | null;
}
interface Processo {
  esfera: string;
  numero: string;
}
interface CasoCompleto {
  caso: Caso;
  andamentos: Array<Andamento>;
  pericias: Array<Pericia>;
  documentos: Array<Documento>;
  processos: Array<Processo>;
}

const STATUS_ROTULO: Record<string, string> = {
  aguardando_documentos: "Aguardando documentos",
  em_analise: "Em análise",
  em_revisao: "Em revisão",
  em_andamento: "Em andamento",
  concluido_exito: "Concluído com êxito",
  concluido_sem_exito: "Concluído",
  arquivado: "Arquivado",
};
const FASE_ROTULO: Record<string, string> = {
  analise: "Em análise",
  admin: "No INSS (administrativo)",
  judicial: "Na Justiça",
  finalizado: "Finalizado",
};
// Setores (natureza do caso). O portal agrupa os casos do cliente por aqui e só
// mostra a caixa de um setor quando há caso nele. Ordem fixa; casos sem natureza
// conhecida caem em previdenciário (default da coluna).
const NATUREZA_GRUPOS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "previdenciario", label: "Previdenciário" },
  { key: "civel", label: "Cível" },
];

// Só o status (o estágio/esfera vai num chip próprio ao lado, de FASE_ROTULO,
// então aqui não cai no fallback de fase pra não duplicar).
function soStatus(status: string | null): string {
  return (status && STATUS_ROTULO[status]) || "Em andamento";
}

function PortalInicio() {
  const { usuario } = useAuth();
  const [dados, setDados] = useState<Array<CasoCompleto> | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // guarda contra setState pós-unmount: o gate de aceite desmonta esta tela no
  // meio do carregamento (redireciona para /portal/aceite).
  const montado = useRef(true);

  const carregar = useCallback(async () => {
    if (montado.current) setErro(null);
    try {
      const casos = await lerLista<Caso>(
        supabase.from("casos").select("id, tipo_beneficio, fase, status, natureza, created_at").order("created_at", { ascending: false }),
        "casos",
      );
      const montados = await Promise.all(
        casos.map(async (caso): Promise<CasoCompleto> => {
          const [andamentos, periciasRaw, documentos, processos] = await Promise.all([
            lerLista<Andamento>(
              supabase
                .from("andamentos")
                .select("id, titulo, descricao, data_evento, origem")
                .eq("caso_id", caso.id)
                .order("data_evento", { ascending: false })
                .limit(50),
              "andamentos",
            ),
            lerLista<Pericia>(supabase.rpc("compromissos_do_caso", { p_caso_id: caso.id }), "compromissos"),
            lerLista<Documento>(
              supabase
                .from("documentos")
                .select("id, nome_arquivo, tipo, created_at, download_cliente, storage_path")
                .eq("caso_id", caso.id)
                .order("created_at", { ascending: false }),
              "documentos",
            ),
            lerLista<Processo>(supabase.rpc("processos_do_caso", { p_caso_id: caso.id }), "processos"),
          ]);
          // só os compromissos de hoje em diante, pelo calendário de Brasília
          // (o cliente quer a próxima, não o histórico). Chave YYYY-MM-DD do
          // fuso.ts — nada de new Date()/Date.now() cru decidindo o dia.
          const hoje = hojeChaveBR();
          const pericias = periciasRaw
            .filter((p) => p.start_at && chaveDiaBR(p.start_at) >= hoje)
            .sort((a, b) => (a.start_at! < b.start_at! ? -1 : 1));
          return { caso, andamentos, pericias, documentos, processos };
        }),
      );
      if (montado.current) setDados(montados);
    } catch (e) {
      if (montado.current) setErro(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    montado.current = true;
    void carregar();
    return () => {
      montado.current = false;
    };
  }, [carregar]);

  async function baixar(doc: Documento) {
    if (!doc.storage_path) return;
    const { data, error } = await supabase.storage.from("documentos").createSignedUrl(doc.storage_path, 60);
    if (error || !data) {
      setErro(`não consegui abrir o documento: ${error?.message ?? "sem acesso"}`);
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  // Ciência leve ainda não dada → vai para a tela de aceite (dentro do layout
  // do portal). É gate de EXPERIÊNCIA, não de segurança: o dado é do PRÓPRIO
  // titular (a RLS não exige a ciência), então não há exposição indevida — só
  // não mostramos o acompanhamento antes de a pessoa dar a ciência.
  if (clienteSemAceite(usuario)) return <Navigate to="/portal/aceite" replace />;

  if (erro) {
    return (
      <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        Não consegui carregar o seu acompanhamento: {erro}{" "}
        <button type="button" className="underline" onClick={() => void carregar()}>
          Tentar de novo
        </button>
      </p>
    );
  }
  if (dados === null) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando o seu acompanhamento…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="font-serif text-2xl font-semibold">Meu acompanhamento</h1>
        <p className="text-sm text-muted-foreground">
          Acompanhe aqui o andamento do seu caso, as próximas perícias e os documentos que o escritório compartilhou com você.
        </p>
      </header>

      {dados.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-background p-8 text-center text-sm text-muted-foreground">
          Ainda não há um caso para acompanhar por aqui. Assim que o seu caso estiver disponível, ele aparece nesta tela.
        </div>
      ) : (
        NATUREZA_GRUPOS
          .map((g) => ({ ...g, itens: dados.filter((d) => (d.caso.natureza ?? "previdenciario") === g.key) }))
          .filter((g) => g.itens.length > 0)
          .map((g) => (
            <section key={g.key} className="space-y-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.label}</h2>
              {g.itens.map(({ caso, andamentos, pericias, documentos, processos }) => (
          <Card key={caso.id}>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1">
                <CardTitle className="text-lg">{caso.tipo_beneficio ?? "Seu caso"}</CardTitle>
                {processos.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    {processos.map((pr, i) => (
                      <span key={i} className="font-mono">
                        {pr.esfera === "judicial" ? "Processo" : "Requerimento"} {pr.numero}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 self-start sm:self-auto">
                {caso.fase && FASE_ROTULO[caso.fase] && (
                  <Badge variant="outline">{FASE_ROTULO[caso.fase]}</Badge>
                )}
                <Badge variant="secondary">{soStatus(caso.status)}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Próximos compromissos (perícia e audiência) */}
              {pericias.length > 0 && (
                <section className="space-y-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <CalendarClock className="h-4 w-4 text-primary" /> Próximos compromissos
                  </h2>
                  <ul className="space-y-2">
                    {pericias.map((p) => {
                      const ehAudiencia = p.tipo_evento === "audiencia";
                      const rotulo = ehAudiencia ? "Audiência" : "Perícia";
                      return (
                      <li key={`${p.fonte}-${p.id}`} className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-medium">{p.start_at ? dataHoraBR(p.start_at) : "Data a confirmar"}</div>
                          <Badge variant="outline" className="shrink-0 text-[10px]">{rotulo}</Badge>
                        </div>
                        <div className="text-muted-foreground">{p.titulo ?? rotulo}</div>
                        {p.local && (
                          <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                            <MapPin className="h-3 w-3" /> {p.local}
                          </div>
                        )}
                      </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {/* Linha do tempo */}
              <section className="space-y-2">
                <h2 className="text-sm font-semibold">Linha do tempo</h2>
                {andamentos.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Ainda não há novidades compartilhadas no seu caso.</p>
                ) : (
                  <ol className="space-y-3 border-l border-border pl-4">
                    {andamentos.map((a) => (
                      <li key={a.id} className="relative">
                        <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-primary" />
                        <div className="text-xs text-muted-foreground">{a.data_evento ? dataHoraBR(a.data_evento) : ""}</div>
                        <div className="text-sm font-medium">{a.titulo ?? "Atualização"}</div>
                        {a.descricao && <div className="text-sm text-muted-foreground">{a.descricao}</div>}
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              {/* Documentos */}
              {documentos.length > 0 && (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold">Documentos</h2>
                  <ul className="space-y-2">
                    {documentos.map((d) => (
                      <li key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="truncate">{d.nome_arquivo ?? "Documento"}</span>
                        </span>
                        {d.download_cliente && (
                          <Button size="sm" variant="outline" className="shrink-0" onClick={() => void baixar(d)}>
                            <Download className="mr-1.5 h-3.5 w-3.5" /> Baixar
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </CardContent>
          </Card>
              ))}
            </section>
          ))
      )}
      <PreferenciaLembretes />
    </div>
  );
}

// Opt-out dos lembretes por e-mail (perícia/audiência). Lê/grava a preferência
// do próprio cliente pelas RPCs get/set_lembrete_cliente (recebe por padrão).
function PreferenciaLembretes() {
  const [receber, setReceber] = useState<boolean | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    void supabase.rpc("get_lembrete_cliente").then(({ data, error }) => {
      if (vivo && !error) setReceber(data !== false);
    });
    return () => {
      vivo = false;
    };
  }, []);

  async function alternar(v: boolean) {
    setSalvando(true);
    const { error } = await supabase.rpc("set_lembrete_cliente", { p_receber: v });
    setSalvando(false);
    if (error) {
      toast.error("Não consegui salvar", { description: error.message });
      return;
    }
    setReceber(v);
    toast.success(v ? "Você vai receber os lembretes por e-mail." : "Lembretes por e-mail desligados.");
  }

  if (receber === null) return null;
  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-3 py-4">
        <div className="min-w-0">
          <div className="text-sm font-medium">Lembretes por e-mail</div>
          <div className="text-xs text-muted-foreground">Avisamos você antes das suas perícias e audiências.</div>
        </div>
        <Switch
          checked={receber}
          disabled={salvando}
          onCheckedChange={(v) => void alternar(v === true)}
          aria-label="Lembretes por e-mail"
        />
      </CardContent>
    </Card>
  );
}
