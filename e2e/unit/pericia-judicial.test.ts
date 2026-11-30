// Perícia judicial não tem "deferido": tem laudo (caso da Mara, 25/11/2026).
// Rodar:  bun test e2e/unit/pericia-judicial.test.ts
//
// Sem banco: a regra em TS. Que o SQL (`private.eh_pericia_judicial`) decide
// igual se prova contra o banco, em e2e/tests/pericia-judicial-laudo.spec.ts e
// pericia-judicial-escalonamento.spec.ts.
import { describe, expect, test } from "bun:test";
import {
  andamentoDoLaudo,
  ehPericiaJudicial,
  periciaEhJudicial,
} from "../../src/lib/tarefas/pericia";

describe("ehPericiaJudicial", () => {
  const JUD = "8c51ec67-9242-4002-b513-efa1a80b7431";
  test("template judicial é judicial, com ou sem processo", () => {
    expect(ehPericiaJudicial({ metadata: { template_aplicado: "pericia_judicial" } })).toBe(true);
    expect(
      ehPericiaJudicial({
        processo_judicial_id: JUD,
        metadata: { template_aplicado: "pericia_judicial" },
      }),
    ).toBe(true);
  });
  test("marca explícita vale", () => {
    expect(ehPericiaJudicial({ metadata: { pericia_judicial: true } })).toBe(true);
  });
  test("vale o processo: template do INSS num processo judicial é judicial", () => {
    expect(
      ehPericiaJudicial({
        processo_judicial_id: JUD,
        metadata: { template_aplicado: "pericia_parceiro" },
      }),
    ).toBe(true);
    expect(ehPericiaJudicial({ metadata: { template_aplicado: "pericia_parceiro" } })).toBe(false);
  });
  test("sem template, vale o vínculo", () => {
    expect(ehPericiaJudicial({ processo_judicial_id: JUD, metadata: {} })).toBe(true);
    expect(ehPericiaJudicial({ processo_judicial_id: null, metadata: {} })).toBe(false);
    expect(ehPericiaJudicial({})).toBe(false);
  });
});

describe("andamento do laudo", () => {
  test("nunca fala em deferimento ou concessão", () => {
    for (const laudo of ["favoravel", "parcial", "desfavoravel"] as const) {
      const a = andamentoDoLaudo(laudo, "25/11/2026");
      expect(a.titulo + a.descricao).not.toMatch(/deferid|concedid/i);
      expect(a.descricao).toContain("segue até a sentença");
    }
  });
});

describe("os formulários de tarefa e de agenda", () => {
  test("a regra dos formulários é a da tarefa", () => {
    expect(periciaEhJudicial({ emProcessoJudicial: true, template: "pericia_parceiro" })).toBe(true);
    expect(periciaEhJudicial({ emProcessoJudicial: false, template: "pericia_judicial" })).toBe(true);
    expect(periciaEhJudicial({ emProcessoJudicial: false, template: "pericia_parceiro" })).toBe(false);
    expect(periciaEhJudicial({ emProcessoJudicial: false })).toBe(false);
  });
});
