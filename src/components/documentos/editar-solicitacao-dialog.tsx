// Edita uma solicitação de documento PENDENTE (só interno; a RLS
// solicitacoes_modify já libera UPDATE pra is_interno()). Usado na aba
// Documentos do caso e na tela /documentos ("Documentos pendentes").
//
// Mesmos campos do "Nova solicitação". Convenção herdada de lá: tipo=outro
// guarda o nome personalizado como prefixo "[Nome] " da descrição, porque a
// tabela não tem coluna tipo_personalizado. Aqui o prefixo é separado ao abrir
// e remontado ao salvar, pra editar como dois campos.
//
// Origem de template ("template:exigencia") não é editável: ela é o que liga a
// solicitação ao fluxo de exigência (trigger que cria a tarefa "cumprir
// exigência" quando atendida). Só externa/interna podem ser trocadas.
//
// Processo e responsável também se editam aqui (card #357, Naira 2026-09-18):
// o processo decide a coluna do kanban do parceiro e o responsável é quem
// providencia (origem interna) ou quem analisa o documento quando ele volta
// (origem externa). As frentes do caso e a equipe são buscadas ao abrir — o
// diálogo é usado em duas telas (caso e /documentos) e na segunda cada linha é
// de um caso diferente.

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { fimDoDiaBR, inputDateBRParaIso, isoParaInputDateBR } from "@/lib/fuso";
import { TIPOS_DOCUMENTO_OPTIONS } from "@/lib/documentos/tipos";
import { Selecao } from "@/components/ui/selecao";
import { listarInternosAtivos } from "@/lib/tarefas/queries";
import {
  SEM_PROCESSO,
  processoDoToken,
  tokenDaFrente,
  tokenDoProcesso,
} from "@/lib/processos/token";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const ORIGEM_LABEL: Record<string, string> = {
  interna: "Interna (escritório)",
  externa: "Externa (parceiro/cliente)",
};

export interface SolicitacaoEditavel {
  id: string;
  caso_id: string;
  tipo: string;
  descricao: string | null;
  origem: string;
  // "Enviar até" do parceiro (fatal − 3). Editável aqui inclusive nas de
  // template — é como a equipe define o prazo da exigência judicial antiga
  // (sem backfill) ou ajusta um prazo que mudou.
  prazo_at: string | null;
  // Card #357: frente do pedido e dono da tarefa que nasce dele.
  processo_admin_id?: string | null;
  processo_judicial_id?: string | null;
  responsavel_id?: string | null;
  // Aparece no portal do cliente (Documentos pedidos).
  visivel_cliente?: boolean | null;
}

