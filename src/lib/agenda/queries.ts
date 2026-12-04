// Queries da agenda (CRUD de eventos + listagens).

import { supabase } from "@/lib/supabase";
import { comoLocalBR, deLocalBR } from "@/lib/fuso";
import type {
  AgendaEventoComJoins,
  AgendaEventoRow,
  AgendaTipo,
} from "./types";

/**
 * Evento do MESMO caso e tipo no MESMO DIA (calendário de Brasília) — pega
 * agendamento duplicado antes de criar outro (a Naira criou duas perícias
 * idênticas testando e nada avisou).
 */
export async function buscarEventoMesmoDia(
  casoId: string,
  tipo: AgendaTipo,
  startIso: string,
): Promise<{ id: string; start_at: string } | null> {
  const inicio = comoLocalBR(new Date(startIso));
  inicio.setHours(0, 0, 0, 0);
  const fim = new Date(inicio);
  fim.setDate(fim.getDate() + 1);
  const { data, error } = await supabase
    .from("agenda_eventos")
    .select("id, start_at")
    .eq("caso_id", casoId)
    .eq("tipo", tipo)
    // Só o que ainda está marcado: perícia já dada por realizada naquele dia
    // não é "já tem perícia marcada" (Naira, 30/11/2026).
    .is("concluido_em", null)
    .gte("start_at", deLocalBR(inicio).toISOString())
    .lt("start_at", deLocalBR(fim).toISOString())
    .limit(1);
  // Falha na consulta NÃO pode virar "não tem duplicado" — o guard sumiria
  // calado (review #8). Estoura e o salvar aborta com erro visível.
  if (error) throw error;
  return (data?.[0] as { id: string; start_at: string } | undefined) ?? null;
}

// ATENCAO: esta e uma lista de colunas do PostgREST, nao SQL — nada de
// comentario aqui dentro. E coluna nova na tabela precisa ser adicionada aqui,
// senao a tela nunca ve o valor. Foi o que aconteceu com concluido_em: o
// update gravava certo, a lista voltava sem o campo, e "Concluir" parecia nao
// fazer nada.
const SELECT_COM_JOINS = `
  id, caso_id, processo_admin_id, processo_judicial_id, responsavel_id,
  tipo, titulo, descricao, start_at, end_at, local, participantes, metadata,
  gcal_event_id, gcal_calendar_id, gcal_synced_at,
  created_by, created_at, updated_at,
  concluido_em, concluido_por,
  responsavel:usuarios!agenda_eventos_responsavel_id_fkey(id, nome),
  caso:casos(id, cliente:clientes(id, nome))
`;

export interface ListarAgendaFiltro {
  tipo?: AgendaTipo[];
  caso_id?: string;
  responsavel_id?: string | null;
  desde?: string;       // ISO — só eventos com end_at >= desde
  ate?: string;         // ISO — só eventos com start_at <= ate
  apenas_futuros?: boolean;
}

export async function listarAgenda(
  filtro: ListarAgendaFiltro = {},
): Promise<AgendaEventoComJoins[]> {
  let q = supabase
    .from("agenda_eventos")
    .select(SELECT_COM_JOINS)
    .order("start_at", { ascending: true })
    .limit(500);

  if (filtro.tipo && filtro.tipo.length > 0) {
    q = q.in("tipo", filtro.tipo);
  }
  if (filtro.caso_id) q = q.eq("caso_id", filtro.caso_id);
  if (filtro.responsavel_id !== undefined) {
    if (filtro.responsavel_id === null) q = q.is("responsavel_id", null);
    else q = q.eq("responsavel_id", filtro.responsavel_id);
  }
  if (filtro.desde) q = q.gte("end_at", filtro.desde);
  if (filtro.ate) q = q.lte("start_at", filtro.ate);
  if (filtro.apenas_futuros) {
    q = q.gte("end_at", new Date().toISOString());
  }
  const { data, error } = await q;
  if (error) throw error;
  return (data as unknown as AgendaEventoComJoins[]) ?? [];
}

