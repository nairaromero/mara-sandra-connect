// Régua do texto do lembrete de compromisso ao CLIENTE (fase 2 do portal).
//   bun test e2e/unit/lembrete-cliente.test.ts
// Puro: sem banco, rede nem .env. Confere que o e-mail fala COM o cliente,
// traz data/local e as orientações certas por tipo, e o opt-in da desinscrição.
import { describe, expect, test } from "bun:test";
import { montarLembreteCliente, rotuloCompromisso } from "../../supabase/functions/_shared/lembrete-cliente";

const BASE = {
  nome: "Maria da Silva",
  quando: "17/12/2026 (quinta-feira) às 14:00", // já formatado pelo SQL
  local: "Agência do INSS — Centro, São Paulo/SP",
  marca_nome: "Canário Advocacia",
};

describe("lembrete do cliente — texto", () => {
  test("perícia INSS: assunto, data, local, orientações e assinatura", () => {
    const { assunto, html, texto } = montarLembreteCliente({ ...BASE, tipo: "pericia", natureza: "admin" });
    expect(assunto.toLowerCase()).toContain("perícia");
    expect(assunto).toContain("17/12");
    for (const parte of ["Maria", "14:00", "Agência do INSS", "laudos", "documento oficial com foto", "Canário Advocacia"]) {
      expect(texto).toContain(parte);
      expect(html).toContain(parte);
    }
    // fala COM o cliente — não é o texto do parceiro
    expect(texto.toLowerCase()).not.toContain("confirmar que o cliente");
    // caminho de desligar (opt-out) é oferecido
    expect(texto.toLowerCase()).toContain("desligá-los no portal");
  });

  test("audiência: orientações próprias (vestir-se, testemunhas)", () => {
    const { assunto, texto } = montarLembreteCliente({ ...BASE, tipo: "audiencia" });
    expect(assunto.toLowerCase()).toContain("audiência");
    expect(texto).toContain("Vista-se");
    expect(texto).toContain("testemunhas");
    // não traz a lista de perícia
    expect(texto).not.toContain("laudos");
  });

  test("rótulo distingue perícia INSS × judicial × audiência", () => {
    expect(rotuloCompromisso("pericia", "admin")).toContain("INSS");
    expect(rotuloCompromisso("pericia", "judicial")).toContain("judicial");
    expect(rotuloCompromisso("audiencia")).toBe("audiência");
  });

  test("escapa HTML do que vem do banco (nome/local)", () => {
    const { html } = montarLembreteCliente({ ...BASE, tipo: "pericia", nome: "<b>x</b>", local: "A & B <x>" });
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&amp;");
  });

  test("sem data: cai em 'a confirmar', não quebra", () => {
    const { texto } = montarLembreteCliente({ ...BASE, tipo: "pericia", quando: "a confirmar" });
    expect(texto).toContain("a confirmar");
  });
});
