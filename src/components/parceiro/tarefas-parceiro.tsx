// Tarefas do PARCEIRO — kanban por FASE do caso (Em análise / Administrativo
// / Judiciais), com cards ordenados por prazo. Feedback de parceiro
// (2026-08-31): "quero ver como tarefas em kanban, por prazos".
//
// Regras de produto (Naira, 2026-08-31):
//   * Só entra o que precisa de ação ou presença: solicitações de documento
//     pendentes (avulsas e de exigência) + perícias/audiências futuras.
//     Caso sem pendência não gera card; fase "finalizado" fica fora.
//   * O prazo mostrado é o prazo_at ("enviar até" = fatal − 3); o fatal real
//     nunca chega aqui.
//   * Perícia/audiência é card informativo (sem botão); solicitação tem o
//     "Cumprir", mesmo fluxo do hub /documentos (anexo obrigatório).
//   * Card recém-chegado (<72h) ganha selo "Novo" — senão pendência com prazo
//     longe fica invisível no fundo da coluna até virar incêndio.
//
// Dados: solicitacoes_documento + casos via RLS (o parceiro só enxerga os
// casos dele); perícias/audiências via RPC agenda_do_parceiro() (SECURITY
// DEFINER, sanitizada — a RLS de agenda_eventos/tarefas é só-interno).

import { Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Gavel,
  KeyRound,
  ListTodo,
  Loader2,
  MapPin,
  Scale,
  Stethoscope,
  UserRound,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import { buscarPaginado } from "@/lib/supabase-paginado";
import { notificarEquipe } from "@/lib/notificar";
import { useAuth } from "@/hooks/use-auth";
import { useVerComoParceiro } from "@/hooks/use-ver-como-parceiro";
import { ClientOnly } from "@/components/client-only";
import { cn } from "@/lib/utils";
import { diasCorridosBR, formatarBR, horaBR } from "@/lib/fuso";
import {
  rotuloSolicitacao,
  subirArquivosCumprimento,
  tiposDaSolicitacao,
  type ArquivoCumprimento,
  type ItemSolicitacao,
} from "@/lib/documentos/cumprimento";
import { descreverSolicitante, type SolicitanteLite } from "@/lib/documentos/solicitante";
import { validateFileSize } from "@/lib/upload-limits";
import { ArquivosCumprimento } from "@/components/documentos/arquivos-cumprimento";
import { CumprirTrocaSenhaDialog } from "@/components/documentos/cumprir-troca-senha-dialog";
import { ehPedidoSenhaMeuInss } from "@/lib/documentos/senha-meu-inss";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

interface SolicPendente {
  id: string;
  caso_id: string;
  tipo: string;
  tipos: ItemSolicitacao[] | null;
  descricao: string | null;
  origem: string;
  prazo_at: string | null;
  data_solicitacao: string;
  documento_id: string | null;
  // Quem da equipe abriu o pedido. Nulo quando veio do robô do e-mail INSS
  // (origem template:*) — descreverSolicitante() cobre os dois casos.
  solicitante: SolicitanteLite | null;
  // Processo a que o pedido se refere — é ele que decide a coluna (card #357).
  processo_admin_id: string | null;
  processo_judicial_id: string | null;
  casos: {
    id: string;
    fase: string;
    clientes: { id: string; nome: string } | null;
  } | null;
}

interface SolicCumprida {
  id: string;
  tipo: string;
  tipos: ItemSolicitacao[] | null;
  data_atendimento: string | null;
  casos: { id: string; clientes: { nome: string } | null } | null;
}

interface EventoParceiro {
  fonte: "evento" | "tarefa";
  id: string;
  caso_id: string | null;
  tipo: "pericia" | "audiencia";
  fase: string | null;
  cliente_nome: string | null;
  titulo: string;
  start_at: string;
  end_at: string;
  local: string | null;
  natureza: "admin" | "judicial" | null;
  processo_admin_id: string | null;
  processo_judicial_id: string | null;
}

// Pedido de autorização de contato com o cliente (equipe → parceiro), por caso.
interface AutorizacaoPendente {
  id: string;
  clientes: { id: string; nome: string } | null;
}

type CardKanban =
  | { kind: "solicitacao"; key: string; casoId: string; quando: string | null; s: SolicPendente }
  | { kind: "evento"; key: string; casoId: string; quando: string; e: EventoParceiro }
  | { kind: "autorizacao"; key: string; casoId: string; quando: null; a: AutorizacaoPendente };

// As 3 colunas do feedback + "Casos encerrados" pra fase finalizado/
// desconhecida. Essa quarta coluna só aparece quando tem card: senão pendência
// de caso finalizado sumia do board (mas seguia contada no menu) — o mesmo
// trap que já mordeu em 2026-08-27.
const FASE_ANALISE = "analise";
const FASE_ADMIN = "admin";
const FASE_JUDICIAL = "judicial";
const FASE_OUTROS = "__outros__";

const FASES_FIXAS: Array<{ fase: string; titulo: string }> = [
  { fase: FASE_ANALISE, titulo: "Em análise" },
  { fase: FASE_ADMIN, titulo: "Administrativo" },
  { fase: FASE_JUDICIAL, titulo: "Judiciais" },
];
// "Outros" dizia pouco (Naira, 2026-09-18): quem cai aqui é pendência de caso
// encerrado — e ela não pode sumir do quadro, senão o contador do menu diverge.
const FASE_OUTROS_TITULO = "Casos encerrados";
const FASE_OUTROS_AJUDA = "Pedidos que continuam abertos em casos já encerrados.";

// Fase do caso -> chave de coluna. Qualquer coisa fora das 3 conhecidas
// (finalizado, nulo, valor novo) cai em "Casos encerrados" em vez de sumir.
function colunaDaFase(fase: string | null | undefined): string {
  if (fase === FASE_ANALISE || fase === FASE_ADMIN || fase === FASE_JUDICIAL) return fase;
  return FASE_OUTROS;
}

/**
 * Coluna do card (card #357, decisão da Naira em 2026-09-18): quem manda é o
 * PROCESSO do item — a exigência do requerimento vai pra Administrativo, a
 * perícia do processo judicial vai pra Judiciais. O cliente que corre nas duas
 * frentes aparece nas duas colunas, o que a fase do caso (uma só) não permitia.
 *
 * Sem processo ligado, cai na fase do caso: "Em análise" enquanto não há
 * processo, e "Casos encerrados" se o caso estiver finalizado — nada some do
 * quadro.
 */
function colunaDoItem(item: {
  processo_admin_id: string | null;
  processo_judicial_id: string | null;
}, faseDoCaso: string | null | undefined): string {
  if (item.processo_judicial_id) return FASE_JUDICIAL;
  if (item.processo_admin_id) return FASE_ADMIN;
  return colunaDaFase(faseDoCaso);
}

// ---------------------------------------------------------------------------
// Helpers de apresentação
// ---------------------------------------------------------------------------

// Urgência na escala combinada com a Naira: vermelho até 3 dias do "enviar
// até", âmbar até 7, neutro no resto. (Escala própria do parceiro — a da
// equipe, em tarefas/helpers, corta em 0/2 dias.)
type UrgenciaParceiro = "vencido" | "urgente" | "atencao" | "tranquilo";

function urgenciaDoPrazo(iso: string | null): UrgenciaParceiro {
  if (!iso) return "tranquilo";
  const dias = diasCorridosBR(iso);
  if (dias < 0) return "vencido";
  if (dias <= 3) return "urgente";
  if (dias <= 7) return "atencao";
  return "tranquilo";
}

const URGENCIA_TEXTO_CLASS: Record<UrgenciaParceiro, string> = {
  vencido: "text-destructive font-medium",
  urgente: "text-destructive font-medium",
  atencao: "text-amber-700 dark:text-amber-400 font-medium",
  tranquilo: "text-muted-foreground",
};

const URGENCIA_BORDA_CLASS: Record<UrgenciaParceiro, string> = {
  vencido: "border-destructive/50",
  urgente: "border-destructive/50",
  atencao: "border-amber-400/60",
  tranquilo: "",
};

function textoPrazo(iso: string): string {
  const data = formatarBR(iso, { day: "2-digit", month: "2-digit" });
  const dias = diasCorridosBR(iso);
  if (dias < 0) return `Venceu ${data} — fale com o escritório`;
  if (dias === 0) return `Enviar até ${data} · é hoje`;
  if (dias === 1) return `Enviar até ${data} · amanhã`;
  return `Enviar até ${data} · em ${dias} dias`;
}

function textoDataEvento(iso: string): string {
  const data = formatarBR(iso, { weekday: "short", day: "2-digit", month: "2-digit" });
  const hora = horaBR(iso);
  return hora === "00:00" ? data : `${data} · ${hora}`;
}

// Categoria do card de solicitação a partir da origem (e do tipo: o pedido de
// troca da senha do Meu INSS tem card próprio).
function categoriaSolic(origem: string, tipo?: string): { label: string; exigencia: boolean } {
  if (ehPedidoSenhaMeuInss(tipo)) return { label: "Senha Meu INSS", exigencia: false };
  if (origem === "template:exigencia") return { label: "Exigência INSS", exigencia: true };
  if (origem === "template:exigencia_judicial") {
    return { label: "Exigência judicial", exigencia: true };
  }
  return { label: "Documentos", exigencia: false };
}

function ehNovo(dataSolicitacao: string): boolean {
  return Date.now() - new Date(dataSolicitacao).getTime() <= 72 * 60 * 60 * 1000;
}

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------

export function TarefasParceiro() {
  const { usuario } = useAuth();
  const navigate = useNavigate();
  const { verComo } = useVerComoParceiro();
  // Admin em "ver como" é SOMENTE LEITURA: nada de cumprir/anexar em nome do
  // parceiro. O dado já vem escopado pelo parceiro alvo.
  const readOnly = !!verComo;

  const [carregando, setCarregando] = useState(true);
  const [solicitacoes, setSolicitacoes] = useState<SolicPendente[]>([]);
  const [eventos, setEventos] = useState<EventoParceiro[]>([]);
  const [cumpridas, setCumpridas] = useState<SolicCumprida[]>([]);
  const [autorizacoes, setAutorizacoes] = useState<AutorizacaoPendente[]>([]);
  const [verCumpridas, setVerCumpridas] = useState(false);

  // Modal "Cumprir" — mesmo fluxo do hub /documentos, versão só-parceiro
  // (anexo sempre obrigatório).
  const [cumprindo, setCumprindo] = useState<SolicPendente | null>(null);
  const [arquivos, setArquivos] = useState<ArquivoCumprimento[]>([]);
  const [comentario, setComentario] = useState("");
  const [salvando, setSalvando] = useState(false);
  // Pedido de troca da senha do Meu INSS: cumpre informando a senha, não anexo.
  const [trocandoSenha, setTrocandoSenha] = useState<SolicPendente | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      // Corte de data pro board: só o futuro (compromisso de hoje conta o dia
      // inteiro). A RPC já corta no banco, o -1 dia dá folga de fuso.
      const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      // "Ver como parceiro" (admin, leitura): o admin vê TODOS os casos por
      // RLS, então filtra explicitamente pelo parceiro alvo (casos!inner +
      // parceiro_id). Parceiro real: o filtro é nulo e a RLS já escopa.
      const parceiroAlvo = verComo?.parceiroId ?? null;
      const [solics, evs, feitas, autoriz] = await Promise.all([
        // Pendências do parceiro: tudo que não é interna (externa + exigências
        // de template). Ordem estável pro paginado.
        buscarPaginado<SolicPendente>((ini, fim) => {
          let q = supabase
            .from("solicitacoes_documento")
            .select(
              "id, caso_id, tipo, tipos, descricao, origem, prazo_at, data_solicitacao, documento_id, processo_admin_id, processo_judicial_id, solicitante:usuarios!solicitacoes_documento_solicitado_por_fkey(id, nome), casos!inner(id, fase, parceiro_id, clientes(id, nome))",
            )
            .eq("status", "pendente")
            .neq("origem", "interna");
          if (parceiroAlvo) q = q.eq("casos.parceiro_id", parceiroAlvo);
          return q
            .order("data_solicitacao", { ascending: false })
            .order("id")
            .range(ini, fim) as unknown as PromiseLike<{
            data: SolicPendente[] | null;
            error: { message: string } | null;
          }>;
        }),
        // Perícias/audiências já com a fase do caso e cortadas por data no
        // banco (agenda_do_parceiro(p_desde)) — não precisa mais varrer todos
        // os casos do parceiro só pra mapear fase. p_parceiro_id só vale p/ admin.
        supabase.rpc("agenda_do_parceiro", { p_desde: desde, p_parceiro_id: parceiroAlvo }),
        // Cumpridas recentes: fechamento pro parceiro ("cadê o que enviei?").
        // As 40 últimas bastam — histórico completo fica na aba do caso.
        (() => {
          let fq = supabase
            .from("solicitacoes_documento")
            .select("id, tipo, tipos, data_atendimento, casos!inner(id, parceiro_id, clientes(nome))")
            .eq("status", "atendido")
            .neq("origem", "interna");
          if (parceiroAlvo) fq = fq.eq("casos.parceiro_id", parceiroAlvo);
          // nullsFirst:false — DESC no Postgres põe NULL primeiro, e as
          // atendidas legadas sem data_atendimento tomariam as 40 vagas na
          // frente do que o parceiro acabou de enviar.
          return fq
            .order("data_atendimento", { ascending: false, nullsFirst: false })
            .limit(40);
        })(),
        // Pedidos de autorização de contato pendentes (equipe → este parceiro).
        (() => {
          let aq = supabase
            .from("casos")
            .select("id, contato_pedido_em, clientes(id, nome)")
            .not("contato_pedido_em", "is", null)
            .eq("contato_cliente", false);
          if (parceiroAlvo) aq = aq.eq("parceiro_id", parceiroAlvo);
          return aq.order("contato_pedido_em", { ascending: false });
        })(),
      ]);
      if (evs.error) throw evs.error;
      if (feitas.error) throw feitas.error;
      if (autoriz.error) throw autoriz.error;
      setSolicitacoes(solics);
      setEventos((evs.data ?? []) as EventoParceiro[]);
      setCumpridas((feitas.data ?? []) as unknown as SolicCumprida[]);
      setAutorizacoes((autoriz.data ?? []) as unknown as AutorizacaoPendente[]);
    } catch (e) {
      console.error(e);
      toast.error("Falha ao carregar suas tarefas.");
    } finally {
      setCarregando(false);
    }
  }, [verComo?.parceiroId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Monta as colunas: card de solicitação + card de evento, na coluna do
  // PROCESSO do item (card #357), ordenados pelo prazo/data mais próximo (sem
  // prazo vai pro fim). Nada é descartado: item sem processo cai na fase do
  // caso, e fase desconhecida/finalizado cai em "Casos encerrados".
  const colunas = useMemo(() => {
    const porFase = new Map<string, CardKanban[]>(
      [...FASES_FIXAS.map((f) => f.fase), FASE_OUTROS].map((f) => [f, []]),
    );
    for (const s of solicitacoes) {
      porFase.get(colunaDoItem(s, s.casos?.fase))!.push({
        kind: "solicitacao",
        key: `s:${s.id}`,
        casoId: s.caso_id,
        quando: s.prazo_at,
        s,
      });
    }
    for (const e of eventos) {
      if (!e.caso_id) continue;
      porFase.get(colunaDoItem(e, e.fase))!.push({
        kind: "evento",
        key: `e:${e.fonte}:${e.id}`,
        casoId: e.caso_id,
        quando: e.start_at,
        e,
      });
    }
    for (const a of autorizacoes) {
      // Prioridade máxima (Naira, 12/12): o pedido de autorização vai SEMPRE na
      // 1ª coluna ("Em análise"), independente da fase do caso — senão some no
      // "box judicial" quando o caso avança. O sort abaixo ainda o põe no topo.
      porFase.get(FASE_ANALISE)!.push({
        kind: "autorizacao",
        key: `a:${a.id}`,
        casoId: a.id,
        quando: null,
        a,
      });
    }
    for (const cards of porFase.values()) {
      cards.sort((a, b) => {
        // Autorização de contato no TOPO da coluna (prioridade máxima).
        const pa = a.kind === "autorizacao" ? 0 : 1;
        const pb = b.kind === "autorizacao" ? 0 : 1;
        if (pa !== pb) return pa - pb;
        if (a.quando && b.quando) return a.quando.localeCompare(b.quando);
        if (a.quando) return -1;
        if (b.quando) return 1;
        return a.key.localeCompare(b.key);
      });
    }
    return porFase;
  }, [solicitacoes, eventos, autorizacoes]);

  // Colunas a renderizar: as 3 fixas sempre; "Outros" só quando tem card.
  const colunasVisiveis = useMemo(() => {
    const fixas = FASES_FIXAS.map((f) => ({ fase: f.fase, titulo: f.titulo }));
    if ((colunas.get(FASE_OUTROS)?.length ?? 0) > 0) {
      fixas.push({ fase: FASE_OUTROS, titulo: FASE_OUTROS_TITULO });
    }
    return fixas;
  }, [colunas]);

  const totalCards = useMemo(
    () => Array.from(colunas.values()).reduce((n, c) => n + c.length, 0),
    [colunas],
  );
  const totalUrgentes = useMemo(
    () =>
      solicitacoes.filter((s) => {
        const u = urgenciaDoPrazo(s.prazo_at);
        return (u === "urgente" || u === "vencido") && s.casos?.fase !== "finalizado";
      }).length,
    [solicitacoes],
  );

  function abrirCumprir(s: SolicPendente) {
    if (readOnly) return; // admin em "ver como" não cumpre pelo parceiro
    if (ehPedidoSenhaMeuInss(s.tipo)) {
      setTrocandoSenha(s);
      return;
    }
    setCumprindo(s);
    setArquivos([]);
    setComentario("");
  }

  function fecharCumprir() {
    setCumprindo(null);
    setArquivos([]);
    setComentario("");
    setSalvando(false);
  }

  async function confirmarCumprir() {
    if (!cumprindo || !usuario) return;
    if (arquivos.length === 0) {
      toast.error("Selecione pelo menos um arquivo para anexar");
      return;
    }
    if (arquivos.some((a) => !a.nome.trim())) {
      toast.error("Informe o nome de todos os arquivos");
      return;
    }
    for (const a of arquivos) {
      const erroTamanho = validateFileSize(a.file);
      if (erroTamanho) {
        toast.error(a.file.name + ": " + erroTamanho);
        return;
      }
    }
    setSalvando(true);
    try {
      // Pré-checagem: se a solicitação já foi cumprida noutra aba/dispositivo,
      // não sobe arquivo duplicado no storage (o card aqui pode estar velho).
      // O guard do banco ainda barra o UPDATE, mas isto evita o upload à toa.
      const atual = await supabase
        .from("solicitacoes_documento")
        .select("status")
        .eq("id", cumprindo.id)
        .maybeSingle();
      if (atual.error) throw atual.error;
      if (!atual.data || atual.data.status !== "pendente") {
        toast.info("Esta solicitação já foi cumprida. Atualizando o quadro.");
        fecharCumprir();
        await carregar();
        return;
      }
      const r = await subirArquivosCumprimento({
        arquivos,
        casoId: cumprindo.caso_id,
        solicitacaoId: cumprindo.id,
        usuarioId: usuario.id,
        isInterno: false,
      });
      if (r.falhas.length > 0) {
        // Não marca atendido com arquivo faltando — os que falharam voltam
        // pra lista, os enviados já ficaram vinculados.
        setArquivos(r.falhas);
        toast.error(
          r.enviados +
            " de " +
            (r.enviados + r.falhas.length) +
            " arquivo(s) enviados — os que falharam continuam na lista, tente de novo.",
        );
        return;
      }
      const update: {
        status: string;
        data_atendimento: string;
        comentario: string | null;
        documento_id?: string;
      } = {
        status: "atendido",
        data_atendimento: new Date().toISOString(),
        comentario: comentario.trim() || null,
      };
      if (r.primeiroDocId && !cumprindo.documento_id) {
        update.documento_id = r.primeiroDocId;
      }
      const resp = await supabase
        .from("solicitacoes_documento")
        .update(update)
        .eq("id", cumprindo.id);
      if (resp.error) throw resp.error;
      window.dispatchEvent(new Event("msc:solicitacoes-mudou"));
      notificarEquipe({
        tipo: r.enviados > 0 ? "documento" : "solicitacao",
        titulo:
          r.enviados > 1
            ? `${r.enviados} documentos enviados por ${usuario.nome || "parceiro"}`
            : `Documento enviado por ${usuario.nome || "parceiro"}`,
        descricao: cumprindo.tipo,
        caso_id: cumprindo.caso_id,
        foco_id: r.primeiroDocId || cumprindo.id,
      });
      toast.success(
        "Solicitação cumprida — " +
          r.enviados +
          " documento" +
          (r.enviados > 1 ? "s" : "") +
          " anexado" +
          (r.enviados > 1 ? "s" : ""),
      );
      // Atualização local: sumir com o card e entrar nas cumpridas, sem
      // refazer o board inteiro (3 queries + flash de spinner a cada
      // cumprimento). O carregar() completo fica só pro caso do card velho
      // acima, onde o estado local é sabidamente errado.
      const cumprida: SolicCumprida = {
        id: cumprindo.id,
        tipo: cumprindo.tipo,
        tipos: cumprindo.tipos,
        data_atendimento: update.data_atendimento,
        casos: cumprindo.casos
          ? { id: cumprindo.casos.id, clientes: cumprindo.casos.clientes }
          : null,
      };
      setSolicitacoes((prev) => prev.filter((s) => s.id !== cumprindo.id));
      setCumpridas((prev) => [cumprida, ...prev].slice(0, 40));
      fecharCumprir();
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string })?.message || "Erro ao cumprir a solicitação");
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <ClientOnly
      fallback={
        <div className="flex h-96 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-serif text-3xl font-semibold tracking-tight flex items-center gap-2">
              <ListTodo className="h-6 w-6" />
              Tarefas
            </h1>
            <p className="text-sm text-muted-foreground">
              O que precisa da sua ação, por fase do caso, ordenado pelo prazo. Perícias e
              audiências aparecem como lembrete de compromisso.
            </p>
          </div>
          {totalUrgentes > 0 && (
            <Badge variant="outline" className="border-destructive/50 text-destructive">
              <AlertTriangle className="h-3 w-3 mr-1" />
              {totalUrgentes} com prazo perto do fim
            </Badge>
          )}
        </div>

        {/* Legenda das cores de prazo */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-destructive" />
            vence em até 3 dias
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            até 7 dias
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-muted-foreground/40" />
            sem pressa
          </span>
        </div>

        {totalCards === 0 ? (
          <div className="rounded-lg border bg-card py-16 text-center">
            <CheckCircle2 className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
            <p className="font-medium">Tudo em dia!</p>
            <p className="text-sm text-muted-foreground mt-1">
              Nenhuma pendência aberta nos seus casos. Quando o escritório solicitar um documento
              ou agendar uma perícia/audiência, aparece aqui.
            </p>
          </div>
        ) : (
          // 3 colunas no desktop; "Outros" (quando existe) quebra pra 2ª
          // linha. No mobile tudo empilha.
          <div className="grid gap-3 md:grid-cols-3">
            {colunasVisiveis.map((f) => {
              const cards = colunas.get(f.fase) ?? [];
              return (
                <div
                  key={f.fase}
                  className={
                    f.fase === FASE_OUTROS
                      ? "rounded-lg border border-dashed border-warning/60 bg-warning/10 p-2 min-w-0"
                      : "rounded-lg bg-muted/40 p-2 min-w-0"
                  }
                >
                  <p className="text-sm font-medium text-muted-foreground px-2 pt-1.5">
                    {f.titulo}
                    <span className="ml-1.5 text-xs text-muted-foreground/70">
                      {cards.length}
                    </span>
                  </p>
                  {f.fase === FASE_OUTROS && (
                    <p className="px-2 pb-1.5 text-xs text-muted-foreground/80">
                      {FASE_OUTROS_AJUDA}
                    </p>
                  )}
                  {/* Mostra ~5 cards e rola o resto dentro da própria coluna:
                      com muitas exigências a coluna não empurra a página toda
                      pra baixo. */}
                  <div className="space-y-2 max-h-[38rem] overflow-y-auto pr-1">
                    {cards.length === 0 && (
                      <p className="text-xs text-muted-foreground/70 text-center py-6">
                        Nada por aqui.
                      </p>
                    )}
                    {cards.map((c) =>
                      c.kind === "solicitacao" ? (
                        <CardSolicitacao
                          key={c.key}
                          s={c.s}
                          readOnly={readOnly}
                          onCumprir={() => abrirCumprir(c.s)}
                          onAbrirCaso={() =>
                            navigate({
                              to: "/casos/$id",
                              params: { id: c.casoId },
                              search: { tab: "documentos" },
                            })
                          }
                        />
                      ) : c.kind === "evento" ? (
                        <CardEvento key={c.key} e={c.e} />
                      ) : (
                        <CardAutorizacao key={c.key} a={c.a} readOnly={readOnly} onRespondido={carregar} />
                      ),
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Cumpridas recentemente: fechamento pro parceiro — o que ele já
            enviou não some no vazio. Recolhido por padrão. */}
        {cumpridas.length > 0 && (
          <div className="rounded-lg border border-dashed">
            <button
              type="button"
              onClick={() => setVerCumpridas((v) => !v)}
              className="w-full flex items-center justify-between p-3 hover:bg-muted/40 transition-colors text-left"
            >
              <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                {verCumpridas ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                <CheckCircle2 className="h-4 w-4 text-success" />
                Cumpridas recentemente
              </span>
              <span className="text-xs text-muted-foreground">
                {cumpridas.length}
                {cumpridas.length === 40 ? "+" : ""}
              </span>
            </button>
            {verCumpridas && (
              <ul className="divide-y border-t">
                {cumpridas.map((c) => (
                  <li key={c.id}>
                    <Link
                      to="/casos/$id"
                      params={{ id: c.casos?.id ?? "" }}
                      search={{ tab: "documentos" }}
                      className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-muted/40 transition-colors"
                    >
                      <span className="min-w-0">
                        <span className="text-sm font-medium block truncate">
                          {c.casos?.clientes?.nome ?? "(cliente sem nome)"}
                        </span>
                        <span className="text-xs text-muted-foreground block truncate">
                          {rotuloSolicitacao(c.tipo, c.tipos)}
                        </span>
                      </span>
                      <span className="text-xs text-muted-foreground shrink-0 flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3 text-success" />
                        {c.data_atendimento
                          ? "enviado " + formatarBR(c.data_atendimento, { day: "2-digit", month: "2-digit" })
                          : "enviado"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <CumprirTrocaSenhaDialog
          pedido={
            trocandoSenha
              ? {
                  id: trocandoSenha.id,
                  clienteNome: trocandoSenha.casos?.clientes?.nome ?? null,
                  descricao: trocandoSenha.descricao,
                  prazoAt: trocandoSenha.prazo_at,
                  solicitanteNome: trocandoSenha.solicitante?.nome ?? null,
                }
              : null
          }
          onClose={() => setTrocandoSenha(null)}
          onCumprido={() => {
            const feito = trocandoSenha;
            setTrocandoSenha(null);
            if (!feito) return;
            // Mesma atualização local do cumprimento por anexo.
            setSolicitacoes((prev) => prev.filter((x) => x.id !== feito.id));
            setCumpridas((prev) =>
              [
                {
                  id: feito.id,
                  tipo: feito.tipo,
                  tipos: feito.tipos,
                  data_atendimento: new Date().toISOString(),
                  casos: feito.casos
                    ? { id: feito.casos.id, clientes: feito.casos.clientes }
                    : null,
                },
                ...prev,
              ].slice(0, 40),
            );
          }}
        />

        {/* Modal Cumprir — anexo obrigatório (parceiro sempre cumpre com arquivo) */}
        <Dialog open={cumprindo !== null} onOpenChange={(o) => !o && fecharCumprir()}>
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Cumprir solicitação</DialogTitle>
              <DialogDescription>
                Anexe um ou mais arquivos do documento solicitado (ex.: frente e verso). Serão
                renomeados automaticamente.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              {cumprindo && (
                <p className="text-sm">
                  <span className="text-muted-foreground">Solicitado: </span>
                  <span className="font-medium">
                    {rotuloSolicitacao(cumprindo.tipo, cumprindo.tipos)}
                  </span>
                </p>
              )}
              {cumprindo && (
                <ArquivosCumprimento
                  tiposSolicitacao={tiposDaSolicitacao(cumprindo.tipo, cumprindo.tipos)}
                  arquivos={arquivos}
                  onChange={setArquivos}
                  obrigatorio
                />
              )}
              <div>
                <Label className="text-xs">Observação (opcional)</Label>
                <Textarea
                  rows={3}
                  placeholder="Ex.: documento já consta no CNIS"
                  value={comentario}
                  onChange={(e) => setComentario(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={fecharCumprir} disabled={salvando}>
                Cancelar
              </Button>
              <Button onClick={confirmarCumprir} disabled={salvando}>
                {salvando && <Loader2 className="h-3 w-3 mr-2 animate-spin" />}
                Confirmar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </ClientOnly>
  );
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

// Card de pedido de AUTORIZAÇÃO de contato com o cliente (equipe → parceiro).
// Aparece no quadro do parceiro como as outras solicitações; ele autoriza/recusa
// aqui mesmo (responder_autorizacao_contato).
function CardAutorizacao(props: { a: AutorizacaoPendente; readOnly: boolean; onRespondido: () => void }) {
  const [salvando, setSalvando] = useState<"sim" | "nao" | null>(null);
  async function responder(autoriza: boolean) {
    setSalvando(autoriza ? "sim" : "nao");
    const { error } = await supabase.rpc("responder_autorizacao_contato", {
      p_caso_id: props.a.id,
      p_autoriza: autoriza,
    });
    setSalvando(null);
    if (error) {
      toast.error("Não consegui responder", { description: error.message });
      return;
    }
    toast.success(autoriza ? "Contato autorizado." : "Contato recusado.");
    props.onRespondido();
  }
  return (
    <div className="space-y-2 rounded-lg border border-[var(--gold)]/50 bg-[var(--gold)]/10 p-3">
      <div className="text-sm font-medium">Autorizar contato com o cliente</div>
      <p className="text-xs text-muted-foreground">
        O escritório quer falar com {props.a.clientes?.nome ?? "seu cliente"} pelo portal —
        acompanhamento, avisos de perícia e pedidos de documento.
      </p>
      {!props.readOnly && (
        <div className="flex gap-2">
          <Button size="sm" disabled={salvando !== null} onClick={() => void responder(true)}>
            {salvando === "sim" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : null}
            Autorizar
          </Button>
          <Button size="sm" variant="outline" disabled={salvando !== null} onClick={() => void responder(false)}>
            {salvando === "nao" ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : null}
            Recusar
          </Button>
        </div>
      )}
    </div>
  );
}

function CardSolicitacao(props: {
  s: SolicPendente;
  readOnly?: boolean;
  onCumprir: () => void;
  onAbrirCaso: () => void;
}) {
  const { s, readOnly, onCumprir, onAbrirCaso } = props;
  const cat = categoriaSolic(s.origem, s.tipo);
  const ehSenha = ehPedidoSenhaMeuInss(s.tipo);
  const urg = urgenciaDoPrazo(s.prazo_at);
  const cliente = s.casos?.clientes?.nome ?? "(cliente sem nome)";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Abrir caso de ${cliente}`}
      onClick={onAbrirCaso}
      onKeyDown={(ev) => {
        if (ev.key === "Enter" || ev.key === " ") onAbrirCaso();
      }}
      className={cn(
        "rounded-md border bg-card p-3 text-left cursor-pointer hover:shadow transition-shadow",
        URGENCIA_BORDA_CLASS[urg],
      )}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span
          className={cn(
            "flex items-center gap-1 text-xs",
            cat.exigencia ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {cat.exigencia ? (
            s.origem === "template:exigencia_judicial" ? (
              <Gavel className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )
          ) : ehSenha ? (
            <KeyRound className="h-3.5 w-3.5" />
          ) : (
            <FileText className="h-3.5 w-3.5" />
          )}
          {cat.label}
        </span>
        {ehNovo(s.data_solicitacao) && (
          <Badge className="bg-success hover:bg-success text-success-foreground text-[10px] px-1.5">
            Novo
          </Badge>
        )}
      </div>
      <p className="text-sm font-medium break-words">{cliente}</p>
      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
        {rotuloSolicitacao(s.tipo, s.tipos)}
      </p>
      {/* Quem da equipe pediu (#299): sem isso o parceiro recebia a pendência
          sem saber com quem falar. Mesma expressão da aba Documentos do caso. */}
      <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1 min-w-0">
        <UserRound className="h-3 w-3 shrink-0" />
        <span className="truncate min-w-0">
          Solicitado por{" "}
          <span className="font-medium text-foreground">
            {descreverSolicitante(s.solicitante, s.origem)}
          </span>
        </span>
      </p>
      <p className={cn("text-xs mt-2 flex items-center gap-1", URGENCIA_TEXTO_CLASS[urg])}>
        <Clock className="h-3 w-3 shrink-0" />
        {s.prazo_at ? textoPrazo(s.prazo_at) : "Sem prazo definido — quanto antes"}
      </p>
      {/* Em "ver como" (admin, leitura) não há ação em nome do parceiro. */}
      {!readOnly && (
        <Button
          size="sm"
          variant="outline"
          className="w-full mt-2"
          onClick={(ev) => {
            ev.stopPropagation();
            onCumprir();
          }}
        >
          {ehSenha ? (
            <KeyRound className="h-3 w-3 mr-1" />
          ) : (
            <CheckCircle2 className="h-3 w-3 mr-1" />
          )}
          {ehSenha ? "Informar nova senha" : "Cumprir"}
        </Button>
      )}
    </div>
  );
}

function CardEvento(props: { e: EventoParceiro }) {
  const { e } = props;
  const ehAudiencia = e.tipo === "audiencia";
  const rotulo = ehAudiencia
    ? "Audiência"
    : e.natureza === "judicial"
      ? "Perícia judicial"
      : "Perícia INSS";

  return (
    <Link
      to="/casos/$id"
      params={{ id: e.caso_id! }}
      className="block rounded-md border bg-card p-3 hover:shadow transition-shadow"
    >
      <span
        className={cn(
          "flex items-center gap-1 text-xs mb-1",
          ehAudiencia
            ? "text-blue-700 dark:text-blue-400"
            : "text-amber-700 dark:text-amber-400",
        )}
      >
        {ehAudiencia ? <Scale className="h-3.5 w-3.5" /> : <Stethoscope className="h-3.5 w-3.5" />}
        {rotulo}
      </span>
      <p className="text-sm font-medium break-words">{e.cliente_nome ?? e.titulo}</p>
      <p className="text-xs mt-1.5 flex items-center gap-1 font-medium">
        <CalendarDays className="h-3 w-3 shrink-0" />
        {textoDataEvento(e.start_at)}
      </p>
      {e.local && (
        <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
          <MapPin className="h-3 w-3 shrink-0" />
          <span className="truncate">{e.local}</span>
        </p>
      )}
    </Link>
  );
}
