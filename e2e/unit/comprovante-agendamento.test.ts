// A leitura de um comprovante só vale se o documento for um agendamento
// (Naira, 30/11/2026: uma nota de balança foi dada como "comprovante lido").
// Rodar: bun test e2e/unit/comprovante-agendamento.test.ts
import { describe, expect, test } from "bun:test";
import {
  avaliarComprovante,
  normalizarLeitura,
} from "../../supabase/functions/_shared/comprovante-agendamento";

describe("normalizarLeitura: o que a IA devolve não é confiável como tipo", () => {
  test("não é agendamento: sai sem campo nenhum, mesmo que a IA tenha preenchido", () => {
    // É o caso real: a nota tinha data, hora e endereço impressos.
    const r = normalizarLeitura({
      eh_agendamento: false,
      data: "2026-11-29",
      hora: "14:12",
      local: "Transportadora Exemplo S.A.",
    });
    expect(r).toEqual({
      eh_agendamento: false,
      data: null, hora: null, local: null, endereco: null,
      protocolo: null, servico: null, requerente: null,
    });
  });
  test("só o booleano true vale: texto, número e campo ausente são 'não'", () => {
    for (const v of ["true", "false", 1, 0, null, undefined]) {
      expect(normalizarLeitura({ eh_agendamento: v, data: "2026-12-08" })!.eh_agendamento).toBe(false);
    }
    expect(normalizarLeitura({ eh_agendamento: true, data: "2026-12-08" })!.eh_agendamento).toBe(true);
  });
  test("campo que não é texto vira nulo; texto é aparado", () => {
    const r = normalizarLeitura({
      eh_agendamento: true,
      data: " 2026-12-08 ",
      local: { nome: "APS" },
      hora: 1053,
      endereco: "",
    })!;
    expect(r.data).toBe("2026-12-08");
    expect(r.local).toBeNull();
    expect(r.hora).toBeNull();
    expect(r.endereco).toBeNull();
  });
  test("resposta ilegível continua ilegível", () => {
    expect(normalizarLeitura(null)).toBeNull();
  });
});

describe("avaliarComprovante: na dúvida, recusa", () => {
  test("a IA disse que não é agendamento", () => {
    expect(avaliarComprovante({ eh_agendamento: false, data: "2026-11-29" }).ok).toBe(false);
  });
  test("a IA não disse nada (campo ausente): recusa", () => {
    expect(avaliarComprovante({ data: "2026-12-08", local: "APS" }).ok).toBe(false);
  });
  test("é agendamento, mas sem data, hora nem local: recusa", () => {
    expect(avaliarComprovante({ eh_agendamento: true, protocolo: "123", data: " " }).ok).toBe(false);
  });
  test("comprovante de verdade vale", () => {
    expect(
      avaliarComprovante({ eh_agendamento: true, data: "2026-12-08", hora: "10:53", local: "APS Cabreúva" }).ok,
    ).toBe(true);
  });
});
