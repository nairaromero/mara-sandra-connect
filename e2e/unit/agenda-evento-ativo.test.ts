// A perícia sai dos ativos do caso quando a equipe responde o comparecimento
// (Naira, 27/11/2026). Rodar: bun test e2e/unit/agenda-evento-ativo.test.ts
import { describe, expect, test } from "bun:test";
import {
  conferenciaJaExiste,
  eventoAtivo,
  periciaAindaNaoAconteceu,
} from "../../src/lib/agenda/helpers";

const AGORA = Date.parse("2026-11-27T15:00:00Z");
const futuro = "2026-12-10T15:32:00Z";
const passado = "2026-11-20T15:00:00Z";

describe("eventoAtivo", () => {
  test("futuro e aberto é ativo", () => {
    expect(eventoAtivo({ end_at: futuro, concluido_em: null }, AGORA)).toBe(true);
  });
  test("futuro mas dado por realizado não é", () => {
    expect(eventoAtivo({ end_at: futuro, concluido_em: "2026-11-27T14:00:00Z" }, AGORA)).toBe(false);
  });
  test("passado não é, concluído ou não", () => {
    expect(eventoAtivo({ end_at: passado, concluido_em: null }, AGORA)).toBe(false);
  });
});

// Não tem como comparecer (nem ter laudo) de uma perícia que ainda não
// aconteceu: o sistema deixa registrar, mas pergunta e exige justificativa.
describe("periciaAindaNaoAconteceu", () => {
  test("perícia marcada para depois de agora", () => {
    expect(periciaAindaNaoAconteceu({ pericia_em: futuro }, AGORA)).toBe(true);
  });
  test("perícia que já passou, ou tarefa que não diz a data: não pergunta", () => {
    expect(periciaAindaNaoAconteceu({ pericia_em: passado }, AGORA)).toBe(false);
    expect(periciaAindaNaoAconteceu({}, AGORA)).toBe(false);
    expect(periciaAindaNaoAconteceu({ pericia_em: "isto não é data" }, AGORA)).toBe(false);
  });
});

// Resultado registrado ANTES de confirmar o comparecimento (Naira, 30/11/2026):
// confirmar depois não pode recriar a conferência.
describe("conferenciaJaExiste", () => {
  const P = "2026-12-08T13:53:00.000Z";
  test("conferência já concluída da mesma perícia conta (pelo evento ou pela data)", () => {
    expect(
      conferenciaJaExiste({ evento_id: "e1", pericia_em: P }, [
        { status: "feito", metadata: { evento_id: "e1" } },
      ]),
    ).toBe(true);
    expect(
      conferenciaJaExiste({ pericia_em: P }, [
        { status: "feito", metadata: { pericia_em: "2026-12-08T13:53:00+00:00" } },
      ]),
    ).toBe(true);
  });
  test("conferência concluída de OUTRA perícia do processo não conta", () => {
    expect(
      conferenciaJaExiste({ evento_id: "e2", pericia_em: P }, [
        { status: "feito", metadata: { evento_id: "e1", pericia_em: "2026-06-01T12:00:00Z" } },
      ]),
    ).toBe(false);
  });
  test("tarefa antiga, sem dizer de qual perícia é: só conta aberta", () => {
    expect(conferenciaJaExiste({ pericia_em: P }, [{ status: "feito", metadata: {} }])).toBe(false);
    expect(conferenciaJaExiste({ pericia_em: P }, [{ status: "a_fazer", metadata: {} }])).toBe(true);
  });
  test("nenhuma conferência: não existe", () => {
    expect(conferenciaJaExiste({ pericia_em: P }, [])).toBe(false);
  });
});
