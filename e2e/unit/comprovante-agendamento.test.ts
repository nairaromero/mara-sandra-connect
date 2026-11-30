// A leitura de um comprovante só vale se o documento for um agendamento
// (Naira, 30/11/2026: uma nota de balança foi dada como "comprovante lido").
// Rodar: bun test e2e/unit/comprovante-agendamento.test.ts
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { avaliarComprovante } from "../../supabase/functions/_shared/comprovante-agendamento";

const ler = (p: string) => readFileSync(join(import.meta.dir, "../..", p), "utf8");

describe("avaliarComprovante", () => {
  test("a IA disse que não é agendamento: recusa, mesmo com data e endereço lidos", () => {
    // É o caso real: a nota tinha data, hora e endereço impressos.
    const r = avaliarComprovante({
      eh_agendamento: false,
      data: "2026-11-29",
      hora: "14:12",
      local: "Transportadora Exemplo S.A.",
      endereco: "Avenida Industrial, 1000, Cidade Exemplo",
    });
    expect(r.ok).toBe(false);
  });
  test("nada que agende alguma coisa: recusa, mesmo sem a IA dizer nada", () => {
    expect(avaliarComprovante({}).ok).toBe(false);
    expect(avaliarComprovante({ protocolo: "123", requerente: "Fulano", data: " " }).ok).toBe(false);
  });
  test("comprovante de verdade vale", () => {
    expect(
      avaliarComprovante({ eh_agendamento: true, data: "2026-12-08", hora: "10:53", local: "APS Cabreúva" }).ok,
    ).toBe(true);
  });
  test("resposta de function antiga (sem o campo) com data vale", () => {
    expect(avaliarComprovante({ data: "2026-12-08" }).ok).toBe(true);
  });
});

describe("fonte única", () => {
  test("a function pede o campo à IA e manda zerar o resto quando não é agendamento", () => {
    const fn = ler("supabase/functions/extrair-agendamento-pericia/index.ts");
    expect(fn).toContain('"eh_agendamento": true | false');
    expect(fn).toContain("TODOS os outros campos ficam null");
  });
  test("o julgamento é um só: a lib da tela usa o módulo dividido, e os formulários não refazem", () => {
    const lib = ler("src/lib/agenda/comprovante.ts");
    expect(lib).toContain('from "@shared/comprovante-agendamento"');
    expect(lib.match(/return conferir\(/g)).toHaveLength(2);
    for (const p of [
      "src/components/tarefas/tarefa-sheet.tsx",
      "src/components/agenda/agenda-sheet.tsx",
    ]) {
      const tela = ler(p);
      expect(tela).not.toContain("eh_agendamento");
      expect(tela.match(/e instanceof NaoEAgendamento/g)).toHaveLength(2);
    }
  });
});
