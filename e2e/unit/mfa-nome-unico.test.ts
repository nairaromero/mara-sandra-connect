// Régua: o nome do fator TOTP (cadastro do MFA) é ÚNICO por pessoa. Minuto
// truncado (toISOString().slice(0, 16)) deixava o nome igual para dois enroll no
// mesmo minuto; o Supabase recusa ("A factor with the friendly name ... already
// exists") e a tela do QG travava sem QR, com o botão desabilitado (ver as duas
// telas do incidente de 07/12/2026). Prova:
//   1. nomeDeFator nunca repete, nem chamado duas vezes no mesmo instante;
//   2. carrega o timestamp COMPLETO (não trunca no minuto);
//   3. a tela chama nomeDeFator() em vez de montar o nome à mão, e oferece um
//      "Tentar de novo" quando o enroll falha.
// (roda sem banco, rede ou .env — vai no .github/workflows/reguas.yml)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nomeDeFator } from "../../src/lib/mfa-nome";

const RAIZ = join(import.meta.dir, "../..");
const TELA = join(RAIZ, "src/components/verificacao-duas-etapas.tsx");

describe("mfa: nome de fator único", () => {
  test("duas chamadas no MESMO instante são diferentes", () => {
    const base = new Date("2026-12-07T16:55:12.345Z");
    expect(nomeDeFator(base)).not.toBe(nomeDeFator(base));
  });

  test("usa o timestamp completo, não o minuto truncado", () => {
    const n = nomeDeFator(new Date("2026-12-07T16:55:12.345Z"), "abcdef12-0000-0000-0000-000000000000");
    expect(n).toBe("Autenticador 2026-12-07T16:55:12.345Z abcdef12");
  });

  test("mil nomes seguidos, nenhum repetido", () => {
    const vistos = new Set<string>();
    for (let i = 0; i < 1000; i++) vistos.add(nomeDeFator());
    expect(vistos.size).toBe(1000);
  });

  test("a tela chama nomeDeFator() e não trunca o ISO à mão (o bug antigo)", () => {
    const src = readFileSync(TELA, "utf8");
    expect(src).toContain("nomeDeFator(");
    expect(src).not.toContain(".slice(0, 16)");
  });

  test("a tela oferece um recomeço quando o enroll falha", () => {
    expect(readFileSync(TELA, "utf8")).toContain("Tentar de novo");
  });
});
