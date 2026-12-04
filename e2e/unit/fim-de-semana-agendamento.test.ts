// Agendar uma perícia (ou audiência) num sábado/domingo deve DISPARAR o aviso
// do agendamento ("Tem certeza que quer agendar?") junto com os de data passada
// e duplicado. A decisão de "é fim de semana" é única (`ehFimDeSemanaBR` em
// src/lib/fuso.ts) e vale no CALENDÁRIO DE BRASÍLIA, não no do navegador.
// (fora de src/ porque o tsc do app não conhece bun:test)
import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

import { ehFimDeSemanaBR } from "../../src/lib/fuso";

const RAIZ = path.resolve(import.meta.dir, "../..");

describe("agendamento: aviso de fim de semana (fonte única no fuso de Brasília)", () => {
  test("sábado e domingo são fim de semana; dias úteis não", () => {
    // 2026-12-05 = sábado, 06 = domingo, 07 = segunda, 04 = sexta.
    expect(ehFimDeSemanaBR("2026-12-05T10:00:00-03:00")).toBe(true); // sáb
    expect(ehFimDeSemanaBR("2026-12-06T10:00:00-03:00")).toBe(true); // dom
    expect(ehFimDeSemanaBR("2026-12-07T10:00:00-03:00")).toBe(false); // seg
    expect(ehFimDeSemanaBR("2026-12-04T10:00:00-03:00")).toBe(false); // sex
  });

  test("usa o calendário de Brasília, não o UTC", () => {
    // sexta 23h BRT = sábado 02h UTC → ainda é SEXTA (dia útil) em Brasília.
    expect(ehFimDeSemanaBR("2026-12-04T23:00:00-03:00")).toBe(false);
    // domingo 23h BRT = segunda 02h UTC → ainda é DOMINGO em Brasília.
    expect(ehFimDeSemanaBR("2026-12-06T23:00:00-03:00")).toBe(true);
    // aceita Date também, não só string ISO.
    expect(ehFimDeSemanaBR(new Date("2026-12-05T15:00:00Z"))).toBe(true); // sáb
  });

  test("os dois sheets avisam sobre fim de semana ao agendar", () => {
    for (const rel of [
      "src/components/agenda/agenda-sheet.tsx",
      "src/components/tarefas/tarefa-sheet.tsx",
    ]) {
      const src = fs.readFileSync(path.join(RAIZ, rel), "utf8");
      expect(src.includes("ehFimDeSemanaBR("), `${rel} deveria checar fim de semana`).toBe(true);
      expect(src.includes("FIM DE SEMANA"), `${rel} deveria ter a mensagem de fim de semana`).toBe(
        true,
      );
    }
  });
});
