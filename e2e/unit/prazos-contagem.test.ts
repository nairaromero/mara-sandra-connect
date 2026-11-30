// Contagem de prazo — a regra do escritório (Naira, 27 e 30/11/2026).
// Rodar: bun test e2e/unit/prazos-contagem.test.ts
//
// Aqui se prova a conta pura (`_shared/prazos.ts`), que a tela, as functions e
// as specs usam. Que o BANCO faz a mesma conta se prova contra o banco:
// e2e/tests/relogio-prazos.spec.ts, janelas-prazo.spec.ts e
// prazo-fora-do-fim-de-semana.spec.ts.
import { describe, expect, test } from "bun:test";
import {
  baseDaContagem,
  diaDoPrazo,
  fatalEmDiasCorridos,
  prazoLegalNoSistema,
  recuaFimDeSemana,
  somarDias,
  vesperaDoFatal,
} from "../../supabase/functions/_shared/prazos";
import { relogioEtapasPrevistas } from "../../src/lib/tarefas/relogio";

describe("a contagem começa no próximo dia útil", () => {
  const dia1 = (evento: string) => somarDias(baseDaContagem(evento), 1);
  test("de segunda a quinta, conta do dia seguinte", () => {
    expect(dia1("2026-11-16")).toBe("2026-11-17");
    expect(dia1("2026-11-19")).toBe("2026-11-20");
  });
  test("sexta, sábado e domingo: conta da segunda", () => {
    expect(dia1("2026-11-13")).toBe("2026-11-16");
    expect(dia1("2026-11-14")).toBe("2026-11-16");
    expect(dia1("2026-11-15")).toBe("2026-11-16");
  });
});

describe("prazo LEGAL: o sistema trabalha com o fatal menos 1", () => {
  test("o exemplo combinado: andamento na sexta 13/11, 10 dias", () => {
    expect(fatalEmDiasCorridos("2026-11-13", 10)).toBe("2026-11-25"); // quarta
    expect(prazoLegalNoSistema("2026-11-13", 10)).toBe("2026-11-24"); // terça
  });
  test("fatal menos 1 que cai no fim de semana volta para a sexta", () => {
    // quinta 12/11, 10 dias: fatal domingo 22/11 -> sábado 21 -> sexta 20
    expect(fatalEmDiasCorridos("2026-11-12", 10)).toBe("2026-11-22");
    expect(prazoLegalNoSistema("2026-11-12", 10)).toBe("2026-11-20");
  });
  test("exigência do INSS: 30 dias a partir de uma sexta", () => {
    // sexta 27/11: dia 1 = segunda 30/11; fatal = terça 29/12; sistema = segunda 28/12
    expect(fatalEmDiasCorridos("2026-11-27", 30)).toBe("2026-12-29");
    expect(prazoLegalNoSistema("2026-11-27", 30)).toBe("2026-12-28");
    expect(vesperaDoFatal("2026-12-29")).toBe("2026-12-28");
    // o parceiro vê o fatal menos 3: sábado 26/12 -> sexta 25/12
    expect(recuaFimDeSemana(somarDias("2026-12-29", -3))).toBe("2026-12-25");
  });
});

describe("prazo INTERNO do template: conta do próximo dia útil, sem tirar um dia", () => {
  // A tabela que a Naira confirmou.
  test.each([
    ["quinta", "2026-11-26", 1, "2026-11-27"],
    ["quinta", "2026-11-26", 2, "2026-11-27"], // sábado volta para sexta
    ["sexta", "2026-11-27", 1, "2026-11-30"],
    ["sexta", "2026-11-27", 2, "2026-12-01"],
    ["sábado", "2026-11-28", 1, "2026-11-30"],
    ["domingo", "2026-11-29", 2, "2026-12-01"],
    ["segunda", "2026-11-30", 1, "2026-12-01"],
    ["segunda", "2026-11-30", 2, "2026-12-02"],
  ])("criado na %s (%s), %d dia(s) -> %s", (_dia, hoje, dias, esperado) => {
    expect(diaDoPrazo(hoje as string, dias as number)).toBe(esperado as string);
  });
  test("zero dias é hoje", () => {
    expect(diaDoPrazo("2026-11-27", 0)).toBe("2026-11-27");
  });
});

describe("o relógio do indeferimento usa a mesma conta", () => {
  test("indeferimento na sexta: as etapas contam da segunda", () => {
    const e = relogioEtapasPrevistas("2026-11-13");
    expect(e.analise).toBe("2026-11-25");
    expect(e.protocolo).toBe("2026-12-15");
  });
  test("indeferimento na segunda: nada muda", () => {
    expect(relogioEtapasPrevistas("2026-11-16").analise).toBe("2026-11-26");
  });
});
