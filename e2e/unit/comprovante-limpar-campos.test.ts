// #563: ao remover o comprovante de agendamento, os campos que ele preencheu
// (data, local, protocolo, endereço) são LIMPOS — senão o comprovante errado
// deixava dados que o comprovante certo (anexado depois) não corrigia.
//
// A lógica de limpar é ÚNICA (`limparCamposComprovante`, módulo puro) e os dois
// sheets (agenda e tarefa) a usam. (fora de src/ porque o tsc do app não
// conhece bun:test)
import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

import {
  limparCamposComprovante,
  type SettersComprovante,
} from "../../src/lib/agenda/comprovante-campos";

const RAIZ = path.resolve(import.meta.dir, "../..");

describe("comprovante: limpar campos ao remover (#563, fonte única)", () => {
  test("limparCamposComprovante zera data, local, protocolo e endereço", () => {
    const chamadas: Record<string, unknown> = {};
    const s: SettersComprovante = {
      setQuando: (v) => (chamadas.quando = v),
      setLocal: (v) => (chamadas.local = v),
      setProtocolo: (v) => (chamadas.protocolo = v),
      setEndereco: (v) => (chamadas.endereco = v),
      setAvisoEditado: (v) => (chamadas.avisoEditado = v),
    };
    limparCamposComprovante(s);
    expect(chamadas.quando).toBe("");
    expect(chamadas.local).toBe("");
    expect(chamadas.protocolo).toBe("");
    expect(chamadas.endereco).toBe("");
    // o aviso é regenerado do zero quando o próximo comprovante for lido
    expect(chamadas.avisoEditado).toBe(false);
  });

  test("os dois sheets limpam pelo helper único (não deixam os campos como estão)", () => {
    for (const rel of [
      "src/components/agenda/agenda-sheet.tsx",
      "src/components/tarefas/tarefa-sheet.tsx",
    ]) {
      const src = fs.readFileSync(path.join(RAIZ, rel), "utf8");
      expect(
        src.includes("limparCamposComprovante("),
        `${rel}: removerComprovante deveria limpar pelo helper único`,
      ).toBe(true);
      expect(
        src.includes("continuam como estão"),
        `${rel}: não deveria mais dizer que os campos continuam como estão`,
      ).toBe(false);
    }
  });
});
