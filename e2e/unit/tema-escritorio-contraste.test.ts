// Régua: cada preset de tema do escritório tem contraste WCAG AA nos toques de
// marca (primary, gold, sidebar-primary), nas duas variantes. E a cor de
// destaque livre sempre ganha um texto legível. Pura — sem banco, rede ou .env.

import { describe, it, expect } from "bun:test";
import { TEMAS, contraste, corDoTextoSobre } from "../../src/lib/tema/temas";

const PARES: Array<[string, string]> = [
  ["--primary", "--primary-foreground"],
  ["--gold", "--gold-foreground"],
  ["--sidebar-primary", "--sidebar-primary-foreground"],
];

describe("tema do escritório — contraste AA dos presets", () => {
  for (const t of TEMAS) {
    if (!t.light) continue; // "padrao" herda a paleta do produto
    for (const modo of ["light", "dark"] as const) {
      const tk = t[modo]!;
      for (const [bg, fg] of PARES) {
        it(`${t.id} (${modo}): ${bg} vs ${fg} >= 4.5`, () => {
          expect(contraste(tk[bg], tk[fg])).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }

  it("corDoTextoSobre dá texto legível (>= 4.5) em cores comuns de logo", () => {
    for (const c of ["#b8862e", "#123b40", "#c9a24c", "#5b1f2a", "#1b2a4a", "#888888", "#e24b4a"]) {
      expect(contraste(c, corDoTextoSobre(c))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
