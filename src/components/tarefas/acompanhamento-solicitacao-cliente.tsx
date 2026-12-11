// Acompanhamento de um documento PEDIDO AO CLIENTE (portal).
//
// Aparece no TarefaSheet e TAMBÉM inline no card da atividade (compacto), quando
// tarefa.metadata.acompanhamento_cliente_doc === true — assim as ações do pedido
// não exigem abrir a tarefa (igual aos outros blocos de etapa do card).
//
// A tarefa nasce quando o escritório liga "Pedir ao cliente" numa solicitação
// (gatilho no banco). As ações do pedido vivem aqui, não soltas no documento:
//  - "Cobrar por e-mail"    → reenvia o pedido ao cliente (notify-coleta-cliente,
//                             cobranca:true) e registra a cobrança (RPC
//                             cobrar_documento_cliente: andamento visível + 1/dia).
//  - "Conferido"            → confere o que o cliente enviou e ATENDE o pedido
//                             (conferir_envio_cliente). A tarefa se fecha sozinha.
//  - "Requerer novo"        → o que veio não serve: o envio é descartado, o
//                             pedido continua pendente/visível e um andamento
//                             avisa o cliente pra reenviar.
//  - "Cancelar pedido"      → não precisa mais: o pedido vira 'cancelado' e sai
//                             do portal do cliente. A tarefa se fecha.
//
// O cliente nunca fecha o próprio pedido: ele só envia. Quem decide é a equipe.

