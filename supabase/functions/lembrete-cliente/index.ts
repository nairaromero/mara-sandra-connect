// supabase/functions/lembrete-cliente/index.ts
//
// Lembrete automático de perícia/audiência ao CLIENTE por e-mail (fase 2 do
// portal). Igual ao do parceiro: roda no cron diário (perícia = sexta antes,
// audiência = véspera), mas vai ao cliente por e-mail, opt-out.
//
// Chamada só pelo sistema (cron via ops.headers_sistema, assinatura HMAC).
// Fonte única do e-mail: _shared/email.ts. Quem recebe/quando: SQL
// lembretes_cliente_pendentes(). Dedup: cliente_lembrete_envios.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { exigirSistema } from "../_shared/auth.ts";
import { marcaDoEscritorio, remetente, type MarcaEscritorio } from "../_shared/marca.ts";
import { emailConfigurado, enviarEmail } from "../_shared/email.ts";
import { montarLembreteCliente } from "../_shared/lembrete-cliente.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-msc-assinatura",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

interface Pendente {
  evento_id: string;
  escritorio_id: string;
  cliente_usuario_id: string;
  email: string;
  nome_cliente: string | null;
  tipo: "pericia" | "audiencia";
  quando: string;
  local: string | null;
  natureza: string | null;
  tipo_beneficio: string | null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "metodo nao permitido" }, 405);

  const quem = await exigirSistema(req, "cron:lembrete-cliente");
  if (quem instanceof Response) return quem;
  const admin = quem.admin;

  if (!emailConfigurado()) {
    // Sem Resend (ex.: local sem chave): não há como enviar — não marca nada.
    return jsonResponse({ ok: true, enviados: 0, falhas: 0, total: 0, aviso: "email nao configurado" });
  }

  const { data, error } = await admin.rpc("lembretes_cliente_pendentes");
  if (error) return jsonResponse({ error: "falha ao ler pendentes: " + error.message }, 500);
  const pendentes = (data ?? []) as Pendente[];

  const marcas = new Map<string, MarcaEscritorio>();
  let enviados = 0, falhas = 0;

  for (const r of pendentes) {
    let marca = marcas.get(r.escritorio_id);
    if (!marca) {
      marca = await marcaDoEscritorio(admin, r.escritorio_id);
      marcas.set(r.escritorio_id, marca);
    }
    const { assunto, html, texto } = montarLembreteCliente({
      nome: r.nome_cliente,
      tipo: r.tipo,
      natureza: r.natureza,
      quando: r.quando,
      local: r.local,
      tipo_beneficio: r.tipo_beneficio,
      marca_nome: marca.nome,
    });
    const res = await enviarEmail({ de: remetente(marca), para: r.email, assunto, html, texto });
    const status = res.ok ? "enviado" : "falhou";
    const detalhe = res.ok ? null : `${res.status}: ${res.detalhe}`.slice(0, 500);

    // Dedup: uma linha por evento+cliente; 'falhou' permite retry e vira 'enviado' no sucesso.
    await admin.from("cliente_lembrete_envios").upsert(
      { escritorio_id: r.escritorio_id, evento_id: r.evento_id, cliente_usuario_id: r.cliente_usuario_id, status, detalhe, criado_em: new Date().toISOString() },
      { onConflict: "evento_id,cliente_usuario_id" },
    );
    if (res.ok) enviados++; else falhas++;
  }

  return jsonResponse({ ok: true, enviados, falhas, total: pendentes.length });
});
