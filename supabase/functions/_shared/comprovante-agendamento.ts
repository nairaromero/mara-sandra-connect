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
const texto = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null;

/**
 * O que a IA devolveu, posto no formato certo — é o que a function manda para a
 * tela. A resposta de um modelo não é confiável como tipo: `"false"` em texto,
 * número, objeto no lugar de string. Aqui `eh_agendamento` só é verdadeiro se
 * vier o booleano `true`; campo que não é texto vira nulo; e documento que não
 * é agendamento sai SEM campo nenhum, mesmo que o modelo tenha preenchido.
 */
export function normalizarLeitura(bruto: Record<string, unknown> | null): CamposComprovante | null {
  if (!bruto) return null;
  const ehAgendamento = bruto.eh_agendamento === true;
  const campo = (k: string) => (ehAgendamento ? texto(bruto[k]) : null);
  return {
    eh_agendamento: ehAgendamento,
    data: campo("data"),
    hora: campo("hora"),
    local: campo("local"),
    endereco: campo("endereco"),
    protocolo: campo("protocolo"),
    servico: campo("servico"),
    requerente: campo("requerente"),
  };
}

/**
 * A leitura serve para preencher o agendamento? Só quando a IA disse, com
 * todas as letras, que É um agendamento — e veio ao menos data, hora ou local.
 * Na dúvida, recusa: preencher com dado de documento errado é pior que pedir
 * para a pessoa digitar.
 */
export function avaliarComprovante(campos: CamposComprovante): AvaliacaoComprovante {
  if (campos.eh_agendamento !== true) {
    return { ok: false, motivo: "não é um comprovante de agendamento nem uma publicação que marque perícia ou audiência" };
  }
  if (!tem(campos.data) && !tem(campos.hora) && !tem(campos.local)) {
    return { ok: false, motivo: "não tem data, horário nem local de agendamento" };
  }
  return { ok: true };
}
