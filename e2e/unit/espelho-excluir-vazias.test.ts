// Régua (#546): o espelho semanal copia produção -> staging anonimizado. A única
// garantia de que uma tabela sensível NÃO vaze é ela estar NOMEADA no denylist
// EXCLUIR (opt-out). A trava (b) do espelho exige policy/classificação só para
// tabela COM RLS; uma tabela sensível nova sem RLS — ou que ganhe a policy
// espelho_leitura_select — e que ninguém lembre de pôr em EXCLUIR vazaria calada.
// A defesa em profundidade é a asserção POSITIVA (trava (h)): depois do restore,
// TODA tabela de EXCLUIR tem de estar vazia no staging; se vier com linha, o
// espelho aborta e o card abre sozinho (passo "Avisa que o espelho falhou").
//
// Esta régua lê scripts/espelho-staging.sh como TEXTO (sem banco, rede ou
// .env — roda no .github/workflows/reguas.yml) e prova:
//   1. a asserção pós-restore existe e aborta (exit 1), contra o STAGING;
//   2. ela é guiada pelo PRÓPRIO array EXCLUIR — então nenhuma tabela de EXCLUIR
//      fica fora da checagem sem também sair de EXCLUIR (e, com isso, da exclusão
//      do dump), que é uma mudança barulhenta e visível;
//   3. ela roda logo após o restore e ANTES de qualquer repopulação legítima
//      (seed de contas/RBAC e a volta da chave de IA) — conferir depois delas
//      daria falso-ok.
//
// (fora de src/ porque o tsc do app não conhece bun:test)
import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(import.meta.dir, "../..");
const sh = fs.readFileSync(path.join(RAIZ, "scripts/espelho-staging.sh"), "utf8");
const linhas = sh.split("\n");

// Extrai os membros de um array bash `NOME=( ... )`, tirando os comentários.
function lerArrayBash(texto: string, nome: string): string[] {
  const abre = `${nome}=(`;
  const inicio = texto.indexOf(abre);
  if (inicio < 0) throw new Error(`array ${nome} não encontrado no espelho`);
  const semComentarios = texto
    .slice(inicio + abre.length)
    .split("\n")
    .map((l) => l.replace(/#.*$/, "")) // comentário vai até o fim da linha
    .join("\n");
  const fim = semComentarios.indexOf(")"); // 1º ")" já sem os comentários
  if (fim < 0) throw new Error(`array ${nome} sem fechamento`);
  return semComentarios
    .slice(0, fim)
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const EXCLUIR = lerArrayBash(sh, "EXCLUIR");

function indiceDe(re: RegExp): number {
  const i = linhas.findIndex((l) => re.test(l));
  expect(i, `linha não encontrada: ${re}`).toBeGreaterThanOrEqual(0);
  return i;
}

// O bloco da asserção 3c: do echo "3c/6" até o `fi` que fecha o `if ! psql …`.
const bloco3c = (sh.match(/==> 3c\/6[\s\S]*?\nfi\n/) ?? [null])[0] as string | null;

describe("espelho: asserção pós-restore de que EXCLUIR fica vazio (#546, #516)", () => {
  test("o array EXCLUIR foi lido e traz as tabelas sensíveis conhecidas", () => {
    expect(EXCLUIR.length).toBeGreaterThanOrEqual(15);
    for (const t of [
      "escritorio_integracoes",
      "usuario_gmail_oauth",
      "aceites_termos",
      "assinaturas",
      "mensagens",
    ]) {
      expect(EXCLUIR, `EXCLUIR deveria conter ${t}`).toContain(t);
    }
  });

  test("existe a asserção pós-restore e ela aborta com exit 1, contra o staging", () => {
    expect(bloco3c, "faltou o bloco da asserção 3c (==> 3c/6 … fi)").not.toBeNull();
    // Conta contra o STAGING, nunca contra produção.
    expect(bloco3c!).toContain("$STG_URL");
    expect(bloco3c!).not.toContain("$PROD_URL");
    // Aborta de fato: erro no SQL (raise) + exit 1 no bash, com mensagem clara.
    expect(bloco3c!).toMatch(/raise exception/);
    expect(bloco3c!).toContain("exit 1");
    expect(bloco3c!).toMatch(/ABORTANDO:.*EXCLUIR/);
  });

  test("a checagem é guiada pelo PRÓPRIO array EXCLUIR (cobre toda a lista)", () => {
    // Se a checagem percorre ${EXCLUIR[@]}, nenhuma tabela sai dela sem sair de
    // EXCLUIR — e sair de EXCLUIR a tira da exclusão do dump (mudança visível).
    expect(bloco3c!).toMatch(/\$\{EXCLUIR\[@\]\}/);
    // E realmente conta linhas de cada tabela (não é um stub que sempre passa).
    expect(bloco3c!).toMatch(/count\(\*\)/);
  });

  // #516: o bug era a temp table `on commit drop` criada DENTRO do DO e lida por
  // um SELECT SEGUINTE — descartada antes do SELECT, e o stdout virava o tag
  // "DO", abortando SEMPRE. Agora a asserção roda num único DO e decide pelo
  // código de saída; esta trava impede a volta do padrão quebrado.
  test("não usa a temp table `on commit drop` que quebrou o 3c (#516)", () => {
    // Só o CÓDIGO (sem as linhas de comentário `#`, que podem citar o bug antigo).
    const codigo = bloco3c!
      .split("\n")
      .filter((l) => !/^\s*#/.test(l))
      .join("\n")
      .toLowerCase();
    expect(codigo).not.toContain("on commit drop");
  });

  // #516: ao abortar, o restore CRU (3/4) ainda não passou pela anonimização
  // (4/4). O abort TEM de limpar o staging, senão deixa PII de produção sem
  // máscara (foi o incidente de 30/11 a 03/12).
  test("ao abortar, LIMPA o staging para não deixar dado de produção sem máscara", () => {
    expect(bloco3c!).toMatch(/truncate table public\.%I cascade/);
    expect(bloco3c!).toContain("$NAO_LIMPAR_NO_STG");
  });

  test("roda depois do restore e antes de qualquer repopulação legítima de EXCLUIR", () => {
    const iRestore = indiceDe(/==> 3\/4 restore no staging/);
    const iCheck = indiceDe(/==> 3c\/6 conferindo/);
    // Repopuladores legítimos de tabelas de EXCLUIR (casam a CHAMADA, não um
    // comentário que cite o arquivo):
    const iContas = indiceDe(/node .*seed-staging-contas\.mjs/); // usuarios, aceites_termos
    const iReconstruir = indiceDe(/psql .*espelho-reconstruir-acesso\.sql/); // membros + volta da chave de IA
    const iSeedRbac = indiceDe(/node .*seed-local-rbac\.mjs/); // Canário/QG
    expect(iCheck).toBeGreaterThan(iRestore);
    expect(iCheck).toBeLessThan(iContas);
    expect(iCheck).toBeLessThan(iReconstruir);
    expect(iCheck).toBeLessThan(iSeedRbac);
  });
});
