// Termos do parceiro — a versão vigente e o que é "aceite válido". UM lugar
// (card #249): a tela (o bloqueio de /boas-vindas, o selo em /parceiros) e as
// functions que mandam e-mail com dado de cliente decidem pela mesma regra.
// Antes a versão era uma constante só da tela, e nenhuma function conferia o
// aceite: 17 de 23 parceiros recebiam dado de cliente sem ter assinado o DPA.
//
// Módulo PURO (sem import): a tela importa por `@shared/termos`
// (régua: e2e/unit/fonte-unica-documentos.test.ts).

/** Versão dos termos. Incrementar quando o conteúdo mudar — habilita re-aceite. */
// 1.1 (28/10, #496): a plataforma passa a se chamar Legal Connect nos três
// documentos e os dados do escritório saem da configuração de cada escritório.
// Todo parceiro assina de novo; até lá recebe só o aviso sem dado de cliente.
// 1.2 (28/10, mesmo dia, antes de qualquer assinatura da 1.1): o texto passa a
// descrever o sistema de hoje — acesso por senha pessoal (não mais "link
// mágico"), verificação em duas etapas, o escritório UTILIZA a plataforma (não
// a desenvolve/opera) e o n8n sai da lista de prestadores (nenhuma rotina passa
// por ele desde 23/09).
// 1.3 (12/12/2026): a plataforma passa a se chamar Ampavia (rebrand #604);
// so muda o NOME da plataforma nos tres documentos — o escritorio segue sendo o
// controlador/operador. Forca reaceite de todos os parceiros: ate reassinarem,
// recebem so o aviso sem dado de cliente (parceiroSemAceite).
export const TERMOS_VERSAO = "1.3-2026-12-12";

/** O mínimo de `usuarios` que decide o aceite. */
export interface SituacaoDoAceite {
  tipo?: string | null;
  onboarded_em?: string | null;
  termos_versao?: string | null;
}

/**
 * O parceiro assinou os termos VIGENTES? Fez o primeiro acesso (onboarded_em)
 * e a versão que aceitou é a de hoje. É a mesma condição que solta o parceiro
 * de /boas-vindas — quem não passa ali não recebe dado de cliente por e-mail.
 */
export function aceiteValido(u: SituacaoDoAceite | null | undefined): boolean {
  return !!u?.onboarded_em && u.termos_versao === TERMOS_VERSAO;
}

/**
 * Esta pessoa está barrada de receber dado de cliente por falta de aceite?
 * Só vale para quem entra como PARCEIRO (`tipo = 'parceiro'`): alguém da
 * equipe que também é parceiro comercial (tipo interno, eh_parceiro) não
 * assina o DPA de parceiro — é do escritório — e segue recebendo normalmente.
 * Sem `tipo` na linha, conta como parceiro (falha para o lado fechado).
 */
export function parceiroSemAceite(u: SituacaoDoAceite | null | undefined): boolean {
  return u?.tipo !== "interno" && !aceiteValido(u);
}

// ---------------------------------------------------------------------------
// Portal do cliente (data subject). O cliente final NÃO assina DPA: ele é o
// titular dos dados, não um prestador que recebe dado de terceiros. O que ele
// dá é uma CIÊNCIA leve — que o escritório vai mostrar o andamento do caso
// dele ali, só leitura. Mesma mecânica do aceite (onboarded_em + termos_versao),
// mas versão e texto próprios: a versão do parceiro nunca colide com a do
// cliente (são pessoas de `tipo` diferente).

/** Versão da ciência do cliente. Incrementar quando o texto mudar (re-aceite). */
export const TERMOS_CLIENTE_VERSAO = "cliente-1.0-2026-12-07";

/** O texto curto que o cliente lê e confirma no primeiro acesso ao portal. */
export const TERMOS_CLIENTE: { titulo: string; paragrafos: string[] } = {
  titulo: "Sobre o seu acesso",
  paragrafos: [
    "Este é o seu espaço para acompanhar o andamento do seu caso com o escritório. O acesso é pessoal e somente de leitura.",
    "Aqui você vê a situação do caso, as próximas perícias e os documentos que o escritório escolher compartilhar com você. Anotações internas do escritório não aparecem.",
    "O escritório é responsável pelos seus dados e trata essas informações para conduzir o seu caso. Você pode pedir a qualquer momento para encerrar o acesso.",
    "Ao continuar, você confirma que leu e está ciente de como este acompanhamento funciona.",
  ],
};

/**
 * O cliente já deu a ciência VIGENTE? Vale só para quem entra como `cliente`.
 * Fez o primeiro acesso (onboarded_em) e a versão que aceitou é a de hoje.
 * Sem `tipo` na linha, NÃO conta como cliente (só gateia quem é cliente).
 */
export function clienteSemAceite(u: SituacaoDoAceite | null | undefined): boolean {
  if (u?.tipo !== "cliente") return false;
  return !(!!u?.onboarded_em && u.termos_versao === TERMOS_CLIENTE_VERSAO);
}
