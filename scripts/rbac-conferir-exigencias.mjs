// Confere o espelho do front (`src/lib/rbac/exigencias.ts`) contra o que o BANCO
// realmente exige. É a resposta automática para "ainda falta alguma?" — a
// pergunta que a auditoria de 24/09 teve de responder à mão
// (planning/RBAC_AUDITORIA_TELAS.md).
//
// Compara três listas:
//   1. policies `perm_*` de escrita  → tabela, operação, permissão e ESCOPO cobrado;
//   2. RPCs do schema `public` que chamam `private.tem_permissao`;
//   3. edge functions com `permissao:` no `exigirUsuario` (lidas do código).
//
// E confere uma quarta coisa, do mesmo espírito: quem MUDA ACESSO tem de
// AUDITAR (planning/AUDITABILIDADE.md). A lista `DEVEM_AUDITAR` abaixo é a
// régua; se alguém reescrever uma dessas funções e perder o `private.auditar`
// no caminho, isto acusa — foi assim que a troca de papel ficou sem rastro por
// uma semana inteira.
//
// Sai 0 quando bate, 1 quando diverge (e diz exatamente o que sobra ou falta).
//
//   node scripts/rbac-conferir-exigencias.mjs --local
//   node scripts/rbac-conferir-exigencias.mjs --staging
//   node scripts/rbac-conferir-exigencias.mjs               # produção
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const flag = process.argv.find((a) => a === "--local" || a === "--staging");
const alvo = flag ?? "(produção)";

function sql(q) {
  const args = ["scripts/msc-sql.mjs", ...(flag ? [flag] : []), q];
  const out = execFileSync("node", args, { encoding: "utf8" });
  const txt = out.split("\n").filter((l) => !l.startsWith("[msc-sql]")).join("\n").trim();
  return txt ? JSON.parse(txt) : [];
}

// ---------- o que o banco exige ----------
const policies = sql(`
  select tablename as tabela, lower(cmd) as cmd,
         coalesce(qual, with_check) as regra
    from pg_policies
   where schemaname = 'public' and policyname like 'perm\\_%'
     and cmd in ('INSERT','UPDATE','DELETE')
   order by 1, 2`);

