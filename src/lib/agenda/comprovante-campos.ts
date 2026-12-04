// Os campos do formulário que o comprovante de agendamento de perícia preenche,
// e como LIMPAR quando ele é removido. Fonte ÚNICA para AgendaSheet e
// TarefaSheet. Módulo PURO (sem imports) — a régua testa o limpar direto.
//
// A data varia entre os dois sheets (agenda = início+fim; tarefa = vencimento),
// por isso é `setQuando`; o resto é igual.

export interface SettersComprovante {
  /** "" limpa; ISO `YYYY-MM-DDTHH:mm` define a data/hora da perícia. */
  setQuando: (dataISO: string) => void;
  setLocal: (v: string) => void;
  setProtocolo: (v: string) => void;
  setEndereco: (v: string) => void;
  setAvisoEditado: (v: boolean) => void;
}

/**
 * Ao REMOVER o comprovante, zera os campos que ele havia preenchido — a fonte
 * ÚNICA desse "limpar", para os dois sheets.
 *
 * Antes, remover só tirava o arquivo e os campos (data, local, protocolo,
 * endereço) continuavam com o valor do comprovante ERRADO. Como só dá para
 * anexar outro comprovante depois de remover, e `aplicarComprovante` só
 * reescreve um campo quando o novo comprovante o traz, o comprovante certo não
 * corrigia o que havia ficado. Naira, 04/12/2026 (#563).
 */
export function limparCamposComprovante(s: SettersComprovante) {
  s.setQuando("");
  s.setLocal("");
  s.setProtocolo("");
  s.setEndereco("");
  // Aviso volta a ser gerado do zero quando o próximo comprovante for lido.
  s.setAvisoEditado(false);
}
