// Glossario do sistema: os termos que a equipe, os parceiros e a plataforma
// usam, com a definicao que vale AQUI (nao a do dicionario). E o texto curado;
// o que depende do banco (as permissoes de cada papel) e lido ao vivo pelo
// componente, a partir de `papel`/`papelStaff`.
//
// Regras para editar:
// - `id` e o slug estavel (vira ancora e link entre termos). Nao renomear.
// - `publico`: "todos" (padrao) aparece para equipe e parceiros; "interno" so
//   para a equipe do escritorio; "qg" so no painel da plataforma.
// - A definicao descreve o que a pessoa VE e PODE, nao a tabela por tras.

export type Categoria = "papeis" | "casos" | "parceria" | "automacoes" | "plataforma" | "tecnico";
export type Publico = "todos" | "interno" | "qg";

export interface Termo {
  id: string;
  termo: string;
  categoria: Categoria;
  definicao: string;
  sinonimos?: Array<string>;
  /** ids de outros termos */
  veja?: Array<string>;
  publico?: Publico;
  /** chave em `papeis`: o card mostra as permissoes ao vivo do banco */
  papel?: "admin" | "advogado" | "assistente" | "financeiro" | "parceiro";
  /** papel no QG (`plataforma_staff.papel`) */
  papelStaff?: "dono" | "operacao" | "suporte" | "leitura";
}

export const CATEGORIAS: Array<{ id: Categoria; nome: string; descricao: string }> = [
  { id: "papeis", nome: "Papéis e acessos", descricao: "Quem entra, com que papel, e o que cada papel pode." },
  { id: "casos", nome: "Casos e rotina", descricao: "O vocabulário do dia a dia: cliente, caso, andamento, tarefa, perícia." },
  { id: "parceria", nome: "Parceria e financeiro", descricao: "Como a parceria funciona e de onde sai o repasse." },
  { id: "automacoes", nome: "Integrações e automações", descricao: "O que o sistema busca ou faz sozinho, e de onde vem." },
  { id: "plataforma", nome: "Plataforma e QG", descricao: "O que existe acima do escritório: quem opera a plataforma e como entra no conteúdo." },
  { id: "tecnico", nome: "Ambientes e técnica", descricao: "Termos que aparecem em conversas com quem mantém o sistema." },
];

