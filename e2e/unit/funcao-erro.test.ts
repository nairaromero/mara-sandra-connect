// A tela mostra a frase REAL da edge function, não o genérico
// "Edge Function returned a non-2xx status code": o supabase.functions.invoke
// não parseia o corpo quando o status é non-2xx, então `mensagemDaFuncao` abre o
// `error.context` (a Response crua) e lê o campo `error`.
// (fora de src/ porque o tsc do app não conhece bun:test)
// Rodar: bun test e2e/unit/funcao-erro.test.ts
import { describe, expect, test } from "bun:test";
import { mensagemDaFuncao } from "../../src/lib/funcao-erro";

describe("mensagemDaFuncao", () => {
  test("usa data.error quando a function respondeu 2xx com { error }", async () => {
    expect(await mensagemDaFuncao({ data: { error: "regra X" }, error: null }, "padrão")).toBe("regra X");
  });

  test("abre o corpo da Response em non-2xx (o genérico vira a frase real)", async () => {
    const resp = {
      data: null,
      error: {
        message: "Edge Function returned a non-2xx status code",
        context: new Response(
          JSON.stringify({ error: "este e-mail já é de outra conta no sistema" }),
          { status: 409 },
        ),
      },
    };
    expect(await mensagemDaFuncao(resp, "padrão")).toBe("este e-mail já é de outra conta no sistema");
  });

  test("corpo não-JSON cai no fallback para a message da function", async () => {
    const resp = {
      data: null,
      error: { message: "boom", context: new Response("<html>502</html>", { status: 502 }) },
    };
    expect(await mensagemDaFuncao(resp, "padrão")).toBe("boom");
  });

  test("sem data e sem error → o texto padrão", async () => {
    expect(await mensagemDaFuncao({ data: null, error: null }, "padrão")).toBe("padrão");
  });
});