import { useEffect, useState, type MouseEvent } from "react";
import { toast } from "sonner";
import { CheckCircle2, Clock, Eye, FileText, Loader2, RotateCcw, Send, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import type { TarefaComJoins } from "@/lib/tarefas/types";
import { lerLista, lerUm } from "@/lib/leitura";

interface Props {
  tarefa: TarefaComJoins;
  onUpdated: () => void;
  /** no card da lista: layout enxuto, sem a moldura do sheet. */
  compacto?: boolean;
  /** no card, clicar nos botões não pode abrir o painel da tarefa. */
  stopPropagation?: boolean;
}

interface EnvioCliente {
  id: string;
  nome_arquivo: string | null;
  storage_path: string | null;
}

export function AcompanhamentoSolicitacaoCliente({
  tarefa,
  onUpdated,
  compacto = false,
  stopPropagation = false,
}: Props) {
  const meta = tarefa.metadata as {
    origem_solicitacao_documento_id?: string;
    documento_espontaneo_id?: string;
  } | null;
  const solicId = meta?.origem_solicitacao_documento_id;
  // Envio ESPONTÂNEO (sem pedido): a tarefa guarda o documento, não a solicitação.
  const espId = meta?.documento_espontaneo_id;
  const espontaneo = !solicId && !!espId;
  const [status, setStatus] = useState<string | null>(null);
  const [envios, setEnvios] = useState<Array<EnvioCliente>>([]);
  const [carregando, setCarregando] = useState(true);
  const [agindo, setAgindo] = useState<"conferir" | "requerer" | "cancelar" | "cobrar" | null>(null);
  const [modo, setModo] = useState<null | "requerer" | "cancelar">(null);
  const [motivo, setMotivo] = useState("");
  // Preview do documento enviado: abre num modal (não numa aba nova).
  const [preview, setPreview] = useState<{ url: string; nome: string } | null>(null);

  const stop = (e: MouseEvent) => {
    if (stopPropagation) e.stopPropagation();
  };

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        if (espId) {
          // Envio espontâneo: a tarefa é sobre ESTE documento.
          const doc = await lerUm<EnvioCliente & { conferido_em: string | null }>(
            supabase.from("documentos").select("id, nome_arquivo, storage_path, conferido_em").eq("id", espId).maybeSingle(),
            "documento",
          );
          if (!vivo) return;
          setStatus(doc?.conferido_em ? "atendido" : "pendente");
          setEnvios(doc && !doc.conferido_em ? [{ id: doc.id, nome_arquivo: doc.nome_arquivo, storage_path: doc.storage_path }] : []);
          return;
        }
        if (!solicId) return;
        const sol = await lerUm<{ status: string }>(
          supabase.from("solicitacoes_documento").select("status").eq("id", solicId).maybeSingle(),
          "solicitação",
        );
        // envios do cliente ainda a conferir
        const docs = await lerLista<EnvioCliente>(
          supabase
            .from("documentos")
            .select("id, nome_arquivo, storage_path")
            .eq("solicitacao_id", solicId)
            .is("conferido_em", null)
            .order("created_at", { ascending: false }),
          "envios do cliente",
        );
        if (!vivo) return;
        setStatus(sol?.status ?? null);
        setEnvios(docs);
      } catch (e) {
        console.error("acompanhamento solicitação cliente:", e);
      } finally {
        if (vivo) setCarregando(false);
      }
    })();
    return () => { vivo = false; };
  }, [solicId, espId]);

  async function abrirPreview(d: EnvioCliente) {
    if (!d.storage_path) return;
    const { data, error } = await supabase.storage.from("documentos").createSignedUrl(d.storage_path, 300);
    if (error || !data) { toast.error("Não consegui abrir o arquivo"); return; }
    setPreview({ url: data.signedUrl, nome: d.nome_arquivo ?? "Documento" });
  }

  async function conferir() {
    const envio = envios[0];
    if (!envio || agindo) return;
    setAgindo("conferir");
    try {
      const { error } = await supabase.rpc("conferir_envio_cliente", {
        p_documento_id: envio.id,
        p_solicitacao_id: solicId ?? null,
      });
      if (error) throw error;
      toast.success(solicId ? "Conferido — pedido atendido" : "Documento conferido");
      onUpdated();
    } catch (err) {
      toast.error((err as { message?: string })?.message || "Não consegui conferir");
    } finally { setAgindo(null); }
  }

  // "Cobrar": registra a cobrança (RPC: andamento visível + 1/dia) e dispara o
  // e-mail ao cliente pelo mesmo túnel do pedido (fire-and-forget).
  async function cobrar() {
    if (!solicId || agindo) return;
    setAgindo("cobrar");
    try {
      const { error } = await supabase.rpc("cobrar_documento_cliente", { p_solicitacao_id: solicId });
      if (error) throw error;
      void supabase.functions.invoke("notify-coleta-cliente", {
        body: { solicitacao_id: solicId, cobranca: true },
      });
      toast.success("Cobrança enviada ao cliente por e-mail");
      onUpdated();
    } catch (err) {
      toast.error((err as { message?: string })?.message || "Não consegui cobrar");
    } finally { setAgindo(null); }
  }

  async function confirmarModo() {
    if (!solicId || !modo || agindo) return;
    setAgindo(modo);
    try {
      if (modo === "requerer") {
        const { error } = await supabase.rpc("requerer_novo_documento_cliente", {
          p_solicitacao_id: solicId,
          p_motivo: motivo.trim() || null,
        });
        if (error) throw error;
        toast.success("Pedimos um novo documento ao cliente");
      } else {
        // "Cancelar pedido" = dispensar: usa a RPC oficial revogar_solicitacao
        // (exige motivo e registra o andamento). A tarefa fecha pelo gatilho.
        const { error } = await supabase.rpc("revogar_solicitacao", {
          p_id: solicId,
          p_motivo: motivo.trim(),
        });
        if (error) throw error;
        toast.success("Pedido cancelado");
      }
      setModo(null); setMotivo("");
      onUpdated();
    } catch (err) {
      toast.error((err as { message?: string })?.message || "Não consegui concluir");
    } finally { setAgindo(null); }
  }

  if (!solicId && !espId) return null;

  const resolvido = status && status !== "pendente";
  const temEnvio = envios.length > 0;
  const btnCls = compacto ? "h-7 text-xs" : undefined;

  // No card: nada a mostrar enquanto carrega ou quando já resolveu (consistente
  // com os outros blocos de etapa — EtapaProvidenciarDocumento etc.).
  if (compacto && (carregando || resolvido)) return null;

  const envioLista = temEnvio ? (
    <div className={cn("rounded-md border border-border bg-background px-3 py-2", compacto && "px-2 py-1.5")}>
      <p className="text-xs text-muted-foreground mb-1">O cliente enviou — a conferir:</p>
      {envios.map((d) => (
        <div key={d.id} className="flex items-center gap-1.5 text-sm">
          <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <button
            type="button"
            onClick={(e) => { stop(e); void abrirPreview(d); }}
            className="truncate flex-1 text-left text-foreground hover:underline"
          >
            {d.nome_arquivo ?? "Documento"}
          </button>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0 shrink-0"
            title="Ver documento"
            onClick={(e) => { stop(e); void abrirPreview(d); }}
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
    </div>
  ) : (
    <p className="text-xs text-muted-foreground flex items-center gap-1">
      <Clock className="h-3.5 w-3.5" /> Aguardando o cliente enviar pelo portal.
    </p>
  );

  const acoes = modo ? (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {modo === "requerer"
          ? "O documento que o cliente já enviou continua guardado no caso. Explique o que precisa ser reenviado — o cliente verá esta mensagem."
          : "O motivo fica registrado no andamento do caso."}
      </p>
      <Textarea
        rows={3}
        autoFocus
        onClick={stop}
        placeholder={modo === "requerer"
          ? "Ex.: o comprovante está ilegível, reenvie uma foto nítida."
          : "Ex.: o cliente já entregou presencialmente."}
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
      />
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" className={btnCls} disabled={agindo !== null} onClick={(e) => { stop(e); setModo(null); setMotivo(""); }}>
          Voltar
        </Button>
        <Button size="sm" className={btnCls} disabled={agindo !== null || !motivo.trim()} onClick={(e) => { stop(e); void confirmarModo(); }}>
          {agindo ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : null}
          {modo === "requerer" ? "Requerer novo documento" : "Cancelar o pedido"}
        </Button>
      </div>
    </div>
  ) : (
    <div className="flex flex-wrap gap-2">
      {temEnvio && (
        <Button size="sm" className={btnCls} disabled={agindo !== null} onClick={(e) => { stop(e); void conferir(); }}>
          {agindo === "conferir" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5 mr-1" />}
          Conferido
        </Button>
      )}
      {/* Requerer/Cancelar/Cobrar só no fluxo de PEDIDO — envio espontâneo não tem pedido. */}
      {!espontaneo && (
        <>
          {temEnvio ? (
            <Button size="sm" variant="outline" className={btnCls} disabled={agindo !== null} onClick={(e) => { stop(e); setModo("requerer"); }}>
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              Requerer novo
            </Button>
          ) : (
            <Button size="sm" variant="outline" className={btnCls} disabled={agindo !== null} onClick={(e) => { stop(e); void cobrar(); }}>
              {agindo === "cobrar" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Send className="h-3.5 w-3.5 mr-1" />}
              Cobrar por e-mail
            </Button>
          )}
          <Button size="sm" variant="outline" className={btnCls} disabled={agindo !== null} onClick={(e) => { stop(e); setModo("cancelar"); }}>
            <XCircle className="h-3.5 w-3.5 mr-1" />
            Cancelar pedido
          </Button>
        </>
      )}
    </div>
  );

  // Preview num modal (não numa aba nova): imagem como <img>, o resto (PDF etc.)
  // num iframe, com atalho para abrir em nova aba.
  const previewModal = preview ? (
    <Dialog open onOpenChange={(o) => { if (!o) setPreview(null); }}>
      <DialogContent className="max-w-4xl w-[95vw] p-0 gap-0" onClick={stop}>
        <DialogHeader className="px-4 py-3 border-b">
          <DialogTitle className="truncate text-sm">{preview.nome}</DialogTitle>
        </DialogHeader>
        {/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(preview.nome) ? (
          <img src={preview.url} alt={preview.nome} className="max-h-[78vh] w-auto mx-auto object-contain" />
        ) : (
          <iframe src={preview.url} title={preview.nome} className="w-full h-[78vh] border-0" />
        )}
        <div className="px-4 py-2 border-t text-right">
          <a href={preview.url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline">
            Abrir em nova aba
          </a>
        </div>
      </DialogContent>
    </Dialog>
  ) : null;

  // Card da atividade: enxuto, sem moldura, e os cliques não abrem o sheet.
  if (compacto) {
    return (
      <div className="space-y-2 pt-1 text-sm" onClick={stop}>
        {envioLista}
        {acoes}
        {previewModal}
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-md border p-3 bg-muted/20 text-sm">
      <div className="flex items-center gap-2">
        <FileText className="h-4 w-4 text-[var(--gold)]" />
        <span className="font-medium">{espontaneo ? "Documento enviado pelo cliente" : "Documento pedido ao cliente"}</span>
      </div>

      {carregando ? (
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> carregando…
        </p>
      ) : resolvido ? (
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          {espontaneo ? "Documento conferido." : `Pedido ${status === "dispensado" ? "cancelado" : "atendido"}.`}
        </p>
      ) : (
        <>
          {envioLista}
          {acoes}
        </>
      )}
      {previewModal}
    </div>
  );
}
