// Ciência leve do cliente no primeiro acesso ao portal. O cliente final é o
// titular dos dados (não assina DPA): só confirma que leu como o acompanhamento
// funciona. Grava via RPC registrar_aceite_cliente (onboarded_em +
// termos_versao = TERMOS_CLIENTE_VERSAO). Renderiza dentro do layout /portal.
import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { TERMOS_CLIENTE, TERMOS_CLIENTE_VERSAO, clienteSemAceite } from "@shared/termos";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/portal/aceite")({
  component: PortalAceite,
});

function PortalAceite() {
  const { usuario, refreshUsuario } = useAuth();
  const navigate = useNavigate();
  const [ciente, setCiente] = useState(false);
  const [salvando, setSalvando] = useState(false);

  // Já deu a ciência vigente (ou não é cliente): não repete o aceite.
  if (usuario && !clienteSemAceite(usuario)) return <Navigate to="/portal" replace />;

  async function confirmar() {
    if (!ciente) return;
    setSalvando(true);
    const { error } = await supabase.rpc("registrar_aceite_cliente", {
      p_versao: TERMOS_CLIENTE_VERSAO,
    });
    if (error) {
      setSalvando(false);
      toast.error("Não consegui registrar", { description: error.message });
      return;
    }
    await refreshUsuario();
    toast.success("Tudo certo! Bem-vindo(a) ao seu acompanhamento.");
    navigate({ to: "/portal" });
  }

  return (
    <div className="mx-auto max-w-xl">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl">{TERMOS_CLIENTE.titulo}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
            {TERMOS_CLIENTE.paragrafos.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          <label className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3 text-sm">
            <Checkbox
              checked={ciente}
              onCheckedChange={(v) => setCiente(v === true)}
              className="mt-0.5"
              aria-label="Li e estou ciente"
            />
            <span>Li e estou ciente de como o meu acompanhamento funciona.</span>
          </label>
          <Button className="w-full" size="lg" disabled={!ciente || salvando} onClick={() => void confirmar()}>
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Entrar no meu acompanhamento"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