export function EditarSolicitacaoDialog(props: {
  solic: SolicitacaoEditavel | null;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const { solic, onFechar, onSalvo } = props;
  const [tipo, setTipo] = useState("");
  const [tipoPersonalizado, setTipoPersonalizado] = useState("");
  const [descricao, setDescricao] = useState("");
  const [origem, setOrigem] = useState("externa");
  const [prazo, setPrazo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [processoToken, setProcessoToken] = useState("");
  const [responsavelId, setResponsavelId] = useState("");
  const [pedirCliente, setPedirCliente] = useState(false);
  // "Pedir ao cliente" só vale com o contato do caso ligado (mesma regra do
  // botão de nova solicitação; o banco também força). Buscado por caso porque
  // o diálogo serve a duas telas, e em /documentos cada linha é de outro caso.
  const [contatoCliente, setContatoCliente] = useState(false);
  const [frentes, setFrentes] = useState<Array<{ token: string; rotulo: string }> | null>(null);
  const [internos, setInternos] = useState<
    Array<{ id: string; nome: string | null; email: string | null }>
  >([]);

  // Re-hidrata o formulário a cada solicitação aberta.
  useEffect(() => {
    if (!solic) return;
    setTipo(solic.tipo);
    setOrigem(solic.origem);
    setPrazo(isoParaInputDateBR(solic.prazo_at));
    const m = /^\[([^\]]+)\]\s*([\s\S]*)$/.exec(solic.descricao ?? "");
    if (solic.tipo === "outro" && m) {
      setTipoPersonalizado(m[1]);
      setDescricao(m[2]);
    } else {
      setTipoPersonalizado("");
      setDescricao(solic.descricao ?? "");
    }
    setResponsavelId(solic.responsavel_id ?? "");
    setPedirCliente(solic.visivel_cliente ?? false);
    setProcessoToken(
      tokenDoProcesso({
        processo_admin_id: solic.processo_admin_id ?? null,
        processo_judicial_id: solic.processo_judicial_id ?? null,
      }),
    );
  }, [solic]);

  // Frentes do caso aberto. `null` = ainda carregando — sem isso o Salvar
  // passaria batido antes de a lista chegar.
  const casoId = solic?.caso_id ?? null;
  useEffect(() => {
    if (!casoId) {
      setFrentes(null);
      return;
    }
    let vivo = true;
    setFrentes(null);
    Promise.all([
      supabase
        .from("processos_admin")
        .select("id, numero_requerimento")
        .eq("caso_id", casoId)
        .order("created_at", { ascending: true }),
      supabase
        .from("processos_judiciais")
        .select("id, numero_processo")
        .eq("caso_id", casoId)
        .order("created_at", { ascending: true }),
    ])
      .then(([admin, judicial]) => {
        if (!vivo) return;
        if (admin.error) throw admin.error;
        if (judicial.error) throw judicial.error;
        setFrentes([
          ...(admin.data ?? []).map((p) => ({
            token: tokenDaFrente("admin", p.id),
            rotulo: "Requerimento " + (p.numero_requerimento || "(sem número)"),
          })),
          ...(judicial.data ?? []).map((p) => ({
            token: tokenDaFrente("judicial", p.id),
            rotulo: "Processo judicial " + (p.numero_processo || "(sem número)"),
          })),
        ]);
      })
      .catch((e) => {
        // Mantém `null` de propósito: erro de leitura não é "caso sem
        // processo". Com [] aqui, o Salvar liberaria e o pedido ficaria sem
        // frente sem ninguém perceber.
        console.error("frentes do caso:", e);
        if (vivo) toast.error("Não consegui carregar os processos do caso");
      });
    return () => {
      vivo = false;
    };
  }, [casoId]);

  useEffect(() => {
    if (!casoId) {
      setContatoCliente(false);
      return;
    }
    let vivo = true;
    void supabase
      .from("casos")
      .select("contato_cliente")
      .eq("id", casoId)
      .maybeSingle()
      .then(({ data }) => {
        if (vivo) setContatoCliente(data?.contato_cliente === true);
      });
    return () => {
      vivo = false;
    };
  }, [casoId]);

  useEffect(() => {
    if (!solic || internos.length > 0) return;
    listarInternosAtivos()
      .then(setInternos)
      .catch((e) => console.error("listarInternosAtivos:", e));
  }, [solic, internos.length]);

  const origemEditavel = origem === "externa" || origem === "interna";
  // Nome personalizado é opcional na edição: solicitação de template nasce
  // tipo=outro sem nome (a descrição é o despacho do INSS), e exigir um nome
  // aqui travaria justamente o caso em que mais se precisa editar.
  //
  // Processo obrigatório quando o caso tem alguma frente (card #357) —
  // "Cliente sem processo" é uma das respostas. Enquanto as frentes carregam,
  // o Salvar fica travado: liberar aqui gravaria pedido sem frente calado.
  const frentesProntas = frentes !== null;
  const temFrentes = (frentes?.length ?? 0) > 0;
  const valido =
    !!tipo &&
    frentesProntas &&
    (!temFrentes || !!processoToken) &&
    (origem !== "interna" || !!responsavelId);

  async function salvar() {
    if (!solic || !valido) return;
    setSalvando(true);
    try {
      const descricaoFinal =
        tipo === "outro" && tipoPersonalizado.trim()
          ? "[" + tipoPersonalizado.trim() + "] " + descricao.trim()
          : descricao.trim();
      const prazoIsoBase = prazo ? inputDateBRParaIso(prazo) : null;
      const resp = await supabase
        .from("solicitacoes_documento")
        .update({
          tipo,
          descricao: descricaoFinal || null,
          origem,
          prazo_at: prazoIsoBase ? fimDoDiaBR(prazoIsoBase).toISOString() : null,
          ...processoDoToken(processoToken),
          responsavel_id: responsavelId || null,
          // Com o contato desligado, o pedido não pode ser visível ao cliente.
          visivel_cliente: contatoCliente ? pedirCliente : false,
        })
        .eq("id", solic.id);
      if (resp.error) throw resp.error;
      toast.success("Solicitação atualizada");
      onSalvo();
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string })?.message || "Erro ao salvar solicitação");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={!!solic} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar solicitação</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Tipo de documento</Label>
            <Selecao
              opcoes={TIPOS_DOCUMENTO_OPTIONS}
              value={tipo}
              onChange={setTipo}
              placeholder="Selecione ou busque o tipo..."
            />
          </div>
          {tipo === "outro" && (
            <div>
              <Label className="text-xs">Nome do documento</Label>
              <Input
                placeholder="Ex.: Cartão do INSS, Decisão do MS..."
                value={tipoPersonalizado}
                onChange={(e) => setTipoPersonalizado(e.target.value)}
              />
            </div>
          )}
          <div>
            <Label className="text-xs">Quem vai providenciar?</Label>
            {origemEditavel ? (
              <Selecao
  value={origem}
  onChange={setOrigem}
  opcoes={[
    { value: "externa", label: "Externa - parceiro ou cliente envia" },
    { value: "interna", label: "Interna - escritório providencia" },
  ]}
/>
            ) : (
              <p className="text-sm text-muted-foreground mt-1">
                {ORIGEM_LABEL[origem] || origem} — veio de template, a origem não muda.
              </p>
            )}
          </div>
          {origem !== "interna" && contatoCliente && (
            <label className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
              <span className="text-sm">
                Pedir ao cliente
                <span className="block text-xs text-muted-foreground">Aparece no portal do cliente, onde ele mesmo envia.</span>
              </span>
              <Switch checked={pedirCliente} onCheckedChange={setPedirCliente} aria-label="Pedir ao cliente" />
            </label>
          )}
          {origem !== "interna" && !contatoCliente && (
            <p className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
              O contato com o cliente está desligado neste caso — para pedir direto a ele pelo portal,
              ligue "Contato com o cliente" na aba Visão geral.
            </p>
          )}
          {origem === "interna" && (
            <div>
              <Label className="text-xs">Responsável na equipe (obrigatório)</Label>
              <Selecao
  value={responsavelId}
  aria-label="Responsável na equipe"
  onChange={setResponsavelId}
  opcoes={[
    ...internos.map((u) => ({ value: u.id, label: u.nome || u.email || u.id })),
  ]}
  placeholder="Quem vai providenciar"
/>
              <p className="text-xs text-muted-foreground mt-1">
                A tarefa "Providenciar documentos" passa para o nome dessa pessoa.
              </p>
            </div>
          )}
          {temFrentes && (
            <div>
              <Label className="text-xs">Processo *</Label>
              <Selecao
  value={processoToken}
  aria-label="Processo do pedido"
  onChange={setProcessoToken}
  opcoes={[
    { value: SEM_PROCESSO, label: "Cliente sem processo" },
    ...(frentes ?? []).map((f) => ({ value: f.token, label: f.rotulo })),
  ]}
  placeholder="Escolha o processo"
/>
              <p className="text-xs text-muted-foreground mt-1">
                É o processo que decide em qual coluna o parceiro vê o pedido: requerimento
                vai para Administrativo, ação para Judiciais.
              </p>
            </div>
          )}
          {origem === "externa" && internos.length > 0 && (
            <div>
              <Label className="text-xs">Quem cuida quando o documento voltar (opcional)</Label>
              <Selecao
  value={responsavelId || "auto"}
  aria-label="Quem cuida quando o documento voltar"
  onChange={(v) => setResponsavelId(v === "auto" ? "" : v)}
  opcoes={[
    { value: "auto", label: "Definir automaticamente" },
    ...internos.map((u) => ({ value: u.id, label: u.nome || u.email || u.id })),
  ]}
  placeholder="Definir automaticamente"
/>
              <p className="text-xs text-muted-foreground mt-1">
                A tarefa que nascer com o documento — analisar o que chegou ou cumprir a
                exigência — abre no nome dessa pessoa.
              </p>
            </div>
          )}
          {origem !== "interna" && (
            <div>
              <Label className="text-xs">Prazo para envio ("enviar até" do parceiro)</Label>
              <Input
                type="date"
                value={prazo}
                onChange={(e) => setPrazo(e.target.value)}
                aria-label="Prazo para envio"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Regra da casa: fatal real menos 3 dias. Vazio = sem prazo (sem lembretes).
              </p>
            </div>
          )}
          <div>
            <Label className="text-xs">Observação</Label>
            <Textarea
              rows={8}
              placeholder="Detalhes sobre o documento necessário..."
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onFechar} disabled={salvando}>
            Cancelar
          </Button>
          <Button onClick={salvar} disabled={salvando || !valido}>
            {salvando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
