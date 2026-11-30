// O que a leitura de um comprovante de agendamento devolve, e quando ela VALE.
// Módulo PURO: a function `extrair-agendamento-pericia` e a tela (por
// `@shared/comprovante-agendamento`) usam a mesma definição.
//
// Existe porque a tela dizia "Comprovante lido" para QUALQUER arquivo (Naira,
// 30/11/2026: anexou a nota de uma balança de caminhões e os campos foram
// preenchidos com a data e o endereço da nota). A IA só tinha como responder
// "campos"; não tinha como dizer "isto não é um agendamento".

export interface CamposComprovante {
  /** O documento é um comprovante/protocolo de agendamento de perícia, ou uma
   *  intimação/publicação que marca perícia ou audiência? */
  eh_agendamento?: boolean | null;
  data?: string | null;
  hora?: string | null;
  local?: string | null;
  endereco?: string | null;
  protocolo?: string | null;
  servico?: string | null;
  requerente?: string | null;
}

export type AvaliacaoComprovante = { ok: true } | { ok: false; motivo: string };

const tem = (v: string | null | undefined) => typeof v === "string" && v.trim() !== "";

/**
 * A leitura serve para preencher o agendamento?
 *  - a IA disse que não é agendamento -> não;
 *  - não veio data, nem hora, nem local -> não (nada que agende alguma coisa),
 *    mesmo que a IA não tenha dito nada: resposta de function antiga também
 *    cai aqui.
 */
export function avaliarComprovante(campos: CamposComprovante): AvaliacaoComprovante {
  if (campos.eh_agendamento === false) {
    return { ok: false, motivo: "não é um comprovante de agendamento nem uma publicação que marque perícia ou audiência" };
  }
  if (!tem(campos.data) && !tem(campos.hora) && !tem(campos.local)) {
    return { ok: false, motivo: "não tem data, horário nem local de agendamento" };
  }
  return { ok: true };
}