export interface CriarEventoInput {
  caso_id: string | null;
  processo_admin_id?: string | null;
  processo_judicial_id?: string | null;
  responsavel_id: string | null;
  tipo: AgendaTipo;
  titulo: string;
  descricao: string | null;
  start_at: string;
  end_at: string;
  local: string | null;
  // aviso_direto=true: a UI enviou o aviso ao parceiro na hora; o trigger do
  // banco não cria a tarefa "Enviar aviso ao parceiro".
  metadata?: Record<string, unknown>;
}

export async function criarEvento(input: CriarEventoInput): Promise<AgendaEventoRow> {
  const { data, error } = await supabase
    .from("agenda_eventos")
    .insert(input)
    .select("*")
    .single();
  if (error) throw error;
  return data as AgendaEventoRow;
}

export interface AtualizarEventoInput {
  id: string;
  patch: Partial<Pick<
    AgendaEventoRow,
    | "tipo"
    | "titulo"
    | "descricao"
    | "start_at"
    | "end_at"
    | "local"
    | "caso_id"
    | "processo_admin_id"
    | "processo_judicial_id"
    | "responsavel_id"
  >>;
}

export async function atualizarEvento(input: AtualizarEventoInput): Promise<AgendaEventoRow> {
  const { data, error } = await supabase
    .from("agenda_eventos")
    .update(input.patch)
    .eq("id", input.id)
    .select("*")
    .single();
  if (error) throw error;
  return data as AgendaEventoRow;
}

/**
 * Exclui um compromisso. Perícia e audiência só saem COM MOTIVO, como tarefa
 * (o banco recusa o DELETE direto): a função registra no caso, leva junto as
 * tarefas abertas ligadas ao compromisso e devolve quantas foram.
 * Os outros tipos seguem o DELETE simples.
 */
export async function excluirEvento(
  evento: { id: string; tipo: AgendaTipo },
  motivo?: string,
): Promise<number> {
  if (evento.tipo === "pericia" || evento.tipo === "audiencia") {
    const { data, error } = await supabase.rpc("excluir_evento_com_motivo", {
      p_evento_id: evento.id,
      p_motivo: motivo ?? "",
    });
    if (error) throw error;
    return typeof data === "number" ? data : 0;
  }
  const { error } = await supabase.from("agenda_eventos").delete().eq("id", evento.id);
  if (error) throw error;
  return 0;
}

/** Dá o evento por realizado (ou reabre). Não apaga nem move: grava quem e quando. */
export async function marcarConclusaoEvento(
  id: string,
  concluir: boolean,
  usuarioId: string | null,
): Promise<void> {
  const { error } = await supabase
    .from("agenda_eventos")
    .update({
      concluido_em: concluir ? new Date().toISOString() : null,
      concluido_por: concluir ? usuarioId : null,
    })
    .eq("id", id);
  if (error) throw error;
}

/**
 * Perícia se conclui pela TAREFA dela (#332): quando a equipe responde se o
 * cliente compareceu, o agendamento daquela perícia está encerrado e sai dos
 * ativos do caso. É o banco que decide QUAL: só o evento a que a tarefa está
 * ligada (`metadata.evento_id`) — nunca "a única aberta". Pela função, e não
 * por update direto: a perícia pode estar no nome de outra pessoa, e quem tem
 * alcance "atribuídos" seria recusado em silêncio.
 * Perícia que ainda não aconteceu só encerra com `justificativa`.
 */
export type ResultadoConclusaoPericia = "concluida" | "ja_concluida" | "sem_pericia";

export async function concluirPericiaDaTarefa(
  tarefaId: string,
  justificativa?: string | null,
): Promise<ResultadoConclusaoPericia> {
  const { data, error } = await supabase.rpc("concluir_pericia_da_tarefa", {
    p_tarefa_id: tarefaId,
    p_justificativa: justificativa ?? null,
  });
  if (error) throw error;
  return data as ResultadoConclusaoPericia;
}

/**
 * O compromisso foi REMARCADO: as tarefas abertas ligadas a ele vão junto.
 * Uma chamada só; o banco acha as tarefas pelo vínculo e calcula o prazo novo
 * (`private.prazo_ancorado`). Devolve quantas tiveram o prazo alterado.
 */
export async function reancorarTarefasDoEvento(eventoId: string): Promise<number> {
  const { data, error } = await supabase.rpc("reancorar_tarefas_do_evento", {
    p_evento_id: eventoId,
  });
  if (error) throw error;
  return typeof data === "number" ? data : 0;
}
