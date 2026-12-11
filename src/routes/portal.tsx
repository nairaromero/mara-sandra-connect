// Portal do cliente final: layout próprio (não a sidebar interna), enxuto e
// mobile-first. Guarda: sessão → senha (se for o caso) → só quem é `cliente`
// entra (interno/parceiro vão para o sistema). O módulo do escritório
// (portal_cliente) decide se há portal; desligado, mostra "indisponível".
// Espelha a guarda de _authenticated.tsx, mas a barreira real é a RLS no banco.
import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Loader2, LogOut } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useIntegracoesEscritorio } from "@/hooks/use-integracoes";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/portal")({
  component: PortalLayout,
});

function PortalLayout() {
  const { session, usuario, loading, precisaSenha, signOut, escritorio } = useAuth();
  const { tem } = useIntegracoesEscritorio();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && !session) navigate({ to: "/login" });
  }, [loading, session, navigate]);

  useEffect(() => {
    if (loading || !session || precisaSenha !== true) return;
    navigate({ to: "/definir-senha" });
  }, [loading, session, precisaSenha, navigate]);

  // Só cliente vê o portal; interno/parceiro caem no sistema.
  useEffect(() => {
    if (loading || !usuario || precisaSenha !== false) return;
    if (usuario.tipo !== "cliente") navigate({ to: "/casos" });
  }, [loading, usuario, precisaSenha, navigate]);

  if (loading || !session || precisaSenha !== false || !usuario || usuario.tipo !== "cliente") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const marca = escritorio?.marca;
  const nomeEscritorio = marca?.nome_exibicao || escritorio?.escritorio_nome || "Seu escritório";
  const portalAtivo = tem("portal_cliente"); // true | false | null (carregando)

  return (
    <div className="flex min-h-screen w-full flex-col bg-muted/20">
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-border bg-background px-4">
        <div className="flex min-w-0 items-center gap-2">
          {marca?.logo_url ? (
            <img src={marca.logo_url} alt={nomeEscritorio} className="h-8 w-auto object-contain" />
          ) : (
            <span className="truncate font-serif text-base font-semibold">{nomeEscritorio}</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-muted-foreground sm:inline">{usuario.nome ?? session.user.email}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await signOut();
              navigate({ to: "/login" });
            }}
          >
            <LogOut className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Sair</span>
          </Button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 p-4 md:p-6">
        {portalAtivo === false ? (
          <div className="rounded-xl border border-border bg-background p-6 text-center text-sm text-muted-foreground">
            O portal do cliente não está disponível no momento. Fale com o seu escritório.
          </div>
        ) : (
          <Outlet />
        )}
      </main>
    </div>
  );
}
