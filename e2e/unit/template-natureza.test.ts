// Template só cabe no processo da natureza dele (Naira, 27/11/2026).
// Rodar: bun test e2e/unit/template-natureza.test.ts
import { describe, expect, test } from "bun:test";
import { templateCabeNoProcesso } from "../../src/lib/tarefas/types";
import { naturezaDoToken, SEM_PROCESSO } from "../../src/lib/processos/token";

describe("templateCabeNoProcesso", () => {
  test("judicial não entra em requerimento, nem INSS em ação", () => {
    expect(templateCabeNoProcesso({ natureza: "judicial" }, "admin")).toBe(false);
    expect(templateCabeNoProcesso({ natureza: "admin" }, "judicial")).toBe(false);
  });
  test("mesma natureza cabe", () => {
    expect(templateCabeNoProcesso({ natureza: "judicial" }, "judicial")).toBe(true);
    expect(templateCabeNoProcesso({ natureza: "admin" }, "admin")).toBe(true);
  });
  test("template livre cabe em qualquer processo; sem processo, tudo cabe", () => {
    expect(templateCabeNoProcesso({ natureza: null }, "admin")).toBe(true);
    expect(templateCabeNoProcesso({}, "judicial")).toBe(true);
    expect(templateCabeNoProcesso({ natureza: "judicial" }, null)).toBe(true);
  });
});

describe("naturezaDoToken", () => {
  test("lê a frente escolhida", () => {
    expect(naturezaDoToken("admin:1")).toBe("admin");
    expect(naturezaDoToken("judicial:1")).toBe("judicial");
    expect(naturezaDoToken("")).toBeNull();
    expect(naturezaDoToken(SEM_PROCESSO)).toBeNull();
  });
});