// Lê a regra INTEIRA. Ela tem duas formas:
//   tem_permissao('x:y', NULL)                                  -> qualquer escopo
//   tem_permissao('x:y','todos') OR (tem_permissao('x:y','atribuidos') AND col = auth.uid())
// Ler só o primeiro `tem_permissao(...)` (como este script fazia) faz a segunda
// parecer "exige escopo todos" — foi assim que o espelho nasceu errado em 24/09.
// O segundo argumento é OPCIONAL: `tem_permissao('x:y')` (a forma da
// migration_rbac_18 e da 27) renderiza sem ele, e a regex antiga exigia a
// vírgula — então essas policies eram PULADAS em silêncio, e "não conferido"
// ficava com a cara de "conferido". Pego em 27/09.
function lerRegra(regra) {
  const perms = [...regra.matchAll(/tem_permissao\('([a-z_:]+)'::text(?:, *(?:'([a-z]+)'::text|NULL))?/g)]
    .map((m) => ({ permissao: m[1], escopo: m[2] ?? null }));
  if (perms.length === 0) return null;
  const permissao = perms[0].permissao;
  const restrito = perms.find((p) => p.escopo && p.escopo !== "todos");
  if (!restrito) return { permissao, proprio: null };
  const col = regra.match(/\(([a-z_]+) = \( SELECT auth\.uid\(\)/);
  return { permissao, proprio: { escopo: restrito.escopo, coluna: col ? col[1] : "?" } };
}

// `substring` e não `regexp_matches(..., 'g')`: a função de conjunto quebra o
// caminho do msc-sql local (que agrega o resultado).
const rpcs = sql(`
  select p.proname as nome,
         substring(pg_get_functiondef(p.oid) from 'tem_permissao\\(''([a-z_:]+)''') as permissao
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     -- prokind = 'f': pg_get_functiondef recusa agregados (o banco local
     -- tem um array_agg no public e a consulta morria só lá).
     and p.prokind = 'f'
     and pg_get_functiondef(p.oid) like '%tem_permissao%'
   order by 1`);

// ---------- o que o front declara ----------
const arq = fs.readFileSync(path.resolve("src/lib/rbac/exigencias.ts"), "utf8");
const bloco = (nome) => {
  const i = arq.indexOf(`export const ${nome}`);
  if (i < 0) return "";
  const fim = arq.indexOf("\n};", i);
  return arq.slice(i, fim);
};
const OP = { insert: "inserir", update: "atualizar", delete: "excluir" };

/** Corpo `{ … }` de uma chave do bloco, contando chaves (a entrada pode ter várias linhas). */
function corpoDaChave(txt, chave) {
  const i = txt.indexOf(`\n  ${chave}: {`);
  if (i < 0) return null;
  let j = txt.indexOf("{", i);
  let nivel = 0;
  for (let k = j; k < txt.length; k++) {
    if (txt[k] === "{") nivel++;
    else if (txt[k] === "}") { nivel--; if (nivel === 0) return txt.slice(j + 1, k); }
  }
  return null;
}

function lerEntrada(txt) {
  const perm = txt.match(/permissao: "([a-z_:]+)"/);
  if (!perm) return null;
  const pr = txt.match(/proprio: \{ escopo: "([a-z]+)", coluna: "([a-z_]+)" \}/);
  return { permissao: perm[1], proprio: pr ? { escopo: pr[1], coluna: pr[2] } : null };
}
function frontEscrita(tabela, op) {
  const corpo = corpoDaChave(bloco("ESCRITA"), tabela);
  if (!corpo) return null;
  const porOp = corpo.match(new RegExp(`${OP[op]}: \\{[^}]*(?:\\{[^}]*\\}[^}]*)*\\}`));
  const todas = corpo.match(/todas: \{[^}]*(?:\{[^}]*\}[^}]*)*\}/);
  const trecho = porOp?.[0] ?? todas?.[0];
  return trecho ? lerEntrada(trecho) : null;
}
function frontMapa(nome) {
  const txt = bloco(nome);
  const out = {};
  for (const m of txt.matchAll(/"?([a-z_:-]+)"?: \{ permissao: "([a-z_:]+)"(?:, escopo: "([a-z]+)")? \}/g)) {
    out[m[1]] = { permissao: m[2], escopo: m[3] ?? null };
  }
  return out;
}

// ---------- comparação ----------
const problemas = [];
let puladas = 0;
for (const p of policies) {
  const banco = lerRegra(p.regra);
  if (!banco) {
    // Nunca em silêncio: policy `perm_*` que este script não consegue LER é
    // policy não conferida, e foi assim que a forma de um argumento passou
    // batida. Some do número e aparece na saída.
    puladas++;
    problemas.push(`NÃO CONSEGUI LER: policy perm_* de ${p.tabela}.${p.cmd} — regra: ${p.regra.slice(0, 80)}`);
    continue;
  }
  const f = frontEscrita(p.tabela, p.cmd);
  if (!f) { problemas.push(`FALTA no front: ${p.tabela}.${p.cmd} exige ${banco.permissao}`); continue; }
  if (f.permissao !== banco.permissao) {
    problemas.push(`PERMISSÃO DIFERENTE: ${p.tabela}.${p.cmd} — banco ${banco.permissao}, front ${f.permissao}`);
  }
  const b = banco.proprio ? `${banco.proprio.escopo}/${banco.proprio.coluna}` : "não";
  const t = f.proprio ? `${f.proprio.escopo}/${f.proprio.coluna}` : "não";
  if (b !== t) {
    problemas.push(`ESCOPO DIFERENTE: ${p.tabela}.${p.cmd} — banco aceita próprio: ${b}, front: ${t}`);
  }
}
const rpcFront = frontMapa("RPC");
const rpcBanco = {};
for (const r of rpcs) {
  // Fora: o próprio helper e quem chama `tem_permissao` com permissão variável
  // (aí não há uma exigência fixa para a tela espelhar).
  if (!r.permissao || r.nome === "tem_permissao") continue;
  rpcBanco[r.nome] = r.permissao;
}
for (const [nome, perm] of Object.entries(rpcBanco)) {
  if (!rpcFront[nome]) problemas.push(`FALTA no front: RPC ${nome} exige ${perm}`);
  else if (rpcFront[nome].permissao !== perm) problemas.push(`PERMISSÃO DIFERENTE: RPC ${nome} — banco ${perm}, front ${rpcFront[nome].permissao}`);
}
for (const nome of Object.keys(rpcFront)) {
  if (!rpcBanco[nome]) problemas.push(`SOBRA no front: RPC ${nome} não exige permissão no banco`);
}

