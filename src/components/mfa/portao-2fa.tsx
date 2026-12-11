// Portão de 2FA do PRODUTO (#261). Espelho do guard do QG (src/routes/qg.tsx):
// renderizado NO LUGAR do conteúdo (sem navegar, para não criar loop) quando a
// sessão precisa do segundo fator — `useAuth().precisa2fa`. Sem fator, força o
// cadastro guiado; com fator e sessão ainda AAL1, pede o código.
//
// A trava de verdade é no banco (private.escritorio_ativo + exigirUsuario); isto
// é a porta na tela, com a ajuda para a pessoa se virar sozinha.

import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { fatorVerificado } from "@/lib/mfa";
import { VerificacaoDuasEtapas } from "@/components/verificacao-duas-etapas";
import { MarcaEscritorio } from "@/components/marca-escritorio";

export function Portao2fa() {
  const { escritorio, recarregar2fa, recarregarVinculos, signOut } = useAuth();
  const navigate = useNavigate();
  // undefined = ainda conferindo; null = sem fator (cadastrar); id = confirmar
  const [fatorId, setFatorId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    fatorVerificado()
      .then((f) => vivo && setFatorId(f?.id ?? null))
      .catch(() => vivo && setFatorId(null));
    return () => {
      vivo = false;
    };
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md space-y-4">
        {escritorio ? (
          <MarcaEscritorio variante="logo" className="mx-auto h-8 w-auto object-contain" />
        ) : null}
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[var(--gold)]" />
          <h1 className="text-xl font-semibold">Ative a verificação em duas etapas</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Os casos guardam dados sensíveis dos clientes (inclusive de saúde), então agora o acesso
          pede a senha <strong>mais</strong> um código do celular. É rápido de configurar e vale a
          partir de agora.
        </p>
        {fatorId === undefined ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Conferindo seu autenticador…
          </div>
        ) : (
          <VerificacaoDuasEtapas
            modo={fatorId ? "confirmar" : "cadastrar"}
            guia={!fatorId}
            fatorId={fatorId}
            rotuloConfirmar={fatorId ? "Confirmar e entrar" : "Ativar e entrar"}
            onPronto={async () => {
              // A sessão virou AAL2: relê o 2FA (o portão some) e recarrega
              // vínculos/permissões, que vinham vazios enquanto AAL1.
              await recarregar2fa();
              await recarregarVinculos();
            }}
            onCancelar={async () => {
              await signOut();
              navigate({ to: "/login" });
            }}
          />
        )}
      </div>
    </div>
  );
}
