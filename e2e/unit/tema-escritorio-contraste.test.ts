// Régua: cada preset de tema do escritório tem contraste WCAG AA em TODOS os
// pares texto/fundo da interface temada (não só os toques de marca), nas duas
// variantes. E a cor de destaque livre sempre ganha um texto legível.
// Pura — sem banco, rede ou .env.

import { describe, it, expect } from "bun:test";
import { TEMAS, tokensDoTema, contraste, corDoTextoSobre } from "../../src/lib/tema/temas";

const PARES: Array<[string, string]> = [
  ["--primary-foreground", "--primary"],
  ["--gold-foreground", "--gold"],
  ["--warning-foreground", "--warning"],
  ["--foreground", "--background"],
  ["--muted-foreground", "--background"],
  ["--muted-foreground", "--muted"],
  ["--secondary-foreground", "--secondary"],
  ["--accent-foreground", "--accent"],
  ["--sidebar-primary-foreground", "--sidebar-primary"],
  ["--sidebar-accent-foreground", "--sidebar-accent"],
];

describe("tema do escritório — contraste AA (toda a interface)", () => {
  for (const t of TEMAS) {
    for (const modo of ["light", "dark"] as const) {
      const tk = tokensDoTema(t.id, modo);
      if (!tk) continue; // "padrao" herda a paleta do produto
      for (const [fg, bg] of PARES) {
        it(`${t.id} (${modo}): ${fg} vs ${bg} >= 4.5`, () => {
          expect(contraste(tk[fg], tk[bg])).toBeGreaterThanOrEqual(4.5);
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
