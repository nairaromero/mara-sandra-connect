// Módulo "Portal do cliente" POR ESCRITÓRIO: liga/desliga, sem credencial
// externa. Mesmo caminho dos outros cards (function `integracoes-escritorio`),
// mas sem segredo e sem "Testar" — o estado é só o `ativo`. Ligar dá ao cliente
// acesso de leitura ao próprio caso; desligar corta o acesso na hora (a RLS do
// cliente passa por portal_cliente_ativo()).
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { useIntegracoesEscritorio } from "@/hooks/use-integracoes";

interface Status {
  tipo: string;
  config: Record<string, string | undefined>;
  ativo: boolean;
  updated_at: string | null;
}

export function IntegracaoPortalClienteCard() {
  const integracoes = useIntegracoesEscritorio();
  const [status, setStatus] = useState<Status | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const chamar = useCallback(async (body: Record<string, unknown>) => {
    const resp = await supabase.functions.invoke("integracoes-escritorio", { body: { tipo: "portal_cliente", ...body } });
    if (resp.error) {
      let msg = resp.error.message;
      try {
        const ctx = (resp.error as { context?: Response }).context;
        if (ctx) msg = ((await ctx.json()) as { error?: string }).error ?? msg;
      } catch {
        /* sem corpo */
      }
      throw new Error(msg);
    }
    const dados = resp.data as { error?: string } | null;
    if (dados?.error) throw new Error(dados.error);
    return resp.data as unknown;
  }, []);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      setStatus((await chamar({ action: "status" })) as Status);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }, [chamar]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function alternar(ativo: boolean) {
    setSalvando(true);
    try {
      await chamar({ action: "salvar", ativo });
      toast.success(ativo ? "Portal do cliente ligado." : "Portal do cliente desligado.");
      await carregar();
      integracoes.recarregar();
    } catch (e) {
      toast.error(`Não salvou: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSalvando(false);
    }
  }

  const ligado = status?.ativo === true;

  return (
    <Card data-card-integracao="portal_cliente">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          Portal do cliente
          {status && (
            <Badge variant={ligado ? "default" : "secondary"} className="ml-1" data-integracao-estado>
              {ligado ? "ativo" : "desligado"}
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          Dá ao cliente um acesso só de leitura ao próprio caso — perícias, andamentos compartilhados e documentos.
          Vale só para este escritório; desligar corta o acesso na hora.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {erro && <p className="text-sm text-red-700">Não consegui ler o módulo: {erro}</p>}
        {status === null && !erro && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
          </div>
        )}
        {status && (
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={ligado} disabled={salvando} onCheckedChange={alternar} aria-label="Portal do cliente ligado" />
            Portal do cliente ligado
          </label>
        )}
      </CardContent>
    </Card>
  );
}