/** Remove acentos e caixa. Mantem o mesmo numero de caracteres para texto em portugues (NFC), o que permite destacar o trecho encontrado. */
export function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export const TERMOS: Array<Termo> = [
  // -------------------------------------------------------------------------
  // Papeis e acessos
  // -------------------------------------------------------------------------
  {
    id: "escritorio",
    termo: "Escritório",
    categoria: "papeis",
    definicao:
      "A unidade que agrupa tudo: clientes, casos, equipe, parceiros, etiquetas, templates, integrações e a própria marca (nome, logo e cor, em Configurações → Escritório). Cada pessoa entra num escritório por um vínculo, e nada de um escritório aparece para o outro — nem pela API. Quem tem vínculo em mais de um escolhe qual está aberto pelo seletor do cabeçalho.",
    veja: ["vinculo", "seletor-escritorio", "isolamento"],
  },
  {
    id: "vinculo",
    termo: "Vínculo",
    sinonimos: ["membro", "membro do escritório"],
    categoria: "papeis",
    publico: "interno",
    definicao:
      "Liga uma pessoa a um escritório com um papel e um status (convidado, ativo ou desativado). É o vínculo que decide o que a pessoa pode fazer, não a conta: a mesma conta pode ter vínculos em escritórios diferentes, com papéis diferentes. Desativar o vínculo corta o acesso na hora, mesmo com a pessoa logada.",
    veja: ["papel", "desligar", "convite"],
  },
  {
    id: "papel",
    termo: "Papel",
    sinonimos: ["perfil", "função"],
    categoria: "papeis",
    publico: "interno",
    definicao:
      "O conjunto de permissões que o vínculo dá. São cinco: Administrador, Advogado, Assistente, Financeiro e Parceiro. Só o administrador troca o papel de alguém (Equipe → menu da pessoa → “Tornar …”), e a troca vale na próxima ação da pessoa — ela não precisa sair e entrar. O papel é o padrão: uma pessoa pode ter permissões a mais ou a menos que ele, uma a uma (ver ajuste de permissão). Trocar o papel desfaz os ajustes anteriores.",
    veja: ["permissao", "ajuste-de-permissao", "admin", "advogado", "assistente", "financeiro", "parceiro"],
  },
  {
    id: "permissao",
    termo: "Permissão",
    categoria: "papeis",
    publico: "interno",
    definicao:
      "Cada ação que o sistema controla tem um nome no formato recurso:ação — por exemplo casos:editar ou equipe:gerenciar. O papel reúne permissões, e o administrador pode somar ou tirar uma delas de uma pessoa específica. O menu e os botões só aparecem para quem tem a permissão, e o banco recusa quem tentar sem ela, mesmo chamando a API direto: sumir da tela e ser recusado são a mesma regra vista de dois lados.",
    veja: ["escopo", "papel", "ajuste-de-permissao", "permissao-sensivel", "rls"],
  },
  {
    id: "escopo",
    termo: "Escopo",
    categoria: "papeis",
    publico: "interno",
    definicao:
      "Até onde uma permissão alcança. “Todos” é tudo do escritório; “atribuídos” é só o que está no nome da pessoa (as tarefas e compromissos do assistente); “indicados” é só os casos que a pessoa indicou (o parceiro); “próprios” é só o que é dela (os repasses do parceiro). Em tarefas e agenda o administrador pode mudar o alcance de uma pessoa entre “todos” e “só os atribuídos”, sem trocar o papel dela. O alcance vale para o que a pessoa altera de propósito; a consequência de uma ação permitida acompanha mesmo em linha de outra pessoa — responder o comparecimento de uma tarefa sua encerra a perícia na agenda, e remarcar uma perícia sua leva as tarefas dela junto.",
    veja: ["permissao", "pericia"],
  },
  {
    id: "ajuste-de-permissao",
    termo: "Ajuste de permissão",
    sinonimos: ["permissão individual", "exceção", "permissão por pessoa"],
    categoria: "papeis",
    publico: "interno",
    definicao:
      "Uma permissão somada ou tirada de UMA pessoa, por cima do papel dela. Fica em Equipe → menu da pessoa → Permissões: a lista mostra tudo que o sistema controla, com o que o papel dá já marcado, e o administrador marca ou desmarca o que quiser. O que se guarda é só a diferença — por isso a linha ajustada aparece com a etiqueta “ajustado” e um “voltar ao papel”, e melhorar o papel mais tarde continua alcançando essa pessoa. Vale para quem tem acesso interno — a tela Equipe não lista parceiros, e o papel de parceiro não se ajusta. Quem ajusta é quem gerencia a equipe; ninguém ajusta a si mesma nem concede o que não tem; e cada mudança fica na auditoria, com o que era e o que ficou.",
    veja: ["permissao", "permissao-sensivel", "papel", "equipe", "auditoria"],
  },
  {
    id: "permissao-sensivel",
    termo: "Permissão sensível",
    categoria: "papeis",
    publico: "interno",
    definicao:
      "As permissões que mudam o alcance da pessoa no escritório inteiro: gerenciar a equipe, configurar o escritório, ler a auditoria, mexer nas integrações, excluir cliente, excluir parceiro e emitir token do MCP. Elas aparecem marcadas na lista de permissões e, para conceder, a tela pede confirmação dizendo o que a pessoa passa a poder.",
    veja: ["ajuste-de-permissao", "permissao", "admin"],
  },
  {
    id: "admin",
    termo: "Administrador",
    sinonimos: ["admin", "administradora"],
    categoria: "papeis",
    publico: "interno",
    papel: "admin",
    definicao:
      "O papel de quem responde pelo escritório: cuida da equipe, das configurações, das integrações e da auditoria, e é quem aprova ou recusa o acesso de suporte da plataforma. A lista abaixo, lida do banco agora, mostra o que o papel permite. Para dar só uma dessas coisas a alguém, não é preciso torná-lo administrador: dá para conceder aquela permissão sozinha (veja ajuste de permissão). Todo escritório precisa de pelo menos uma pessoa que gerencie a equipe — o sistema não deixa tirar a última.",
    veja: ["equipe", "ajuste-de-permissao", "auditoria", "acesso-suporte", "token-mcp", "prorrogacao"],
  },
  {
    id: "advogado",
    termo: "Advogado",
    sinonimos: ["advogada", "interno"],
    categoria: "papeis",
    publico: "interno",
    papel: "advogado",
    definicao:
      "O papel de quem toca os casos no dia a dia, do cadastro do cliente ao protocolo, com as tarefas, a agenda, os documentos e a IA. A lista abaixo, lida do banco agora, mostra o que o papel permite. O que não tem volta e o que é do escritório inteiro fica com o administrador, que pode conceder uma dessas permissões a uma pessoa em particular. É o “interno” de antes dos papéis.",
    veja: ["assistente", "admin", "ajuste-de-permissao", "caso"],
  },
  {
    id: "assistente",
    termo: "Assistente",
    categoria: "papeis",
    publico: "interno",
    papel: "assistente",
    definicao:
      "Apoio ao advogado: trabalha nos casos do escritório, mas em tarefas e agenda o alcance dele é o que está atribuído a ele (veja escopo). A lista abaixo, lida do banco agora, mostra o que o papel permite. O administrador pode ampliar ou reduzir uma permissão para uma pessoa específica.",
    veja: ["escopo", "tarefa", "advogado"],
  },
  {
    id: "financeiro",
    termo: "Financeiro",
    sinonimos: ["financeira", "contas"],
    categoria: "papeis",
    publico: "interno",
    papel: "financeiro",
    definicao:
      "O papel de quem confere o que há a pagar e a receber: acompanha os casos e os repasses sem atuar no trabalho jurídico. A lista abaixo, lida do banco agora, mostra o que o papel permite.",
    veja: ["repasse", "percentual-parceiro"],
  },
  {
    id: "indicados",
    termo: "Casos indicados",
    sinonimos: ["indicação", "meus casos", "alcance do parceiro"],
    categoria: "parceria",
    papel: "parceiro",
    definicao:
      "O alcance do parceiro: o que ele pode, vale só nos casos que indicou. Não é ajuste de tela nem configuração por pessoa — é a regra do papel, conferida pelo banco a cada consulta. Caso que ele não indicou não aparece na lista, não abre pelo endereço direto e não volta em nenhuma busca. O que ele pode dentro dos casos indicados está na lista abaixo, lida do banco agora.",
    veja: ["parceiro", "caso", "visivel-parceiro", "solicitacao-documento"],
  },
  {
    id: "parceiro",
    termo: "Parceiro",
    sinonimos: ["advogado parceiro", "captador", "correspondente", "parceira"],
    categoria: "papeis",
    papel: "parceiro",
    definicao:
      "Advogado de fora que indica clientes e acompanha só os casos que indicou (veja casos indicados), sem acesso aos outros casos do escritório nem à equipe. A lista abaixo, lida do banco agora, mostra o que o papel permite nesses casos. Entra pelo convite feito em Parceiros, define a senha e aceita os termos no primeiro acesso; enquanto não aceita a versão atual, não recebe dado de cliente por e-mail nem por WhatsApp.",
    veja: ["indicados", "parceria", "visivel-parceiro", "repasse", "aceite-termos", "aviso-sem-aceite", "autorizacao-contato", "duas-etapas"],
  },
  {
    id: "interno",
    termo: "Interno × parceiro (modo de acesso)",
    sinonimos: ["equipe interna", "modo interno"],
    categoria: "papeis",
    definicao:
      "Os três jeitos de ver o sistema. Interno é a equipe do escritório (administrador, advogado, assistente, financeiro): Tarefas é a tela inicial e o menu é completo. Parceiro vê a versão restrita aos casos dele, com Clientes como tela inicial. Cliente (quando o escritório liga o Portal do cliente) vê só o acompanhamento do próprio caso. O papel decide o modo; o modo decide as telas.",
    veja: ["papel", "parceiro", "portal-cliente"],
  },
  {
    id: "portal-cliente",
    termo: "Portal do cliente",
    sinonimos: ["versão do cliente", "acompanhamento do cliente"],
    categoria: "papeis",
    publico: "interno",
    definicao:
      "Um acesso só de leitura que o escritório PODE dar ao cliente final para acompanhar o próprio caso (situação, próximas perícias e audiências, andamentos liberados e documentos compartilhados). É opcional por escritório: liga-se como módulo em Configurações → Integrações, e desligar corta o acesso na hora. O cliente entra com o próprio e-mail por link (sem senha) e, no primeiro acesso, dá uma ciência leve — não assina DPA, porque é o titular dos dados, não um parceiro. Nunca vê anotação interna.",
    veja: ["cliente", "interno", "visivel-cliente", "contato-cliente", "autorizacao-contato", "coleta-documentos", "aceite-termos"],
  },
  {
    id: "convite",
    termo: "Convite",
    sinonimos: ["convidar", "primeiro acesso"],
    categoria: "papeis",
    publico: "interno",
    definicao:
      "Como alguém entra no escritório. O administrador convida em Equipe (para a equipe) ou em Parceiros (para parceiros), escolhendo o papel. A pessoa recebe um e-mail, cria a própria senha e só então usa o sistema. Quem já tem conta em outro escritório não recebe senha nova: ganha um segundo vínculo e passa a ver o seletor de escritório.",
    veja: ["vinculo", "seletor-escritorio", "equipe"],
  },
  {
    id: "equipe",
    termo: "Equipe",
    categoria: "papeis",
    publico: "interno",
    definicao:
      "A tela de quem tem acesso interno ao escritório: papel de cada um, convite com papel, “Tornar …” para trocar o papel, desligar e reativar, e o painel de permissões de cada pessoa. Abre para quem gerencia a equipe — normalmente o administrador, mas essa permissão pode ser concedida a alguém sem tornar essa pessoa administradora. Parceiros ficam na tela Parceiros, não aqui.",
    veja: ["admin", "papel", "ajuste-de-permissao", "desligar", "duas-etapas"],
  },
  {
    id: "desligar",
    termo: "Desligar e reativar",
    sinonimos: ["desativar", "remover acesso", "reativar"],
    categoria: "papeis",
    publico: "interno",
    definicao:
      "Desligar encerra o vínculo sem apagar a pessoa: o acesso cai na hora, o histórico continua no nome dela, e as tarefas abertas e os compromissos futuros passam para quem o administrador escolher. Reativar devolve o acesso com o mesmo papel. Quem está em mais de um escritório perde só o vínculo daquele.",
    veja: ["vinculo", "equipe"],
  },
  {
    id: "seletor-escritorio",
    termo: "Seletor de escritório",
    sinonimos: ["trocar de escritório"],
    categoria: "papeis",
    definicao:
      "Aparece no cabeçalho para quem tem vínculo em mais de um escritório. Trocar recarrega a página e mostra só o que é do escritório escolhido. Uma aba já aberta continua no escritório dela até ser recarregada; aba nova abre no último escritório escolhido.",
    veja: ["escritorio", "vinculo"],
  },
  {
    id: "ver-como-parceiro",
    termo: "Ver como parceiro",
    categoria: "papeis",
    publico: "interno",
    definicao:
      "O administrador abre o sistema com os olhos de um parceiro, em somente leitura, para conferir o que ele enxerga antes de responder uma dúvida. Só Tarefas e Agenda entram no modo — as outras telas mostrariam o que é do administrador, não do parceiro.",
    veja: ["parceiro", "visivel-parceiro"],
  },
  {
    id: "auditoria",
    termo: "Auditoria",
    sinonimos: ["trilha", "registro de acessos"],
    categoria: "papeis",
    publico: "interno",
    definicao:
      "O registro de quem fez o quê. Em cima da tela, os acessos à senha do MEU INSS (leitura, escrita e remoção). Embaixo, na Trilha do escritório: quem mudou o acesso de quem — ajuste de permissão, troca de papel, desligamento e reativação, convite —, o que foi apagado sem volta (cliente, parceiro), a troca de e-mail de login de um parceiro, as integrações salvas, e tudo que a plataforma ou uma sessão de suporte fez aqui, com cada tela que o suporte abriu. Sempre com o antes e o depois, quando há os dois. Vê quem tem a permissão de ler auditoria — por padrão só o administrador, mas ela pode ser concedida a uma pessoa. Lista vazia aqui significa “não aconteceu”, nunca “você não podia ver”.",
    veja: ["senha-meu-inss", "ajuste-de-permissao", "documento-apagado", "acesso-suporte", "admin"],
  },
  {
    id: "token-mcp",
    termo: "Token do MCP",
    sinonimos: ["chave do Claude", "MCP", "Conectar Claude", "ChatGPT"],
    categoria: "papeis",
    publico: "interno",
    definicao:
      "Em Configurações → Integrações → Conectar Claude / ChatGPT: a chave que deixa o Claude Desktop, o Claude Code ou o ChatGPT consultar o sistema em nome de uma pessoa, com o modelo da assinatura dela — sem chave de API — e, por enquanto, só para ler. Emite quem tem a permissão de emitir token — por padrão, só o administrador — para si ou para alguém do escritório, escolhido numa lista; o token vale só naquele escritório e roda como a pessoa (ela vê pelo Claude o que vê no sistema). O dono e quem emitiu veem e revogam; se quem emitiu deixa de poder conceder — perdeu a permissão, foi rebaixado ou desligado —, o token para na hora.",
    veja: ["ia", "admin", "permissao-sensivel"],
  },
  {
    id: "isolamento",
    termo: "Isolamento entre escritórios",
    categoria: "papeis",
    publico: "interno",
    definicao:
      "A garantia de que um escritório nunca vê dado do outro. Não é um filtro da tela: é regra do banco, conferida em toda leitura e gravação, para qualquer papel, inclusive por trás das integrações e da IA. Por isso dois escritórios podem ter um cliente com o mesmo CPF sem conflito.",
    veja: ["escritorio", "rls"],
  },

  {
    id: "duas-etapas",
    termo: "Verificação em duas etapas",
    sinonimos: ["MFA", "2FA", "autenticador", "código de 6 dígitos"],
    categoria: "papeis",
    definicao:
      "Além da senha, um código de 6 dígitos do aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy, 1Password…) a cada entrada. Qualquer pessoa ativa ou desativa a sua em Configurações → Segurança, lendo o QR (para desativar, confirma o código atual). A plataforma pode torná-la obrigatória para toda a equipe e os parceiros — hoje está desligada; quando for ligada, quem ainda não tem é levado a uma tela que ensina o passo a passo e cadastra o autenticador antes de usar o sistema, a opção de desativar some, e a senha sozinha deixa de abrir os dados (a trava é no banco, não só na tela). Perdeu o aparelho? Um administrador do escritório redefine a verificação da pessoa, que cadastra de novo no próximo login. É sempre obrigatória no QG.",
    veja: ["sessao", "aal2"],
  },
  {
    id: "sessao",
    termo: "Sessão e saída automática",
    sinonimos: ["sessão expirou", "desconectado", "sair de todos os dispositivos"],
    categoria: "papeis",
    definicao:
      "Depois de 1 hora sem uso, o sistema avisa e encerra a sessão um minuto depois, a menos que a pessoa clique em “Continuar conectado”. Mesmo em uso, a sessão dura no máximo 12 horas. Em Configurações → Segurança dá para sair deste dispositivo ou de todos os dispositivos.",
    veja: ["duas-etapas"],
  },
  // -------------------------------------------------------------------------
  // Casos e rotina
  // -------------------------------------------------------------------------
  {
    id: "cliente",
    termo: "Cliente",
    sinonimos: ["segurado", "segurada"],
    categoria: "casos",
    definicao:
      "A pessoa atendida. Por padrão não tem login — quem fala por ela no sistema é a equipe ou o parceiro que a indicou. O escritório pode dar a ela um acesso só de leitura ao próprio caso, ligando o Portal do cliente. Um cliente pode ter mais de um caso. O CPF é único dentro do escritório.",
    veja: ["caso", "etiqueta", "portal-cliente"],
  },
  {
    id: "caso",
    termo: "Caso",
    sinonimos: ["processo do cliente", "pasta"],
    categoria: "casos",
    definicao:
      "Um pedido de benefício de um cliente, do começo ao fim: fase, status, tipo de benefício, responsável na equipe, parceiro indicador (se houver), documentos, andamentos, análises, tarefas, processos e repasses. A tela do caso reúne tudo isso em abas.",
    veja: ["fase", "status-caso", "tipo-beneficio", "andamento"],
  },
  {
    id: "fase",
    termo: "Fase do caso",
    categoria: "casos",
    definicao:
      "Onde o caso está no caminho: Análise (documentos e viabilidade), Administrativa (pedido protocolado no INSS), Judicial (ação na Justiça) e Finalizado. O kanban de Tarefas do parceiro se organiza por fase.",
    veja: ["status-caso", "processo", "natureza-caso"],
  },
  {
    id: "natureza-caso",
    termo: "Natureza do caso (setor)",
    sinonimos: ["previdenciário", "cível", "setor"],
    categoria: "casos",
    definicao:
      "O setor do caso: Previdenciário (INSS/benefícios) ou Cível. O escritório marca na criação do caso. Não confundir com a fase (onde o caso está no caminho): um caso previdenciário pode estar na fase administrativa ou judicial. No Portal do cliente, os casos ficam agrupados por natureza e a caixa de um setor só aparece se o cliente tiver caso nele.",
    veja: ["fase", "caso", "portal-cliente"],
  },
  {
    id: "status-caso",
    termo: "Status do caso",
    categoria: "casos",
    definicao:
      "O detalhe dentro da fase: aguardando documentos, em análise, em revisão, em andamento, concluído com êxito, concluído sem êxito ou arquivado.",
    veja: ["fase"],
  },
  {
    id: "tipo-beneficio",
    termo: "Tipo de benefício",
    sinonimos: ["benefício", "aposentadoria", "auxílio-doença", "BPC", "LOAS", "pensão por morte"],
    categoria: "casos",
    definicao:
      "O que se pede ao INSS: aposentadoria por idade ou por tempo de contribuição, auxílio-doença, BPC/LOAS, pensão por morte, salário-maternidade, revisão… A lista é do escritório e se edita em Configurações → Tipos de benefício. Desativar tira o tipo dos menus sem mexer nos casos; excluir só é possível se nenhum caso usa. Cada benefício tem a sua lista de documentos exigidos, que a conferência cobra além da lista base.",
    veja: ["caso", "checklist-documentos", "catalogo-escritorio"],
  },
  {
    id: "andamento",
    termo: "Andamento",
    sinonimos: ["movimentação", "histórico"],
    categoria: "casos",
    definicao:
      "Cada acontecimento do caso, em ordem: nota da equipe, e-mail do INSS, movimentação do DataJud, publicação do DJEN, mensagem do parceiro. Cada um traz a origem. O que está marcado como visível ao parceiro aparece para ele; o resto é interno.",
    veja: ["visivel-parceiro", "datajud", "djen", "email-inss"],
  },
  {
    id: "visivel-parceiro",
    termo: "Visível ao parceiro",
    categoria: "casos",
    definicao:
      "A marca em andamentos e documentos que decide se o parceiro do caso enxerga aquilo. Vale no banco, não só na tela: sem a marca, nem pela API ele alcança. Análises técnicas são sempre internas.",
    veja: ["parceiro", "andamento", "analise-tecnica", "visivel-cliente"],
  },
  {
    id: "visivel-cliente",
    termo: "Visível ao cliente",
    categoria: "casos",
    definicao:
      "A marca em andamentos e documentos que decide se o cliente enxerga aquilo no Portal do cliente. Vale no banco (RLS), não só na tela. Andamento de fonte externa oficial (INSS, DJEN, DataJud, tribunal) entra visível sozinho; anotação interna fica oculta até o escritório liberar. Baixar o arquivo tem um freio próprio — o documento também precisa estar marcado como baixável. Espelha a marca 'Visível ao parceiro'. Mesmo marcado, nada aparece se o Contato com o cliente daquele caso estiver desligado.",
    veja: ["portal-cliente", "contato-cliente", "visivel-parceiro", "andamento", "documento"],
  },
  {
    id: "contato-cliente",
    termo: "Contato com o cliente",
    sinonimos: ["liga/desliga do portal", "ligar o contato", "desligar o contato"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "O interruptor-mestre do Portal do cliente, por caso, na aba Visão geral. Ligado, o cliente acompanha o caso no portal e recebe pedidos e avisos; desligado, não vê nada daquele caso nem recebe nada — vale no banco (RLS), não só na tela. Cliente nosso (sem parceiro) nasce ligado. Caso de parceiro nasce com o que o parceiro autorizou, e a equipe não liga direto: pede a autorização do parceiro. Desligar continua sendo da equipe. Mudar o contato fica na trilha de auditoria.",
    veja: ["portal-cliente", "autorizacao-contato", "visivel-cliente", "coleta-documentos"],
  },
  {
    id: "autorizacao-contato",
    termo: "Autorização de contato (parceiro)",
    sinonimos: ["autorizar contato", "pedir autorização ao parceiro"],
    categoria: "parceria",
    definicao:
      "Em caso indicado por parceiro, o escritório só liga o Portal do cliente com o aval do parceiro — é dele a relação com o cliente. A equipe pede a autorização (ou o parceiro já autoriza ao cadastrar o cliente); o pedido chega ao parceiro como tarefa, e ele autoriza ou recusa na tela do caso dele. Só o parceiro dono do caso responde: 'sim' liga o contato, 'não' mantém desligado.",
    veja: ["contato-cliente", "portal-cliente", "parceiro"],
  },
  {
    id: "analise-tecnica",
    termo: "Análise técnica",
    sinonimos: ["análise previdenciária", "viabilidade"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "O estudo do caso pela equipe — tempo de contribuição, carência, viabilidade, estratégia — feito à mão ou com ajuda da IA. É sempre interna; o parceiro fica sabendo do desfecho por um andamento visível.",
    veja: ["ia", "visivel-parceiro"],
  },
  {
    id: "documento",
    termo: "Documento",
    sinonimos: ["arquivo", "CNIS", "PPP", "CTPS", "laudo", "procuração"],
    categoria: "casos",
    definicao:
      "Um arquivo do caso, com tipo (CNIS, PPP, CTPS, laudo, procuração, contrato de honorários…) e a indicação de quem juntou (parceiro ou equipe). Chega pelo sistema, pela pasta do Google Drive vinculada ao caso, como pasta por link, ou gerado por modelo e enviado para assinatura. Classificar ao subir é opcional: com a IA ligada, o sistema lê e diz o que cada arquivo é, e a equipe confere. Pode ser marcado como visível ao parceiro. Só a equipe e o parceiro do caso alcançam o arquivo, e só dentro do escritório.",
    veja: ["solicitacao-documento", "google-drive", "visivel-parceiro", "pasta-por-link", "leitura-automatica", "organizar-documentos", "gerar-contrato", "assinatura-eletronica"],
  },
  {
    id: "documento-apagado",
    termo: "Documento ou andamento apagado",
    sinonimos: ["apagou sem querer", "sumiu do caso"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "Apagar documento ou andamento deixa rastro: o sistema guarda a linha inteira, com quem apagou e quando, do mesmo jeito que já guardava a tarefa excluída. Serve para responder “estava aqui ontem” e para ver se alguém apagou andamento para limpar a linha do tempo de um caso. O arquivo em si não volta — o que fica é o registro do que era e de quem apagou.",
    veja: ["documento", "andamento", "auditoria", "tarefa"],
  },
  {
    id: "solicitacao-documento",
    termo: "Solicitação de documento",
    sinonimos: ["documentos pendentes", "pendência", "solicitação"],
    categoria: "casos",
    definicao:
      "Um pedido de documento a quem pode providenciar: interna (para a equipe) ou externa (para o parceiro ou, com o Portal do cliente ligado, para o próprio cliente), à mão ou por um template de exigência — e também o pedido de troca da senha do MEU INSS. Fica pendente até ser atendida ou dispensada. É o que o kanban de Tarefas do parceiro mostra e o que a tela Documentos pendentes lista, filtrável por situação, tipo e responsável. O parceiro é avisado por e-mail; se não aceitou os termos, recebe só o aviso genérico. Pedir, atender, dispensar ou excluir é de quem edita casos; o financeiro acompanha, mas não mexe.",
    veja: ["exigencia", "template-tarefa", "documento", "coleta-documentos", "troca-senha-meu-inss", "aviso-sem-aceite"],
  },
  {
    id: "coleta-documentos",
    termo: "Coleta de documentos do cliente",
    sinonimos: ["pedir ao cliente", "requerer novo documento", "envio espontâneo"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "Com o Portal do cliente ligado, a equipe pode marcar 'Pedir ao cliente' numa solicitação: ela aparece no portal e o próprio cliente envia o arquivo. O pedido vira uma tarefa de acompanhamento onde a equipe confere o envio, requer um novo (dizendo o porquê, sem apagar o que veio) ou cancela (com motivo). O cliente também pode enviar um documento por conta própria (envio espontâneo), e a equipe recebe um aviso para conferir. Há aviso por e-mail nos dois sentidos. Sem o Contato com o cliente ligado, não há pedido ao cliente.",
    veja: ["solicitacao-documento", "portal-cliente", "contato-cliente", "visivel-cliente", "documento"],
  },
  {
    id: "exigencia",
    termo: "Exigência",
    categoria: "casos",
    definicao:
      "O pedido do INSS ou da Justiça para complementar o processo, com prazo. No sistema vira, a partir de um template, as solicitações de documento e uma tarefa de prazo, para ninguém perder a data. Na exigência do INSS os 30 dias seguem a contagem de prazo do escritório: começam no próximo dia útil depois do andamento (do e-mail do INSS, quando é o robô que abre; do dia em que a equipe aplica o template, quando é à mão). A tarefa FATAL vence um dia antes do fatal, e o parceiro vê o fatal menos três.",
    veja: ["solicitacao-documento", "tarefa", "template-tarefa", "janela-prazo", "contagem-prazo"],
  },
  {
    id: "relogio-prazo",
    termo: "Relógio de prazos",
    sinonimos: ["contagem do indeferimento", "relógio do caso"],
    categoria: "casos",
    definicao:
      "A contagem que nasce quando um requerimento é indeferido e fixa as datas de cada etapa a partir dali: análise do indeferimento, montagem e revisão da inicial, protocolo e, quando cabe, o recurso ordinário. As datas não são chute nem combinação — saem da data do indeferimento, pela contagem de prazo do escritório, e por isso todo mundo vê a mesma. Cada processo tem o SEU relógio: dois requerimentos indeferidos no mesmo caso correm separados, e um não atrasa o outro.",
    veja: ["contagem-prazo", "janela-prazo", "prorrogacao", "reta-final", "tarefa", "montagem"],
    publico: "interno",
  },
  {
    id: "reta-final",
    termo: "Reta final",
    categoria: "casos",
    definicao:
      "Os últimos três dias antes da data planejada de uma etapa. Aí o adiamento só vai até amanhã — não dá para empurrar a tarefa para depois do prazo sem passar por um pedido de prorrogação. É a trava que impede a data combinada de virar uma data que ninguém cumpre.",
    veja: ["relogio-prazo", "prorrogacao"],
    publico: "interno",
  },
  {
    id: "prorrogacao",
    termo: "Pedido de prorrogação",
    sinonimos: ["pedir mais prazo"],
    categoria: "casos",
    definicao:
      "Passado o limite do relógio, a data não se muda sozinha: quem cuida da tarefa PEDE, dizendo até quando e por quê, e quem administra o escritório aprova ou recusa. Pedir exige a permissão de gerenciar tarefas; decidir é de quem é administrador. Enquanto não há decisão, o prazo continua o de antes.",
    veja: ["relogio-prazo", "reta-final", "admin"],
    publico: "interno",
  },
  {
    id: "janela-prazo",
    termo: "Janela de prazo",
    categoria: "casos",
    definicao:
      "O intervalo em que uma espera ainda é normal — por exemplo, aguardar documentos de uma exigência, ou a análise de um deferimento. Dentro da janela o sistema só acompanha; passou dela, ele pede uma decisão de quem cuida do caso, em vez de deixar a tarefa envelhecendo sem ninguém reparar.",
    veja: ["relogio-prazo", "contagem-prazo", "exigencia", "tarefa"],
    publico: "interno",
  },
  {
    id: "contagem-prazo",
    termo: "Contagem de prazo",
    sinonimos: ["início do prazo", "fatal menos 1", "prazo no fim de semana", "dia útil"],
    categoria: "casos",
    definicao:
      "A regra do escritório para prazo judicial e administrativo. A publicação ou o andamento do INSS chega num dia e o prazo começa a contar no próximo dia útil — veio na sexta, o primeiro dia é a segunda. Vale para todo prazo que o sistema calcula em dias a partir de hoje: um prazo de 1 dia criado na sexta vence na segunda; de 2 dias, na terça. Nos prazos LEGAIS (os 30 dias da exigência do INSS, o prazo da publicação judicial, o recurso) o sistema trabalha com o fatal menos um dia; nos prazos internos dos templates, o número é o que o escritório escolheu e não se tira nada. Nenhum prazo cai em sábado ou domingo: o que terminaria no fim de semana volta para a sexta; se essa sexta é hoje ou já passou, vai para a segunda. Prazo travado (fatal, com teto ou com relógio) só vai para a segunda se ela couber no limite; senão fica na sexta. Vale para tarefas e para o prazo do parceiro nos pedidos de documento, por qualquer caminho que o prazo nasça. Tarefa de perícia e a agenda ficam de fora: ali a data é a do compromisso. O sistema não conhece feriados — esses, quem cuida do caso confere.",
    veja: ["relogio-prazo", "janela-prazo", "exigencia", "tarefa"],
    publico: "interno",
  },
  {
    id: "tarefa",
    termo: "Tarefa",
    sinonimos: ["pendência da equipe", "to-do"],
    categoria: "casos",
    definicao:
      "A unidade de trabalho da equipe: título, responsável, prazo, prioridade e tipo (interna, prazo, perícia, pós-protocolo, contato com cliente). Está a fazer ou feita. Nasce à mão, de um template, de uma sugestão da IA ou de uma automação (e-mail do INSS, DJEN, perícia, conferência de documentos). A que nasce sem dono vai para quem analisa no escritório. Excluir pede motivo e a tarefa fica em Arquivados.",
    veja: ["template-tarefa", "agenda", "assistente", "relogio-prazo", "arquivados", "responsaveis-etapa", "radar-casos"],
  },
  {
    id: "template-tarefa",
    termo: "Template de tarefa",
    sinonimos: ["modelo de tarefa", "aplicar template"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "Um conjunto de tarefas, solicitações de documento e, às vezes, um compromisso na agenda, que se aplica a um caso de uma vez (atalho “Template” na tarefa) para padronizar rotinas como exigência, pós-protocolo ou perícia; alguns só registram um andamento. Cada escritório tem os seus, copiados do catálogo quando ele foi criado; quem pode editar o caso aplica. Cada template pode ser de processo administrativo, de processo judicial ou livre. Quem manda é o processo escolhido no formulário: com um processo judicial, os templates administrativos saem da lista (Perícia INSS, Exigência INSS, Indeferido, entre outros); com um requerimento, saem os judiciais (Perícia Judicial, Exigência Judicial). Os livres aparecem sempre. Se o processo é trocado depois e o template escolhido deixa de caber, ele sai junto com o que tinha preenchido, e a tela avisa; na agenda, quando só um template daquele tipo cabe no processo novo, ele entra no lugar.",
    veja: ["tarefa", "exigencia", "catalogo-escritorio"],
  },
  {
    id: "agenda",
    termo: "Agenda",
    sinonimos: ["compromisso", "audiência"],
    categoria: "casos",
    definicao:
      "Os compromissos do escritório: perícias, audiências, guichê OAB, atendimentos, reuniões e compromissos internos. Toda perícia agendada entra aqui sozinha; as tarefas sobre ela (acompanhar, contatar) ficam em Tarefas. Perícia e audiência têm uma data só (o fim acompanha o início); os outros tipos têm início e fim. Compromisso dado por realizado sai dos ativos do caso e fica em Arquivados. Perícia e audiência não se excluem sem motivo, como tarefa: o motivo fica nos andamentos do caso e as tarefas ligadas saem junto. O parceiro vê só as perícias e audiências dos casos dele, e o assistente só edita os compromissos atribuídos a ele. Datas sempre no horário de Brasília.",
    veja: ["pericia", "tarefa"],
  },
  {
    id: "pericia",
    termo: "Perícia",
    sinonimos: ["perícia médica", "perícia do INSS", "perícia judicial"],
    categoria: "casos",
    definicao:
      "O exame do INSS ou da Justiça, com data e local. Toda perícia agendada entra na agenda sozinha e gera tarefas de lembrete e acompanhamento, que ficam ligadas àquela perícia. O aviso ao parceiro é revisado no próprio agendamento ou vira a tarefa “Enviar aviso ao parceiro”. Ao anexar o comprovante, a IA preenche data e local — e recusa o arquivo que não é um agendamento, sem preencher nada. Remarcou a perícia editando a data na agenda, as tarefas abertas ligadas a ela vão junto. Responder se o cliente compareceu encerra aquela perícia, que sai dos ativos do caso — mesmo quando o compromisso está no nome de outra pessoa da equipe, porque é consequência da resposta; perícia concluída por engano pode ser reaberta na agenda. Registrar comparecimento ou resultado de uma perícia que ainda não aconteceu é possível, mas o sistema pergunta e exige a justificativa, que fica no andamento do caso. O que vem depois depende de onde a perícia corre: no INSS o resultado é o desfecho (deferido ou indeferido); na Justiça sai um laudo, e o processo segue.",
    veja: ["agenda", "tarefa", "laudo-pericia-judicial"],
  },
  {
    id: "laudo-pericia-judicial",
    termo: "Laudo da perícia judicial",
    sinonimos: ["laudo pericial", "laudo favorável", "laudo desfavorável", "conferir laudo"],
    categoria: "casos",
    definicao:
      "O que o perito junta ao processo depois da perícia judicial. Diferente da perícia do INSS, o laudo não é a decisão: favorável, parcialmente favorável ou desfavorável, o processo segue até a sentença. Por isso a tarefa “Conferir laudo da perícia judicial” registra o laudo e abre a análise dele — nunca as tarefas de benefício concedido. Perícia ligada a processo judicial é sempre tratada assim, qualquer que seja o template usado. Quando o tribunal publica a intimação para manifestar sobre o laudo, cada publicação gera a sua tarefa com prazo. Havendo uma perícia aguardando laudo naquele processo, o sistema também avisa na conferência dela e traz o prazo para hoje, sem concluir nem classificar: a publicação não diz o resultado, e ler o laudo é de quem cuida do caso. Havendo mais de uma, ele não marca nenhuma e abre “Analisar publicação do laudo”, para alguém ver de qual perícia é.",
    veja: ["pericia", "tarefa", "contagem-prazo"],
    publico: "interno",
  },
  {
    id: "processo",
    termo: "Processo administrativo × judicial",
    sinonimos: ["requerimento", "protocolo", "número CNJ", "ação"],
    categoria: "casos",
    definicao:
      "O administrativo é o protocolo no INSS (número do requerimento); o judicial é a ação na Justiça (número CNJ). Um caso pode ter os dois; andamentos e tarefas apontam para um deles. A tela Processos mostra todos os do escritório.",
    veja: ["fase", "datajud", "publicacao"],
  },
  {
    id: "publicacao",
    termo: "Publicação",
    sinonimos: ["intimação", "publicação órfã", "triagem"],
    categoria: "casos",
    definicao:
      "Uma intimação publicada no Diário (DJEN) para uma OAB do escritório. O sistema casa a publicação com o processo pelo número; a que não casa fica “órfã” e aparece na tela Publicações para alguém triar à mão.",
    veja: ["djen", "processo"],
  },
  {
    id: "etiqueta",
    termo: "Etiqueta",
    sinonimos: ["tag", "marcador"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "Um marcador colorido de cliente para organizar listas e filtros (por exemplo STATUS:ATIVO). Cada escritório tem as suas; administrador e advogado criam e editam.",
    veja: ["cliente"],
  },
  {
    id: "conversas",
    termo: "Conversas",
    sinonimos: ["comentários", "mensagens"],
    categoria: "casos",
    definicao:
      "Os comentários por caso entre a equipe e o parceiro, com aviso por e-mail a quem precisa responder. O parceiro só vê as conversas dos casos dele.",
    veja: ["caso", "parceiro"],
  },
  {
    id: "lead",
    termo: "Lead e Comercial",
    sinonimos: ["funil", "CRM", "captação"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "Lead é o contato que chegou pelo site — um cliente em potencial ou um advogado interessado em parceria. A tela Comercial é o funil: novo, triagem, análise, agendar, agendado, fechamento, handoff (vira caso), fechado, sem direito, perdido.",
    veja: ["caso", "parceria"],
  },
  {
    id: "senha-meu-inss",
    termo: "Senha do MEU INSS",
    sinonimos: ["senha gov.br", "senha do INSS"],
    categoria: "casos",
    definicao:
      "A senha do cliente no portal do INSS, guardada cifrada por caso. Quem lê — ou copia, agora num clique — fica na auditoria. Ler cobra a permissão de ler a senha: administrador e advogado têm, o assistente também (nos casos em que atua), e o financeiro não. O parceiro só alcança a senha dos casos que indicou, e apenas com vínculo ativo e aceite dos termos em dia — parceiro desligado ou sem aceite não lê, nem pela tela nem pela chamada direta.",
    veja: ["auditoria", "escopo", "aceite-termos", "troca-senha-meu-inss"],
  },

  {
    id: "organizar-documentos",
    termo: "Organizar documentos (conferência)",
    sinonimos: ["conferência de documentos", "conferência"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "No caso novo de parceiro, a primeira tarefa é conferir os documentos que chegaram. A IA já leu cada arquivo e diz o que ele é; a tarefa mostra só as exceções (“Preciso da sua ajuda nestes”), o que falta pela lista de documentos do caso e a pasta por link, se houver — o que a IA identificou fica recolhido. Quem confere corrige o tipo se precisar, deixa um recado opcional e clica em “Conferido — enviar para análise”: a análise abre no nome de quem analisa. Documento faltando não segura o caso; vai junto, anotado.",
    veja: ["leitura-automatica", "checklist-documentos", "responsaveis-etapa", "pasta-por-link", "documento"],
  },
  {
    id: "checklist-documentos",
    termo: "Documentos que o caso precisa ter",
    sinonimos: ["checklist", "lista base", "documentos exigidos"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "A lista que a conferência cobra. Tem duas partes: a lista base, que vale para todo caso, e a lista própria de cada tipo de benefício — as duas em Configurações → Tipos de benefício. Um item pode aceitar mais de um documento (por exemplo, CNIS ou CNIS resumido). Mudar a lista vale para as próximas conferências.",
    veja: ["tipo-beneficio", "organizar-documentos"],
  },
  {
    id: "responsaveis-etapa",
    termo: "Quem faz cada etapa",
    sinonimos: ["responsáveis por etapa"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "Em Configurações → Escritório, o administrador escolhe quem recebe cada tarefa do caso novo de parceiro: quem organiza os documentos, o substituto (se essa pessoa não estiver mais ativa) e quem analisa o caso — que também recebe as tarefas que nascem sem dono. Sem escolha, vale a ordem de sempre. Pessoa desligada deixa de receber sozinha.",
    veja: ["organizar-documentos", "tarefa", "desligar"],
  },
  {
    id: "pasta-por-link",
    termo: "Pasta por link",
    sinonimos: ["link da pasta", "OneDrive", "Dropbox", "pasta externa"],
    categoria: "casos",
    definicao:
      "Quem já tem os documentos numa pasta do OneDrive, Google Drive ou Dropbox cola o link no caso (no caso novo ou na aba Documentos), em vez de subir arquivo por arquivo. O sistema confere se a pasta abre sem login e mostra um selo: compartilhado, não compartilhado (pede login) ou não deu para conferir. Tirar o link do caso não apaga nada na pasta.",
    veja: ["documento", "google-drive", "organizar-documentos"],
  },
  {
    id: "radar-casos",
    termo: "Radar de casos",
    sinonimos: ["caso sem próximo passo", "caso órfão", "processo parado"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "O aviso no alto da tela Tarefas que conta os casos sem tarefa aberta e sem compromisso futuro, ou com processo judicial parado há 90 dias — casos de que ninguém vai ser lembrado, e é assim que prazo se perde. Os casos em acompanhamento judicial são vigiados pelo DataJud e pelo DJEN e só alarmam se algo exigir ação. Para resolver, basta abrir o caso e criar a próxima tarefa: ele sai do radar sozinho.",
    veja: ["tarefa", "datajud", "djen"],
  },
  {
    id: "montagem",
    termo: "Montagem → revisão → protocolo",
    sinonimos: ["montagem da inicial", "montagem de requerimento", "protocolo realizado"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "A sequência de tarefas para preparar uma petição inicial (judicial) ou um requerimento no INSS (administrativo): monta, envia para revisão, envia para protocolo e, no fim, “Protocolo realizado”. Cada etapa abre a seguinte no nome de quem a faz. No protocolo, o número do processo ou do requerimento é cadastrado e o parceiro é avisado. Na judicial, as datas vêm do relógio de prazos.",
    veja: ["relogio-prazo", "processo", "acompanhamento-processual"],
  },
  {
    id: "acompanhamento-processual",
    termo: "Acompanhamento e implantação",
    sinonimos: ["30/60/120", "implantação do benefício", "entrou em folha"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "Depois do protocolo administrativo, uma tarefa acompanha o requerimento por etapas: aos 30 dias, ouvidoria; aos 60, pedido por mora; aos 120, ação judicial — cada etapa é marcada como feita. Benefício concedido ainda não é benefício pago: a tarefa “Implantação do benefício” volta a cada 5 dias úteis (administrativo) ou 15 (judicial) até alguém confirmar que entrou em folha.",
    veja: ["montagem", "tarefa"],
  },
  {
    id: "arquivados",
    termo: "Ativos e Arquivados",
    sinonimos: ["feito", "excluídas", "canceladas"],
    categoria: "casos",
    publico: "interno",
    definicao:
      "Tarefa só tem dois estados: a fazer ou feito. A aba Ativos mostra o que está a fazer; Arquivados mostra o que foi feito e o que foi descartado (excluído ou cancelado, com quem fez), agrupado por mês, com só o mês mais recente aberto. Vale na tela Tarefas e na aba Atividades do caso.",
    veja: ["tarefa", "documento-apagado"],
  },
  {
    id: "troca-senha-meu-inss",
    termo: "Pedido de troca da senha do MEU INSS",
    categoria: "casos",
    definicao:
      "Quando a senha do cliente precisa mudar, a equipe pede ao parceiro pelo caso (“Pedir troca ao parceiro”). O pedido aparece para ele como as solicitações de documento — e-mail, Tarefas, Documentos pendentes —, mas em vez de anexar arquivo ele digita a nova senha, que é guardada cifrada; a equipe recebe uma tarefa avisando.",
    veja: ["senha-meu-inss", "solicitacao-documento"],
  },
  {
    id: "notificacoes",
    termo: "Notificações e Movimentações (o sino)",
    sinonimos: ["sino", "notificações", "movimentações"],
    categoria: "casos",
    definicao:
      "O sino do cabeçalho. Para a equipe, “Notificações”: andamentos, comentários, documentos, solicitações e processos novos, cada um levando direto à aba certa do caso. Para o parceiro, “Movimentações”: as novidades dos casos dele, que saem do sino quando ele abre o item ou marca todas como lidas.",
    veja: ["conversas", "andamento"],
  },
  // -------------------------------------------------------------------------
  // Parceria e financeiro
  // -------------------------------------------------------------------------
  {
    id: "parceria",
    termo: "Parceria (correspondência jurídica)",
    sinonimos: ["correspondência", "indicação"],
    categoria: "parceria",
    definicao:
      "O modelo comercial do escritório: o advogado parceiro indica o cliente e recebe um percentual dos honorários; o escritório toca o caso (administrativo e judicial) e fica com o restante. Procuração e contrato ficam com o escritório. O escritório também atende clientes diretos, sem parceiro.",
    veja: ["parceiro", "percentual-parceiro", "repasse"],
  },
  {
    id: "percentual-parceiro",
    termo: "Percentual do parceiro",
    sinonimos: ["comissão", "percentual"],
    categoria: "parceria",
    definicao:
      "A fatia dos honorários combinada com cada parceiro, definida no cadastro dele em Parceiros. É a base do cálculo do repasse e pode ser diferente de parceiro para parceiro.",
    veja: ["repasse", "parceria"],
  },
  {
    id: "repasse",
    termo: "Repasse",
    sinonimos: ["honorários do parceiro", "a pagar", "pago"],
    categoria: "parceria",
    definicao:
      "O valor devido ao parceiro por um caso: previsto (enquanto o caso corre), a pagar (honorário recebido) e pago. Fica na aba Repasses do caso. O parceiro acompanha só os seus; na equipe, quem tem acesso depende da permissão de repasses de cada papel (veja os papéis, com a lista lida do banco).",
    veja: ["percentual-parceiro", "financeiro", "advogado", "assistente", "parceiro"],
  },
  {
    id: "aceite-termos",
    termo: "Aceite de termos",
    sinonimos: ["termos da parceria", "onboarding"],
    categoria: "parceria",
    definicao:
      "No primeiro acesso, o parceiro confirma os dados (nome, CPF/CNPJ, OAB, endereço), lê o Acordo de Tratamento de Dados, o Termo de Uso e a Política de Privacidade e assina digitando o nome. O aceite fica registrado com data, hora, IP e versão, e o escritório baixa o comprovante em Parceiros. Até aceitar, ele não passa da tela de boas-vindas e não recebe nenhum dado de cliente — só um aviso genérico por dia (ver Aviso sem aceite). Quando os termos mudam de versão, o aceite é pedido de novo.",
    veja: ["parceiro", "convite", "aviso-sem-aceite"],
  },
  {
    id: "contrato",
    termo: "Contrato de honorários",
    categoria: "parceria",
    definicao:
      "O contrato de honorários do caso com o cliente. No sistema, é um documento do caso, do tipo “Contrato de honorários”. Pode ser gerado por modelo e enviado para assinatura eletrônica pela aba Documentos. Fica com o escritório, nunca com o parceiro.",
    veja: ["caso", "parceria", "gerar-contrato", "assinatura-eletronica"],
  },

  {
    id: "aviso-sem-aceite",
    termo: "Aviso sem aceite",
    sinonimos: ["sem aceite", "aviso genérico", "novidades nos seus casos"],
    categoria: "parceria",
    publico: "interno",
    definicao:
      "Parceiro que ainda não assinou a versão atual dos termos não recebe nenhum dado de cliente: no lugar dos e-mails de andamento, comentário e pedido de documento, recebe no máximo um aviso genérico por dia (“há novidades nos seus casos — entre e assine os termos”), e as mensagens dele na fila do WhatsApp são canceladas. Em Parceiros, ele aparece com o selo “sem aceite — não recebe os e-mails dos casos”. Quando assina, tudo volta ao normal. Quem é da equipe e também parceiro comercial não assina esses termos e recebe normalmente.",
    veja: ["aceite-termos", "parceiro", "whatsapp"],
  },
  {
    id: "armazenamento",
    termo: "Armazenamento",
    categoria: "parceria",
    publico: "interno",
    definicao:
      "A aba de Parceiros que mostra quanto espaço os documentos ocupam, somado pelo parceiro que indicou cada caso.",
    veja: ["parceiro", "documento"],
  },
  // -------------------------------------------------------------------------
  // Integracoes e automacoes
  // -------------------------------------------------------------------------
  {
    id: "ia",
    termo: "Assistente de IA",
    sinonimos: ["IA", "Claude", "OpenAI", "análise por IA"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "O escritório conecta a própria chave (Anthropic/Claude ou OpenAI/GPT) em Configurações → Integrações → IA do escritório. Salva, a chave nunca volta para a tela, e um selo diz se ela está salva e válida ou foi recusada pelo provedor. O modelo é escolhido entre os que a própria chave enxerga, com aviso de quais não leem PDF ou vão sair do ar. A equipe usa a IA para ler e identificar documentos, extrair dados do cliente e de perícias, ler os e-mails do INSS, triar andamentos, sugerir a próxima tarefa, redigir mensagens ao parceiro e analisar e conversar sobre o caso. Com a IA ligada, documentos e dados de saúde vão ao provedor, fora do Brasil; desligada, nenhuma tela usa IA. O consumo é cobrado na conta do escritório. Só usa quem tem a permissão de usar IA — parceiro não usa —, e quem recusa é o servidor, não só a tela.",
    veja: ["token-mcp", "analise-tecnica", "esforco-ia", "leitura-automatica"],
  },
  {
    id: "djen",
    termo: "DJEN",
    sinonimos: ["Diário de Justiça Eletrônico Nacional", "Comunica CNJ", "diário"],
    categoria: "automacoes",
    definicao:
      "O Diário de Justiça Eletrônico Nacional, do CNJ. É de onde vêm as publicações, buscadas toda madrugada pelas OABs cadastradas em cada escritório — a rotina roda uma vez por escritório, e a publicação só casa com processos dele.",
    veja: ["publicacao", "processo"],
  },
  {
    id: "datajud",
    termo: "DataJud",
    sinonimos: ["movimentações", "CNJ"],
    categoria: "automacoes",
    definicao:
      "A base pública do CNJ com as movimentações dos processos judiciais. O sistema sincroniza e cada movimentação vira um andamento com origem DataJud; a tela Processos → Movimentações mostra o feed do dia.",
    veja: ["andamento", "processo"],
  },
  {
    id: "email-inss",
    termo: "E-mail do INSS",
    sinonimos: ["Gmail", "caixa do INSS", "caixas do INSS"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "As caixas Gmail conectadas em Configurações → Integrações recebem as comunicações do MEU INSS — o escritório pode conectar várias. Cada e-mail é lido, casado com o cliente (pelo nome, pelo CPF ou pelo número do requerimento) e vira andamento — e tarefa, quando há prazo. O que não casa vira uma tarefa de revisão, para não se perder. Quem gerencia integrações conecta e desconecta as caixas; uma caixa que a rotina não consegue ler fica marcada para reconexão, sem derrubar as outras. Cada escritório só enxerga as próprias caixas e os próprios casos.",
    veja: ["andamento", "tarefa"],
  },
  {
    id: "google-drive",
    termo: "Google Drive",
    sinonimos: ["pasta do caso", "Drive"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "A pasta do cliente no Google Drive, ligada ao caso pela equipe (aba Documentos → “Vincular pasta”, entrando com a conta Google da pessoa). “Sync pasta” traz o que entrou lá, “Subir pendentes” leva para lá o que subiu no sistema e “Importar arquivos” traz arquivos avulsos; renomear e apagar no sistema também vale no Drive. Para pasta que o parceiro só compartilha por link, ver Pasta por link.",
    veja: ["documento", "pasta-por-link"],
  },
  {
    id: "legalmail",
    termo: "Legalmail",
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "Serviço de acompanhamento processual. O escritório cadastra a própria conta em Configurações → Integrações; com ela, a equipe busca processos pelo nome do cliente e importa movimentações. Só leitura: o sistema nunca escreve lá, e sem a conta cadastrada os botões não aparecem.",
    veja: ["processo"],
  },
  {
    id: "ti",
    termo: "TI (Tramitação Inteligente)",
    sinonimos: ["Tramitação Inteligente", "importar do TI"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "O sistema anterior, de onde a base foi migrada. Com a conta do escritório cadastrada em Integrações, a equipe ainda busca clientes pelo nome e importa notas para o caso; a sincronização automática está desligada desde agosto de 2026. Só leitura.",
    veja: ["cliente"],
  },
  {
    id: "whatsapp",
    termo: "WhatsApp",
    sinonimos: ["Evolution", "mensagem ao parceiro"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "O canal de mensagens com o parceiro. Cada escritório cadastra a própria instância do Evolution em Configurações → Integrações (a chave fica cifrada no servidor) e gera o token do webhook de entrada; o parceiro é ativado em Parceiros por um código enviado ao WhatsApp dele. As mensagens que ele manda chegam ao escritório daquela instância. O envio de mensagens pelo sistema tem fila própria e está pausado até ser retomado; quando voltar, mensagem para parceiro sem aceite dos termos é cancelada em vez de sair.",
    veja: ["parceiro", "aviso-sem-aceite"],
  },
  {
    id: "resumo-do-dia",
    termo: "Resumo do dia",
    sinonimos: ["digest", "e-mail das 6h45"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "O e-mail automático da manhã para a equipe interna ativa: movimentações processuais novas, publicações do DJEN (com e sem caso), processos que apareceram mas não estão no sistema e as tarefas atrasadas ou vencendo hoje, cada item com link para o caso. Sem novidade, não é enviado. Nesta versão a rotina automática atende o escritório padrão.",
    veja: ["tarefa", "agenda"],
  },
  {
    id: "webhook",
    termo: "Webhook",
    sinonimos: ["integração de saída", "n8n"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "Um aviso automático que o sistema envia a um endereço externo quando algo acontece — novo andamento, documento, tarefa — para outro sistema reagir, com cada envio assinado para o destino conferir a origem. Hoje a aba Webhooks mostra “Em breve”: a entrega era feita pelo n8n, que saiu das rotinas do sistema, e volta quando for refeita por function.",
    veja: ["admin"],
  },
  {
    id: "zapsign",
    termo: "ZapSign (assinatura eletrônica)",
    sinonimos: ["assinatura", "contrato para assinar"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "O serviço de assinatura eletrônica. Cada escritório cadastra a própria conta em Configurações → Integrações (o token da API fica cifrado no servidor), escolhe produção ou sandbox e gera o segredo do webhook de entrada. É por ele que o sistema envia um documento para assinar, acompanha o andamento e traz de volta o PDF assinado. Uma conta por escritório — o mesmo token em dois é recusado. O que a tela mostra ela só lê: quem fala com o ZapSign é sempre o servidor.",
    veja: ["assinatura-eletronica", "gerar-contrato", "webhook", "documento"],
  },
  {
    id: "assinatura-eletronica",
    termo: "Assinatura de documento",
    sinonimos: ["documento em assinatura", "assinar contrato"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "Um documento enviado para assinar pelo ZapSign, acompanhado na aba Documentos do caso: quem assina, em que etapa está (enviado, em curso, assinado, recusado) e o PDF quando pronto. Enviar abre a tarefa “Acompanhar assinatura”; ao assinar, ela se conclui e abre “Contrato assinado — dar prosseguimento”. Documento criado direto no ZapSign também aparece aqui: o sistema reconhece o cliente pelo CPF do signatário e, se não achar, abre só a tarefa pedindo o cadastro. Enviar é de quem envia documentos; a tela só lê a assinatura.",
    veja: ["zapsign", "gerar-contrato", "documento", "tarefa"],
  },
  {
    id: "gerar-contrato",
    termo: "Gerar contrato",
    sinonimos: ["contrato por modelo", "gerar contrato de honorários"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "Na aba Documentos do caso, “Gerar contrato” monta o contrato a partir de um modelo da conta do ZapSign, sem redigitar: a qualificação do cliente, o benefício do caso, o parceiro e a data vêm preenchidos do cadastro, e o percentual de honorários traz o padrão e o máximo do próprio modelo. “Conferir o contrato” mostra a prévia antes de enviar, sem criar nada no ZapSign. Ao enviar, segue o mesmo caminho da assinatura.",
    veja: ["contrato", "assinatura-eletronica", "zapsign", "documento"],
  },
  {
    id: "a-enviar",
    termo: "Aviso ao parceiro",
    sinonimos: ["enviar aviso ao parceiro", "aviso de perícia", "A enviar"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "O aviso de perícia ou audiência ao parceiro é revisado e enviado no próprio formulário do agendamento, antes de salvar. Quem desmarca o envio — ou quando a perícia chega por publicação ou andamento — ganha a tarefa “Enviar aviso ao parceiro”, para mandar depois. O aviso sai como comentário do caso, com e-mail. A antiga fila “A enviar” não existe mais.",
    veja: ["pericia"],
  },

  {
    id: "leitura-automatica",
    termo: "Leitura automática de documentos",
    sinonimos: ["identificar documentos", "fila de leitura", "a IA não lê"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "Com a IA do escritório ligada, o sistema lê sozinho os arquivos que chegam num caso — esperando os envios pararem por alguns minutos — e grava o que cada um é, de quando é e um resumo. Com confiança alta, o tipo do documento já fica definido; o resto vira sugestão a conferir. Cada arquivo é lido uma vez só, e cópia idêntica herda a leitura. A IA lê PDF e imagem (JPG, PNG, WebP, GIF); .docx, .xlsx, .zip e foto HEIC aparecem como “a IA não lê”. Arquivo que falha três vezes sai da fila com o motivo.",
    veja: ["organizar-documentos", "ia", "esforco-ia", "documento"],
  },
  {
    id: "esforco-ia",
    termo: "Esforço da IA",
    sinonimos: ["esforço do raciocínio", "effort"],
    categoria: "automacoes",
    publico: "interno",
    definicao:
      "Quanto a IA pensa antes de responder, tarefa por tarefa: Baixo, Médio ou Alto. Mais esforço dá resposta mais cuidadosa, porém mais lenta e com mais consumo na conta do provedor. Cada tarefa tem um padrão do sistema (analisar o caso e triar andamentos em Alto; identificar documentos, extrair, redigir e conversar em Médio), e o escritório troca qualquer uma em Configurações → Integrações → IA do escritório → Esforço do raciocínio por tarefa. Só faz efeito com modelo que recebe esforço (a tela avisa quando o modelo escolhido não recebe); cada chamada fica registrada com o nível usado.",
    veja: ["ia", "leitura-automatica"],
  },
  // -------------------------------------------------------------------------
  // Plataforma e QG
  // -------------------------------------------------------------------------
  {
    id: "legal-connect",
    termo: "Ampavia",
    sinonimos: ["marca do produto", "logo", "Legal Connect"],
    categoria: "plataforma",
    definicao:
      "O nome e a marca do produto — o símbolo em “A” com arco interno (branco e dourado sobre verde-petróleo). Aparece onde ainda não se sabe (ou não importa) o escritório: tela de entrada, criar/redefinir senha, aba do navegador, ícone do app, cabeçalho dos e-mails, QG e o “por Ampavia” no rodapé. Dentro do sistema, a barra lateral mostra a marca do escritório, com o “por Ampavia” embaixo.",
    veja: ["plataforma", "escritorio"],
  },
  {
    id: "plataforma",
    termo: "Plataforma",
    categoria: "plataforma",
    publico: "interno",
    definicao:
      "O sistema como um todo, que atende vários escritórios ao mesmo tempo. Quem opera a plataforma é a equipe do QG — e ela não faz parte de nenhum escritório: não vê clientes, casos nem documentos.",
    veja: ["qg", "escritorio"],
  },
  {
    id: "qg",
    termo: "QG da plataforma",
    sinonimos: ["QG", "headquarter", "superadmin", "painel da plataforma"],
    categoria: "plataforma",
    publico: "interno",
    definicao:
      "O painel, em endereço próprio, de onde a equipe da plataforma cria, edita, suspende e encerra escritórios e acompanha a saúde, o uso e a auditoria de todos — sem ver o conteúdo de nenhum. Só entra quem está na equipe do QG; ser administrador de um escritório não dá acesso.",
    veja: ["plataforma", "acesso-suporte", "escritorio-suspenso"],
  },
  {
    id: "acesso-suporte",
    termo: "Acesso de suporte",
    sinonimos: ["sessão de suporte", "suporte da plataforma"],
    categoria: "plataforma",
    publico: "interno",
    definicao:
      "O único caminho para alguém da plataforma ver o conteúdo de um escritório. A pessoa pede pelo QG, com motivo e prazo (até 72 horas); o pedido recebe um número automático (SUP-ano-sequência) que serve para achá-lo depois na auditoria e na conversa com o escritório. O administrador vê o aviso no topo e aprova ou recusa em Configurações → Suporte. Aprovado, o acesso é somente leitura, com uma faixa âmbar na tela, e cada tela aberta fica na auditoria do escritório. Encerra sozinho no prazo, ou antes — pelo administrador (Configurações → Suporte) ou pelo QG.",
    veja: ["admin", "auditoria", "qg"],
  },
  {
    id: "break-glass",
    termo: "Break-glass",
    sinonimos: ["acesso de emergência"],
    categoria: "plataforma",
    publico: "qg",
    definicao:
      "Acesso de suporte sem esperar a aprovação do escritório, para emergência. Só quem tem a marca no QG consegue; fica registrado na auditoria do escritório, que vê o que foi aberto. Se nunca for usado, é sinal de que pode ser tirado.",
    veja: ["acesso-suporte"],
  },
  {
    id: "escritorio-suspenso",
    termo: "Escritório suspenso",
    sinonimos: ["suspender", "suspensão"],
    categoria: "plataforma",
    publico: "interno",
    definicao:
      "Ninguém do escritório entra (todos veem o aviso de suspensão); os dados ficam intactos. O QG suspende com motivo e reativa quando resolver. O escritório padrão do sistema não pode ser suspenso.",
    veja: ["escritorio-encerrado", "qg"],
  },
  {
    id: "escritorio-encerrado",
    termo: "Escritório encerrado",
    sinonimos: ["encerrar", "encerramento"],
    categoria: "plataforma",
    publico: "interno",
    definicao:
      "Saiu do ar em definitivo. Os dados ficam guardados até a eliminação, que precisa de pedido, carência e a aprovação de uma segunda pessoa do QG.",
    veja: ["eliminacao", "escritorio-suspenso"],
  },
  {
    id: "eliminacao",
    termo: "Eliminação de dados",
    sinonimos: ["apagar escritório", "exclusão definitiva"],
    categoria: "plataforma",
    publico: "qg",
    definicao:
      "Apagar tudo de um escritório encerrado. Exige duas pessoas diferentes do QG (quem pede não aprova) e o fim da carência — 30 dias em produção. Irreversível; fica na auditoria da plataforma.",
    veja: ["escritorio-encerrado"],
  },
  {
    id: "escritorio-padrao",
    termo: "Escritório padrão do sistema",
    categoria: "plataforma",
    publico: "qg",
    definicao:
      "O primeiro escritório. É dele o catálogo que os escritórios novos copiam, e é só ele que ainda usa as credenciais antigas do sistema (WhatsApp, Legalmail e TI, quando não tem as próprias) e recebe o resumo do dia automático. Não pode ser suspenso nem encerrado.",
    veja: ["escritorio", "email-inss", "catalogo-escritorio"],
  },
  {
    id: "trocar-titular",
    termo: "Trocar titular",
    categoria: "plataforma",
    publico: "qg",
    definicao:
      "O QG passa a titularidade (o administrador principal) de um escritório para outra pessoa, a pedido — por exemplo quando o único administrador saiu. Fica na auditoria do escritório.",
    veja: ["admin", "qg"],
  },
  {
    id: "staff-dono",
    termo: "Dono (QG)",
    sinonimos: ["dona da plataforma"],
    categoria: "plataforma",
    publico: "qg",
    papelStaff: "dono",
    definicao:
      "Tudo no QG: cria, edita, suspende e encerra escritórios, opera membros, gerencia a equipe do QG e aprova eliminações. É o papel de quem responde pela plataforma.",
    veja: ["qg", "eliminacao"],
  },
  {
    id: "staff-operacao",
    termo: "Operação (QG)",
    categoria: "plataforma",
    publico: "qg",
    papelStaff: "operacao",
    definicao:
      "Cria, edita e suspende escritórios e opera membros (desativar, trocar titular). Não encerra escritório nem mexe na equipe do QG.",
    veja: ["qg"],
  },
  {
    id: "staff-suporte",
    termo: "Suporte (QG)",
    categoria: "plataforma",
    publico: "qg",
    papelStaff: "suporte",
    definicao:
      "Vê os painéis e pede acesso de suporte aos escritórios. Não cria, suspende nem encerra nada.",
    veja: ["acesso-suporte"],
  },
  {
    id: "staff-leitura",
    termo: "Leitura (QG)",
    categoria: "plataforma",
    publico: "qg",
    papelStaff: "leitura",
    definicao: "Só os painéis. Serve para quem acompanha números sem operar.",
    veja: ["qg"],
  },
  {
    id: "aal2",
    termo: "Verificação em duas etapas (AAL2)",
    sinonimos: ["MFA", "2FA", "segundo fator"],
    categoria: "plataforma",
    publico: "qg",
    definicao:
      "O segundo fator de autenticação (código do aplicativo autenticador), obrigatório para entrar no QG — quem chega sem ele cadastra o autenticador na hora, na própria tela. A exigência é uma chave no banco, ligada hoje em produção e no staging. Qualquer pessoa pode ativar o seu em Configurações → Segurança; a partir daí o código é pedido depois da senha.",
    veja: ["qg", "duas-etapas"],
  },

  {
    id: "catalogo-escritorio",
    termo: "Catálogo do escritório",
    sinonimos: ["templates padrão", "tipos de benefício padrão"],
    categoria: "plataforma",
    publico: "interno",
    definicao:
      "Os tipos de benefício e os templates de tarefa com que todo escritório nasce: o QG copia os do escritório padrão na criação, sem nenhum dado, nome ou responsável de outro escritório. Depois disso o catálogo é do escritório — o que ele muda não afeta os outros.",
    veja: ["tipo-beneficio", "template-tarefa", "qg", "escritorio-padrao"],
  },
  {
    id: "saude-rotinas",
    termo: "Saúde das rotinas",
    sinonimos: ["saúde da operação"],
    categoria: "plataforma",
    publico: "qg",
    definicao:
      "A aba Saúde da Operação do QG mostra a última execução de cada rotina automática (DJEN, DataJud, e-mail do INSS, resumo do dia, leitura de documentos…) e marca as que falharam. No staging e no local ela fica vazia, porque os agendamentos só existem em produção.",
    veja: ["qg", "djen", "email-inss"],
  },
  // -------------------------------------------------------------------------
  // Ambientes e tecnica
  // -------------------------------------------------------------------------
  {
    id: "ambientes",
    termo: "Ambientes: produção, staging e local",
    sinonimos: ["staging", "produção", "homologação"],
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "Produção é o sistema de verdade (marasandraconnect.com). Staging (staging.marasandraconnect.com) é onde cada mudança é validada antes, com uma cópia semanal da produção com os dados trocados (o espelho) e contas de teste por papel. Local é a máquina de quem desenvolve, que começa cada tarefa copiando o staging. Cada um tem o próprio banco; fora o espelho e essa cópia — que só vão de cima para baixo —, nada passa de um para o outro.",
    veja: ["release", "migration", "espelho", "escritorio-canario"],
  },
  {
    id: "release",
    termo: "Release",
    sinonimos: ["deploy", "subir para produção"],
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "Levar para a produção um lote que já foi validado no staging. Depois do release, o card correspondente vai para a coluna Produção do board.",
    veja: ["ambientes", "board"],
  },
  {
    id: "board",
    termo: "Board (Ampavia)",
    sinonimos: ["quadro", "cards", "issue"],
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "O quadro no GitHub onde vive o trabalho aberto. Cada card é uma issue e anda pelas colunas Backlog → Lote atual → Em revisão → Validar no staging → Produção.",
    veja: ["release"],
  },
  {
    id: "migration",
    termo: "Migration",
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "Um arquivo SQL que altera o banco de dados. Aplica-se na ordem local → staging → produção e fica registrado no banco em que rodou — é esse registro que diz se uma mudança já chegou à produção.",
    veja: ["ambientes"],
  },
  {
    id: "rls",
    termo: "RLS (segurança por linha)",
    sinonimos: ["Row Level Security", "policy", "regra do banco"],
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "A regra do banco que decide, linha a linha, quem vê e grava o quê. É ela — não a tela — que garante o isolamento entre escritórios e entre papéis. Por isso “o botão sumiu” e “o banco recusou” são a mesma regra vista de dois lados.",
    veja: ["isolamento", "permissao"],
  },
  {
    id: "gate-permissao",
    termo: "Gate de permissão",
    sinonimos: ["espelho de exigências", "botão que some"],
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "O jeito de a tela saber o que o servidor vai aceitar. A exigência de cada escrita é declarada uma única vez, num espelho das regras do banco, e a tela pergunta a ele — nunca escreve a permissão à mão. Um conferidor automático compara o espelho com o banco e acusa sobra ou falta, para não voltar a existir botão que oferece o que o banco recusa.",
    veja: ["rls", "permissao", "edge-function"],
  },
  {
    id: "edge-function",
    termo: "Edge function",
    sinonimos: ["função de servidor", "backend"],
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "Código que roda no servidor para o que o navegador não pode fazer sozinho: falar com a IA, com o Gmail, com o DJEN, enviar e-mail. Toda função começa conferindo quem chama, em qual escritório e — quando a ação pede uma permissão — se quem chama tem essa permissão; daí para a frente trabalha presa a esse escritório.",
    veja: ["ia", "gate-permissao", "email-inss"],
  },
  {
    id: "espelho",
    termo: "Espelho do staging",
    sinonimos: ["anonimização", "cópia semanal"],
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "Toda segunda de manhã, os dados de produção são copiados para o staging com nomes, CPFs, e-mails e telefones trocados — por isso o staging tem casos parecidos com os de verdade sem ser os de verdade. O espelho recria as contas de teste e o escritório Canário e preserva a chave de IA do staging. Se falhar, abre um card no board sozinho, e o staging fica na última cópia boa.",
    veja: ["ambientes", "escritorio-canario"],
  },
  {
    id: "escritorio-canario",
    termo: "Escritório Canário",
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "O escritório de teste que só existe no staging e no local, com uma conta de teste para cada papel. As conferências automáticas de cada lote escrevem só nele e desfazem tudo no fim, para não tocar nos dados espelhados.",
    veja: ["ambientes", "espelho"],
  },
  {
    id: "regua",
    termo: "Régua",
    sinonimos: ["teste de regra"],
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "Um teste automático que cobra uma regra do projeto — por exemplo, que toda chamada de IA fique registrada, que o aceite seja conferido antes de qualquer e-mail, ou que a lista de documentos seja a mesma na tela e no servidor. As réguas rodam em todo PR para staging ou main; régua vermelha segura o merge.",
    veja: ["tunel", "gate-permissao", "release"],
  },
  {
    id: "tunel",
    termo: "Túnel (fonte única)",
    sinonimos: ["fonte única", "fonte de verdade"],
    categoria: "tecnico",
    publico: "interno",
    definicao:
      "Uma regra que mora num lugar só — quem pode o quê, o fuso de Brasília, a chave de IA, o aceite dos termos — e que todo o resto do sistema consulta, em vez de várias cópias que se desencontram. Quando aparece a segunda cópia de uma lógica, ela vira túnel, e uma régua acusa quem passa por fora.",
    veja: ["regua", "gate-permissao"],
  },
];