// edge functions: a verdade está no código delas
const fnFront = frontMapa("FUNCTION");
const dirFn = path.resolve("supabase/functions");
for (const d of fs.readdirSync(dirFn)) {
  const idx = path.join(dirFn, d, "index.ts");
  if (!fs.existsSync(idx)) continue;
  // `exigirUsuario` e `exigirUsuarioOuSistema` (esta com o nome do job no meio)
  const m = fs.readFileSync(idx, "utf8").match(/exigirUsuario(?:OuSistema)?\(req,[^)]*permissao: "([a-z_:]+)"/);
  if (m && !fnFront[d]) problemas.push(`FALTA no front: function ${d} exige ${m[1]}`);
  else if (m && fnFront[d].permissao !== m[1]) problemas.push(`PERMISSÃO DIFERENTE: function ${d} — código ${m[1]}, front ${fnFront[d].permissao}`);
  else if (!m && fnFront[d]) problemas.push(`SOBRA no front: function ${d} não exige permissão`);
}

// ---------- quarta lista: quem muda acesso tem de auditar ----------
// Cada entrada é uma função de `public` que, se existir no banco-alvo, precisa
// chamar `private.auditar`. Entrada nova aqui = conserto de gap no
// planning/AUDITABILIDADE.md. `definir_admin` fica de fora de propósito:
// delega para `definir_papel`, então auditar uma cobre a outra.
const DEVEM_AUDITAR = [
  // acesso de gente (migration_rbac_20 e 25)
  "definir_papel", "definir_permissao_do_membro", "resetar_permissoes_do_membro",
  "desligar_interno", "reativar_interno", "desligar_parceiro", "reativar_parceiro",
  // destruição de dado do cliente (migration_rbac_25)
  "excluir_cliente",
  // escritório, plataforma e suporte (migration_rbac_05 e 07)
  "escritorio_definir_marca", "qg_criar_escritorio", "qg_atualizar_escritorio",
  "qg_suspender_escritorio", "qg_reativar_escritorio", "qg_encerrar_escritorio",
  "qg_pedir_eliminacao", "qg_aprovar_eliminacao", "qg_trocar_titular",
  "qg_definir_staff", "qg_desativar_membro", "qg_vincular_primeiro_admin",
  "qg_suporte_solicitar", "qg_suporte_encerrar", "suporte_responder", "suporte_encerrar",
  // credencial do escritório: quem desliga a leitura de uma caixa do INSS
  "gmail_inss_desconectar",
];
const auditam = sql(`
  select p.proname as nome,
         (position('private.auditar' in pg_get_functiondef(p.oid)) > 0) as audita
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind = 'f'
     and p.proname = any(array[${DEVEM_AUDITAR.map((f) => `'${f}'`).join(",")}])
   order by 1`);
const mapaAudita = Object.fromEntries(auditam.map((r) => [r.nome, r.audita === true || r.audita === "true"]));
let conferidasAudita = 0;
for (const f of DEVEM_AUDITAR) {
  if (!(f in mapaAudita)) continue; // não existe neste banco (migration ainda não aplicada)
  conferidasAudita++;
  if (!mapaAudita[f]) problemas.push(`NÃO AUDITA: ${f} muda acesso/apaga dado e não chama private.auditar`);
}

