import { useState } from "react";
import { toast } from "sonner";
import { redefinir2fa } from "@/lib/mfa/admin";

/**
 * Ação "Redefinir 2FA" compartilhada por /equipe e /parceiros — fonte única da
 * cola de UI (estado `resetando` + a chamada + o toast). A tela cuida só do seu
 * próprio confirm (AlertDialog ou inline) e, no `onFeito`, do refresh/limpeza
 * local. O lado de dados já é único em `src/lib/mfa/admin.ts`.
 */
export function useRedefinir2fa() {
  const [resetando, setResetando] = useState(false);

  async function redefinir(
    usuarioId: string,
    nome: string | null,
    onFeito: () => void | Promise<void>,
  ) {
    setResetando(true);
    try {
      const n = await redefinir2fa(usuarioId);
      toast.success(
        `Verificação em duas etapas de ${nome ?? "pessoa"} redefinida` +
          (n ? ` (${n} fator(es) removido(s))` : "") + ".",
      );
      await onFeito();
    } catch (err) {
      console.error(err);
      toast.error((err as { message?: string }).message || "Falha ao redefinir 2FA");
    } finally {
      setResetando(false);
    }
  }

  return { resetando, redefinir };
}
