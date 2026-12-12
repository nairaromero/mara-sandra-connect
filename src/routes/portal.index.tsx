// Tela inicial do portal do cliente: "Meu acompanhamento". Lê só o que a RLS do
// cliente deixa (o próprio caso) — casos, linha do tempo (andamentos marcados
// visivel_cliente), perícias (pericias_do_caso) e documentos compartilhados.
// Somente leitura. Nada aqui decide acesso: isso é no banco.
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { CalendarClock, Download, FileText, KeyRound, Loader2, MapPin, UploadCloud } from "lucide-react";
import { clienteSemAceite } from "@shared/termos";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/lib/supabase";
import { definirSenhaClientePortal } from "@/lib/documentos/senha-meu-inss";
import { lerLista } from "@/lib/leitura";
import { chaveDiaBR, dataBR, dataHoraBR, hojeChaveBR } from "@/lib/fuso";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  visivel_cliente: boolean;
  solicitacao_id: string | null;
  conferido_em: string | null;
}
interface Solicitacao {
  id: string;
  descricao: string | null;
  tipo: string | null;
  // lista de documentos do pedido [{tipo, label}] — o label já é o nome amigável
  tipos: Array<{ tipo: string; label: string }> | null;
  prazo_at: string | null;
}

// Nome amigável do pedido: a descrição, senão os rótulos dos documentos, senão o tipo.
function rotuloPedido(s: Solicitacao): string {
  const desc = s.descricao?.trim();
  if (desc) return desc;
  const labels = (s.tipos ?? []).map((t) => t.label).filter(Boolean);
  if (labels.length > 0) return labels.join(", ");
  return s.tipo || "Documento";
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
  solicitacoes: Array<Solicitacao>;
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

// O cliente envia um documento (pedido ou espontâneo): sobe o arquivo ao Storage
// (policy do cliente) e registra a metadata pela RPC (entra "a conferir"). A equipe
// confere. solicitacaoId null = envio espontâneo (sem pedido).
function EnviarDocumento(props: { casoId: string; solicitacaoId: string | null; tipo: string | null; rotulo?: string; onEnviado: () => void }) {
  const [enviando, setEnviando] = useState(false);
  async function handle(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setEnviando(true);
    try {
      const safe = file.name.replace(/[^\w.-]+/g, "_").slice(-100);
      const path = `${props.casoId}/${crypto.randomUUID()}-${safe}`;
      const up = await supabase.storage.from("documentos").upload(path, file);
      if (up.error) throw up.error;
      const { data: docId, error } = await supabase.rpc("cliente_enviar_documento", {
        p_caso_id: props.casoId,
        p_storage_path: path,
        p_nome: file.name,
        p_tipo: props.tipo ?? "outro",
        p_solicitacao_id: props.solicitacaoId,
      });
      if (error) throw error;
      // Avisa a equipe por e-mail (fire-and-forget; a function decide se envia).
      if (docId) {
        supabase.functions.invoke("notify-coleta-cliente", { body: { documento_id: docId } }).catch(() => {});
      }
      toast.success("Documento enviado! A equipe vai conferir.");
      props.onEnviado();
    } catch (err) {
      toast.error("Não consegui enviar", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setEnviando(false);
    }
  }
  return (
    <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted">
      <input type="file" className="hidden" onChange={handle} disabled={enviando} />
      {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
      {props.rotulo ?? "Enviar"}
    </label>
  );
}

// O cliente troca a senha do Meu INSS a pedido do escritório: digita a nova senha
// e ela vai criptografada pela RPC (cliente_definir_senha_meu_inss). Write-only —
// nunca mostramos a senha, nem a pedimos por e-mail.
function TrocarSenhaInss(props: { solicitacaoId: string; onFeito: () => void }) {
  const [senha, setSenha] = useState("");
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    const s = senha.trim();
    if (!s) {
      toast.error("Digite a nova senha.");
      return;
    }
    setSalvando(true);
    try {
      await definirSenhaClientePortal(props.solicitacaoId, s);
      toast.success("Senha atualizada! O escritório foi avisado.");
      setSenha("");
      props.onFeito();
    } catch (err) {
      toast.error("Não consegui salvar", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setSalvando(false);
    }
  }
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <input
        type="password"
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
        placeholder="Nova senha do Meu INSS"
        autoComplete="new-password"
        className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm"
      />
      <Button size="sm" className="shrink-0" onClick={() => void salvar()} disabled={salvando || !senha.trim()}>
        {salvando ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <KeyRound className="mr-1.5 h-3.5 w-3.5" />}
        Salvar nova senha
      </Button>
    </div>
  );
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
          const [andamentos, periciasRaw, documentos, solicitacoes, processos] = await Promise.all([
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
                .select("id, nome_arquivo, tipo, created_at, download_cliente, storage_path, visivel_cliente, solicitacao_id, conferido_em")
                .eq("caso_id", caso.id)
                .order("created_at", { ascending: false }),
              "documentos",
            ),
            // pedidos de documento feitos AO cliente (a RLS já filtra visivel_cliente)
            lerLista<Solicitacao>(
              supabase
                .from("solicitacoes_documento")
                .select("id, descricao, tipo, tipos, prazo_at")
                .eq("caso_id", caso.id)
                .eq("status", "pendente")
                .order("data_solicitacao", { ascending: true }),
              "solicitações",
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
          return { caso, andamentos, pericias, documentos, solicitacoes, processos };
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
              {g.itens.map(({ caso, andamentos, pericias, documentos, solicitacoes, processos }) => (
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

              {/* Documentos pedidos — o escritório pediu, o cliente envia aqui.
                  O pedido de troca de senha tem bloco próprio (abaixo), não entra aqui. */}
              {solicitacoes.some((s) => s.tipo !== "senha_meu_inss") && (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold">Documentos pedidos</h2>
                  <p className="text-xs text-muted-foreground">O escritório precisa destes documentos — envie por aqui.</p>
                  <ul className="space-y-2">
                    {solicitacoes.filter((s) => s.tipo !== "senha_meu_inss").map((s) => {
                      const enviado = documentos.find((d) => d.solicitacao_id === s.id && !d.conferido_em);
                      return (
                        <li key={s.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3 py-2 text-sm">
                          <div className="min-w-0">
                            <div className="font-medium">{rotuloPedido(s)}</div>
                            {s.prazo_at && <div className="text-xs text-muted-foreground">Prazo: {dataBR(s.prazo_at)}</div>}
                          </div>
                          {enviado ? (
                            <span className="shrink-0 text-xs text-muted-foreground">Enviado — em conferência</span>
                          ) : (
                            <EnviarDocumento casoId={caso.id} solicitacaoId={s.id} tipo={s.tipo} onEnviado={() => void carregar()} />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {/* Troca da senha do Meu INSS — pedido próprio, write-only */}
              {solicitacoes.some((s) => s.tipo === "senha_meu_inss") && (
                <section className="space-y-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <KeyRound className="h-4 w-4 text-primary" /> Senha do Meu INSS
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    O escritório pediu que você troque a senha do Meu INSS. Digite a nova senha aqui — ela vai
                    criptografada e o escritório nunca pede a senha por e-mail ou mensagem.
                  </p>
                  <div className="rounded-lg border border-border bg-muted/20 px-3 py-2.5">
                    <TrocarSenhaInss
                      solicitacaoId={solicitacoes.find((s) => s.tipo === "senha_meu_inss")!.id}
                      onFeito={() => void carregar()}
                    />
                  </div>
                </section>
              )}

              {/* Envio espontâneo — o cliente manda um documento sem pedido */}
              <section className="space-y-2">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-border px-3 py-2.5">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold">Enviar um documento</h2>
                    <p className="text-xs text-muted-foreground">Quer mandar algo que não foi pedido? Envie por aqui — a equipe confere.</p>
                  </div>
                  <EnviarDocumento
                    casoId={caso.id}
                    solicitacaoId={null}
                    tipo={null}
                    rotulo="Enviar um documento"
                    onEnviado={() => void carregar()}
                  />
                </div>
              </section>

              {/* Documentos compartilhados COM o cliente (os que ele enviou não entram aqui) */}
              {documentos.filter((d) => d.visivel_cliente).length > 0 && (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold">Documentos</h2>
                  <ul className="space-y-2">
                    {documentos.filter((d) => d.visivel_cliente).map((d) => (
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
    </div>
  );
}