// ---------- o ponto cego: escrita fora do modelo de permissão ----------
// O espelho só compara tabelas que JÁ têm policy `perm_*` de escrita. Tabela
// cuja escrita ficou na policy antiga (`is_interno()`) é invisível para ele — foi
// assim que `analises_tecnicas` deixou o financeiro gravar análise técnica até
// 27/09, quando a spec `rbac-matriz-por-papel` pegou.
//
// Aqui a pergunta é outra: existe tabela com escrita permitida a `authenticated`
// SEM nenhuma policy restritiva que cobre permissão? Se existir e não estiver na
// lista abaixo, é candidata a furo.
const ESCRITA_SEM_PERMISSAO_OK = {
  comentarios: "colaboração comum; o delete já é do autor ou admin (rbac_16)",
  conversa_leitura: "marcador de leitura por pessoa",
  notificacao_dispensada: "marcador por pessoa",
  notificacoes: "criadas pelo sistema; delete só da própria (rbac_16)",
  mensagens: "conversa do caso; entrada pelo sistema",
  usuarios: "privilégios guardados por gatilho (migration_usuarios_guard_privilegios)",
  relogios_prazo:
    "correção manual do relógio é do ADMIN por desenho (is_admin), e is_admin não se " +
    "delega a uma pessoa como uma permissão — é mais restrito, não menos. A escrita " +
    "normal (abrir, avançar etapa, prorrogar) passa pelos RPCs SECURITY DEFINER (#397).",
  webhook_config: "admin por papel, módulo 'Em breve' (rbac_18)",
  webhook_destinos: "idem; escrita revogada de authenticated",
  repasses: "não existe permissão de escrita no modelo (só repasses:ler) — decisão de produto pendente",
  contratos_parceria: "nenhum código escreve nela hoje — decisão pendente",
};
const semTrava = sql(`
  with alvo as (
    select c.oid, c.relname::text as tabela
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polpermissive
                     and p.polcmd::text in ('a','w','d','*'))
  ),
  restritiva as (
    select p.polrelid,
           bool_or(coalesce(pg_get_expr(p.polwithcheck, p.polrelid),
                            pg_get_expr(p.polqual, p.polrelid)) like '%tem_permissao%') as com_permissao
      from pg_policy p
     where not p.polpermissive and p.polcmd::text in ('a','w','d','*')
     group by 1
  )
  select a.tabela from alvo a
    left join restritiva r on r.polrelid = a.oid
   where coalesce(r.com_permissao, false) = false
   order by 1`);
for (const { tabela } of semTrava) {
  if (!(tabela in ESCRITA_SEM_PERMISSAO_OK)) {
    problemas.push(`ESCRITA SEM PERMISSÃO: ${tabela} aceita escrita de authenticated sem policy restritiva de permissão`);
  }
}
for (const t of Object.keys(ESCRITA_SEM_PERMISSAO_OK)) {
  if (!semTrava.some((x) => x.tabela === t) && sql(`select 1 as x from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='${t}'`).length) {
    problemas.push(`SOBRA na lista: ${t} já tem trava de permissão na escrita — tire da lista ESCRITA_SEM_PERMISSAO_OK`);
  }
}

