// Fonte única da mensagem de erro de uma edge function na tela.
//
// O `supabase.functions.invoke` NÃO parseia o corpo quando o status é non-2xx:
// ele devolve um FunctionsHttpError cuja `.message` é só o genérico
// "Edge Function returned a non-2xx status code". A mensagem de verdade (o campo
// `error` do JSON que a function respondeu) fica em `error.context`, que é a
// Response crua. Este é o único lugar que abre esse envelope — assim a tela
// sempre mostra a frase da function ("este e-mail já é de outra conta", etc.),
// não o genérico.
export async function mensagemDaFuncao(
  resp: { data?: unknown; error?: unknown } | null,
  padrao: string,
): Promise<string> {
  // 2xx com corpo de erro ({ error } mesmo em 200): já veio parseado.
  const data = resp?.data as { error?: string } | null;
  if (typeof data?.error === "string" && data.error) return data.error;

  const err = resp?.error as { message?: string; context?: unknown } | null;
  const ctx = err?.context;
  if (ctx && typeof (ctx as Response).json === "function") {
    try {
      const body = (await (ctx as Response).json()) as { error?: string } | null;
      if (typeof body?.error === "string" && body.error) return body.error;
    } catch {
      // corpo não-JSON (timeout de gateway, HTML de erro): cai no fallback.
    }
  }
  return err?.message || padrao;
}
