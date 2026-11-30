// Redações reais de publicação que falam (ou não) do laudo da perícia.
// É a tabela que guarda `private.publicacao_fala_do_laudo`: redação nova que
// aparecer em produção entra AQUI, com o que o sistema deve fazer com ela.
// Roda contra o banco em e2e/tests/publicacao-laudo-redacoes.spec.ts.

export const REDACOES_DO_LAUDO: Array<{ texto: string; ehLaudo: boolean; porque: string }> = [
  {
    ehLaudo: true,
    porque: "citação de artigo no meio da frase (o ponto de 'art.' não é fim de frase)",
    texto: "Manifestem-se as partes, no prazo de 15 dias (art. 477, §1º, do CPC), sobre o laudo pericial.",
  },
  { ehLaudo: true, porque: "vista do laudo", texto: "Vista às partes do laudo pericial pelo prazo de 15 dias." },
  {
    ehLaudo: true,
    porque: "manifestar sobre o laudo vale mais que 'sentença' citada depois",
    texto: "Manifestem-se sobre o laudo. Após, conclusos para sentença.",
  },
  {
    ehLaudo: true,
    porque: "acerca do laudo complementar",
    texto: "INFORMO às partes que os autos encontram-se à disposição para manifestação acerca do laudo pericial complementar apresentado pelo Perito Judicial, no prazo de 15 (quinze) dias.",
  },
  {
    ehLaudo: true,
    porque: "prazo entre o verbo e o laudo",
    texto: "No mais, manifestem-se as partes no prazo comum de 15 dias úteis sobre o laudo pericial, caso ainda não tenham peticionado nesse sentido.",
  },
  {
    ehLaudo: true,
    porque: "laudo médico/social",
    texto: "ATO ORDINATÓRIO Ficam as partes intimadas a se manifestar sobre o laudo médico/social acostado aos autos. Prazo: 5 dias.",
  },
  {
    ehLaudo: true,
    porque: "artigos sem ponto de abreviatura",
    texto: "Fls.564/590: Manifestem-se as partes sobre o laudo pericial, no prazo comum de 15 dias, nos termos dos artigos 477 §1º e 183 do Código de Processo Civil.",
  },
  { ehLaudo: true, porque: "plural entre parênteses", texto: "Manifestem-se as partes sobre o(s) laudo(s) pericial(is) no prazo legal." },
  { ehLaudo: true, porque: "quanto ao laudo", texto: "Intimem-se as partes para manifestação quanto ao laudo médico." },
  { ehLaudo: true, porque: "a respeito do laudo", texto: "Manifestem-se as partes a respeito do laudo social juntado." },
  {
    ehLaudo: false,
    porque: "texto padrão de ciência de documentos, que só cita 'laudos' entre exemplos",
    texto: "MANIFESTAÇÃO SOBRE DOCUMENTOS: Fica a parte autora intimada para ciência de eventuais documentos ou propostas juntados recentemente aos autos (como prontuários, laudos ou contestação, se houver). Prazo: 5 (cinco) dias.",
  },
  { ehLaudo: false, porque: "laudo técnico de empresa (LTCAT)", texto: "Manifeste-se o INSS sobre o laudo técnico (LTCAT) apresentado pela empregadora." },
  {
    ehLaudo: false,
    porque: "LTCAT citado num despacho",
    texto: "A parte autora comprovou ter formulado pedido administrativo de obtenção do Laudo Técnico das Condições Ambientais do Trabalho (LTCAT) diretamente junto à empresa.",
  },
  {
    ehLaudo: false,
    porque: "acórdão que cita o laudo ao decidir",
    texto: "Pedido julgado improcedente, diante da conclusão do laudo pericial. Recurso da parte autora sustentando devido o benefício.",
  },
  {
    ehLaudo: false,
    porque: "laudo de interdição citado de passagem",
    texto: "Verifico que a parte autora é interditada, conforme Laudo Pericial que ensejou a interdição. Dessa forma, dê-se vista ao INSS para manifestar-se acerca da dispensa da perícia médica.",
  },
  { ehLaudo: false, porque: "manifestação sobre outra coisa", texto: "Manifeste-se a parte autora sobre a contestação no prazo de 15 dias." },
];