// edge functions que mudam acesso ou identidade e têm de auditar elas mesmas
// (o banco não as vê: a trilha é um insert em `auditoria` no código delas).
const FN_DEVEM_AUDITAR = {
  "integracoes-escritorio": "integracao.salvar / integracao.testar",
  "update-parceiro": "parceiro.email_alterado",
  "excluir-parceiro": "parceiro.excluido",
  "convidar-usuario": "equipe.convidado / parceiro.convidado",
  "gmail-oauth-callback": "integracao.caixa_conectada",
  "redefinir-2fa": "membro.2fa_redefinido",
};
let conferidasFnAudita = 0;
for (const [fn, acoes] of Object.entries(FN_DEVEM_AUDITAR)) {
  const idx = path.join(dirFn, fn, "index.ts");
  if (!fs.existsSync(idx)) continue;
  conferidasFnAudita++;
  const src = fs.readFileSync(idx, "utf8");
  // Pelo TÚNEL: `_shared/auditoria.ts`. Insert à mão não conta (regra abaixo).
  if (!/from ["']\.\.\/_shared\/auditoria\.ts["']/.test(src) || !/\bauditar(Verificado)?\(/.test(src)) {
    problemas.push(`NÃO AUDITA: function ${fn} devia registrar ${acoes} pelo túnel _shared/auditoria.ts`);
  }
}

// Fonte única: só o túnel escreve na `auditoria`. Quatro functions montavam o
// insert à mão até 27/09, cada uma repetindo `tipo_ator` e o tratamento de erro
// — e uma engolia a falha. Quem voltar a escrever direto aparece aqui.
const TUNEL_AUDITORIA = "_shared/auditoria.ts";
for (const d of fs.readdirSync(dirFn)) {
  const idx = path.join(dirFn, d, "index.ts");
  if (!fs.existsSync(idx)) continue;
  const src = fs.readFileSync(idx, "utf8");
  if (/from\(["']auditoria["']\)\s*\n?\s*\.insert/.test(src)) {
    problemas.push(`FORA DO TÚNEL: function ${d} escreve na auditoria direto — use auditar() de ${TUNEL_AUDITORIA}`);
  }
}

// ---------- quem lê largo tem de estar PRESO a um escritório ----------
// Service role ignora RLS. Function que consulta tabela de domínio SEM partir
// de uma linha já validada por `exigirRecurso` lê o banco inteiro — e foi assim
// que `listar-clientes-ti` e `listar-processos-legalmail` vazaram entre
// escritórios. Estas têm de passar pelo túnel `escopado` (_shared/auth.ts), que
// filtra por construção em vez de depender de alguém lembrar de embrulhar cada
// query. O `digest-diario` é o caso que mais dói: ele manda e-mail.
const FN_DEVEM_ESCOPAR = {
  "digest-diario": "resumo do dia: lê andamentos, publicações e tarefas do escritório e manda e-mail",
  "inss-email-processor": "cria caso, cliente, andamento e tarefa a partir da caixa do escritório",
  "sync-djen-publicacoes": "cron do DJEN: publicações e andamentos de todos os processos monitorados",
  "listar-clientes-ti": "lista clientes (vazou em 24/09 antes do escopo)",
  "listar-processos-legalmail": "lista processos (idem)",
  "whatsapp-inbound": "casa a mensagem com caso e documento pelo telefone",
  "zapsign-webhook": "acha a assinatura pelo token do documento e grava o PDF assinado no caso",
  "excluir-parceiro": "cascata de desvínculo em casos, documentos e andamentos",
};
let conferidasEscopo = 0;
for (const [fn, porque] of Object.entries(FN_DEVEM_ESCOPAR)) {
  const idx = path.join(dirFn, fn, "index.ts");
  if (!fs.existsSync(idx)) continue;
  conferidasEscopo++;
  const src = fs.readFileSync(idx, "utf8");
  if (!/\bescopado\(/.test(src)) {
    problemas.push(`SEM ESCOPO: function ${fn} devia usar escopado() — ${porque}`);
  }
}

// trilhas de exclusão que têm de existir com o gatilho ligado (migration_rbac_26)
const TRILHAS = [["documentos", "documentos_excluidos"], ["andamentos", "andamentos_excluidos"]];
const gatilhos = sql(`
  select c.relname as tabela, t.tgname as gatilho
    from pg_trigger t join pg_class c on c.oid = t.tgrelid
   where not t.tgisinternal and t.tgname = 'zz_trilha_exclusao'
     and c.relname = any(array[${TRILHAS.map(([t]) => `'${t}'`).join(",")}])`);
const comGatilho = new Set(gatilhos.map((g) => g.tabela));
const tabelas = sql(`
  select table_name as t from information_schema.tables
   where table_schema = 'public'
     and table_name = any(array[${TRILHAS.map(([, x]) => `'${x}'`).join(",")}])`);
const temTabela = new Set(tabelas.map((r) => r.t));
for (const [origem, trilha] of TRILHAS) {
  if (!temTabela.has(trilha)) continue; // migration_rbac_26 ainda não aplicada aqui
  if (!comGatilho.has(origem)) problemas.push(`SEM GATILHO: ${origem} apaga sem registrar em ${trilha}`);
}

// ---------------------------------------------------------------------------
// Quem alcança as funções do schema public.
//
// A regra é da `migration_revoke_execute_anon`: `anon` só nos 4 helpers que
// aparecem DENTRO de policy, default, constraint ou índice — sem EXECUTE neles
// a consulta do próprio dono da linha falharia. Todo o resto é de
// `authenticated` (as RPCs que o front chama) e `service_role`.
//
// O que corrói isso é o padrão do Postgres: função nova nasce com EXECUTE para
// PUBLIC, e `create or replace` preserva os grants — mas `drop` + `create`, que
// é o que se faz quando o TIPO DE RETORNO muda, os perde e volta ao padrão.
// Aconteceu em 28/09 com `permissoes_do_membro`: a migration que acrescentou a
// coluna `detalhe` recriou a função e ela virou a única RPC da família
// alcançável por PUBLIC. Não vazou dado (o corpo cobra `equipe:gerenciar` e a
// sessão anônima leva 42501), mas ser a exceção da família é o começo do
// próximo furo.
//
// Função de GATILHO fica de fora: o Postgres confere o privilégio no
// CREATE TRIGGER, não a cada disparo — foi a decisão da própria migration.
// O que ela chama por dentro, não: ver a seção seguinte.
const HELPERS_DE_POLICY = ["caso_do_parceiro", "is_admin", "is_interno", "parceiro_ativo", "caso_do_cliente", "sou_este_cliente"];
const abertas = sql(`
  select r.routine_name as nome, r.grantee as quem
    from information_schema.routine_privileges r
    join pg_proc p on p.proname = r.routine_name
    join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
   where r.routine_schema = 'public' and r.privilege_type = 'EXECUTE'
     and r.grantee in ('PUBLIC', 'anon')
     and p.prorettype <> 'trigger'::regtype
   group by r.routine_name, r.grantee`);
let conferidasAbertura = 0;
for (const { nome, quem } of abertas) {
  conferidasAbertura++;
  if (quem === "anon" && HELPERS_DE_POLICY.includes(nome)) continue; // previsto
  problemas.push(`ABERTA DEMAIS: ${nome} tem EXECUTE para ${quem} (regra: anon só nos helpers de policy)`);
}

// ---------------------------------------------------------------------------
// O outro lado da mesma regra: o que o navegador executa SEM chamar pelo nome.
//
// Função de gatilho não precisa de EXECUTE — mas o que um gatilho SECURITY
// INVOKER chama por dentro precisa, porque ele roda como quem gravou na tabela.
// Idem para o que uma policy chama. O "fecha tudo" de 21/09 esqueceu isso e o
// template "Concedido" pela tela quebrou com `permission denied for function
// implementacao_cadencia` até 29/09, deixando uma cópia parcial por tentativa.
//
// A resposta vem do túnel `private.funcoes_fechadas_no_caminho()` — a mesma
// função que trava as migrations de EXECUTE. Exceção só com motivo, aqui.
const FECHADA_NO_CAMINHO_OK = {};
const tunelCaminho = sql(
  `select to_regprocedure('private.funcoes_fechadas_no_caminho()') is not null as existe`,
)[0];
const temTunelCaminho = tunelCaminho?.existe === true || tunelCaminho?.existe === "true";
const fechadasNoCaminho = temTunelCaminho
  ? sql(`select origem, funcao from private.funcoes_fechadas_no_caminho()`)
  : [];
if (!temTunelCaminho) {
  problemas.push("NÃO CONFERIDO: private.funcoes_fechadas_no_caminho() não existe — rode a migration_execute_funcoes_de_gatilho");
}
for (const { origem, funcao } of fechadasNoCaminho) {
  if (FECHADA_NO_CAMINHO_OK[funcao]) continue;
  problemas.push(`FECHADA NO CAMINHO: ${origem} chama ${funcao}, sem EXECUTE para authenticated — a escrita da tela estoura "permission denied"`);
}

// ---------------------------------------------------------------------------
// A conta das edge functions (service_role) alcança as tabelas do public?
//
// Em 23/10 a produção tinha o padrão de tabela nova SEM SELECT/INSERT/UPDATE/
// DELETE para service_role, e o staging com — então o local (cópia do staging)
// e toda a suíte passavam, e em produção o registro de uso da IA falhava em
// silêncio desde 18/10 (item f44). A régua mora no banco,
// `private.service_role_sem_acesso()` (migration_service_role_tabelas), e é a
// mesma que a migration usa para se conferir.
const temReguaServico = (() => {
  const r = sql(`select to_regprocedure('private.service_role_sem_acesso()') is not null as existe`)[0];
  return r?.existe === true || r?.existe === "true";
})();
const semServico = temReguaServico ? sql(`select objeto, falta from private.service_role_sem_acesso()`) : [];
if (!temReguaServico) {
  problemas.push("NÃO CONFERIDO: private.service_role_sem_acesso() não existe — rode a migration_service_role_tabelas");
}
for (const { objeto, falta } of semServico) {
  problemas.push(`SEM ACESSO DO SERVIDOR: ${objeto} — service_role não tem ${falta}; edge function que usar quebra com "permission denied"`);
}

// ---------------------------------------------------------------------------
// Toda tabela com RLS em produção tem uma DECISÃO de espelho?
//
// O espelho semanal (scripts/espelho-staging.sh) só copia tabela com RLS que
// tenha a policy `espelho_leitura_select`; a que não deve sair de produção fica
// nas listas EXCLUIR/PRESERVAR do script. Tabela nova sem nenhum dos dois faz o
// espelho ABORTAR — e foi assim de 28/09 a 27/10 sem ninguém ver (#481). As
// listas são lidas do PRÓPRIO script (fonte única). Só faz sentido contra
// produção: é de lá que o espelho lê.
let semDecisaoEspelho = null;
if (!flag) {
  const script = fs.readFileSync(path.join(process.cwd(), "scripts/espelho-staging.sh"), "utf8");
  const listaDoScript = (nome) => {
    const m = script.match(new RegExp(`^${nome}=\\(([\\s\\S]*?)\\)\\s*$`, "m"));
    if (!m) throw new Error(`não achei a lista ${nome} em scripts/espelho-staging.sh`);
    return m[1].split("\n").map((l) => l.replace(/#.*$/, "")).join(" ").split(/\s+/).filter(Boolean);
  };
  const decididas = [...listaDoScript("EXCLUIR"), ...listaDoScript("PRESERVAR")];
  semDecisaoEspelho = sql(`
    select c.relname as tabela
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r','p') and c.relrowsecurity
       and c.relname::text <> all(array[${decididas.map((t) => `'${t}'`).join(",")}]::text[])
       and not exists (select 1 from pg_policies p where p.schemaname = 'public'
                         and p.tablename = c.relname and p.policyname = 'espelho_leitura_select')`);
  for (const { tabela } of semDecisaoEspelho) {
    problemas.push(`ESPELHO SEM DECISÃO: ${tabela} tem RLS e nem a policy espelho_leitura_select nem lugar em EXCLUIR/PRESERVAR — o espelho do staging aborta`);
  }
}

console.log(`espelho x banco — alvo: ${alvo}`);
console.log(`  policies de escrita conferidas: ${policies.length - puladas}${puladas ? ` (${puladas} ILEGÍVEIS)` : ""}`);
console.log(`  RPCs com permissão: ${Object.keys(rpcBanco).length}`);
console.log(`  functions com permissão: ${Object.keys(fnFront).length}`);
console.log(`  funções que devem auditar: ${conferidasAudita} no banco + ${conferidasFnAudita} edge`);
console.log(`  tabelas com escrita fora do modelo de permissão: ${semTrava.length} (${Object.keys(ESCRITA_SEM_PERMISSAO_OK).length} previstas)`);
console.log(`  trilha das edge: só pelo túnel ${TUNEL_AUDITORIA}`);
console.log(`  functions presas a um escritório pelo escopado: ${conferidasEscopo}`);
console.log(`  funções alcançáveis por anon/PUBLIC: ${conferidasAbertura} (${HELPERS_DE_POLICY.length} previstas)`);
console.log(`  fechadas no caminho de gatilho/policy: ${temTunelCaminho ? fechadasNoCaminho.length : "NÃO CONFERIDO"}`);
console.log(`  tabelas sem acesso da conta das functions: ${temReguaServico ? semServico.length : "NÃO CONFERIDO"}`);
console.log(`  tabelas com RLS sem decisão de espelho: ${semDecisaoEspelho === null ? "(só contra produção)" : semDecisaoEspelho.length}`);
if (problemas.length === 0) {
  console.log("\nOK: o espelho do front bate com o servidor, e quem muda acesso audita.");
  process.exit(0);
}
console.log(`\n${problemas.length} divergência(s):`);
for (const p of problemas) console.log(`  - ${p}`);
process.exit(1);
