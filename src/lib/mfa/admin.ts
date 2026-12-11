// Ações de 2FA que o ADMIN do escritório faz sobre OUTRA pessoa (#261): ler quem
// tem / está sem o fator e redefinir (apagar os fatores de quem perdeu o
// aparelho). O status vem da RPC status_2fa_do_escritorio (só admin); a
// redefinição vai pela edge redefinir-2fa (admin, auditada). Fonte única para
// /equipe e /parceiros.

import { supabase } from "@/lib/supabase";

/** Mapa usuario_id → tem 2FA verificado. Só admin: a RPC recusa os demais. */
export async function status2faDoEscritorio(): Promise<Map<string, boolean>> {
  const { data, error } = await supabase.rpc("status_2fa_do_escritorio");
  if (error) throw new Error(error.message);
  const m = new Map<string, boolean>();
  for (const r of (data ?? []) as Array<{ usuario_id: string; tem_2fa: boolean }>) {
    m.set(r.usuario_id, r.tem_2fa);
  }
  return m;
}

/** Apaga os fatores de 2FA da pessoa (edge redefinir-2fa). Devolve quantos saíram. */
export async function redefinir2fa(usuarioId: string): Promise<number> {
  const { data, error } = await supabase.functions.invoke("redefinir-2fa", {
    body: { usuario_id: usuarioId },
  });
  if (error) throw error;
  const r = (data ?? {}) as { error?: string; removidos?: number };
  if (r.error) throw new Error(r.error);
  return r.removidos ?? 0;
}
