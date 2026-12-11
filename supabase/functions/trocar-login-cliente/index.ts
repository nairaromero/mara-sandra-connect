// supabase/functions/trocar-login-cliente/index.ts
//
// Troca o E-MAIL DE LOGIN (a conta de portal) de um cliente que JÁ tem acesso, e
// manda um novo link de acesso ao novo e-mail. Decisão (Naira, 10/12): troca na
// hora (o Supabase não mantém o antigo pendente) — o antigo para, mas o cliente
// entra pelo link novo. O e-mail "secundário" (só contato) NÃO passa por aqui:
// é um campo simples em clientes.email_secundario, editado na tela.
//
// Espelha convidar-cliente: service role, interno com casos:editar, módulo
// portal_cliente ligado. Auditado (mudança de identidade — regra do CLAUDE.md).
//
// Body: { cliente_id, novo_email, redirect_to? }
// Auth: JWT de usuário interno com casos:editar.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { exigirUsuario } from "../_shared/auth.ts";
import { auditar } from "../_shared/auditoria.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-escritorio-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "metodo nao permitido" }, 405);
  if (!SUPABASE_URL || !SERVICE_ROLE) return jsonResponse({ error: "supabase env vars ausentes" }, 500);

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  const quem = await exigirUsuario(req, { tipo: "interno", permissao: "casos:editar" });
  if (quem instanceof Response) return quem;
  const escritorioId = quem.perfil.escritorio_id;
  if (!escritorioId) return jsonResponse({ error: "sem escritório ativo" }, 400);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return jsonResponse({ error: "body json invalido" }, 400); }
  const clienteId = String(body.cliente_id || "").trim();
  const novoEmail = String(body.novo_email || "").trim().toLowerCase();
  const redirectTo = body.redirect_to ? String(body.redirect_to) : undefined;
  if (!clienteId) return jsonResponse({ error: "cliente_id obrigatório" }, 400);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(novoEmail)) return jsonResponse({ error: "e-mail inválido" }, 400);

  // Módulo portal ligado?
  const { data: modulo } = await admin
    .from("escritorio_integracoes").select("ativo")
    .eq("escritorio_id", escritorioId).eq("tipo", "portal_cliente").maybeSingle();
  if (!modulo?.ativo) return jsonResponse({ error: "portal do cliente desligado neste escritório" }, 412);

  // Cliente do escritório, COM acesso.
  const { data: cliente, error: errCli } = await admin
    .from("clientes").select("id, nome, usuario_id, escritorio_id")
    .eq("id", clienteId).eq("escritorio_id", escritorioId).maybeSingle();
  if (errCli) return jsonResponse({ error: "falha ao ler o cliente: " + errCli.message }, 503);
  if (!cliente) return jsonResponse({ error: "cliente não encontrado neste escritório" }, 404);
  if (!cliente.usuario_id) {
    return jsonResponse({ error: "cliente ainda não tem acesso ao portal — convide primeiro" }, 409);
  }

  // Login atual.
  const { data: usuarioAtual, error: errU } = await admin
    .from("usuarios").select("email").eq("id", cliente.usuario_id).maybeSingle();
  if (errU) return jsonResponse({ error: "falha ao ler o login atual: " + errU.message }, 503);
  const loginAntigo = String(usuarioAtual?.email || "").trim().toLowerCase();
  if (novoEmail === loginAntigo) return jsonResponse({ error: "o e-mail é igual ao login atual" }, 400);

  // Já é login de OUTRA pessoa? Nunca sobrescreve.
  const { data: jaExiste } = await admin
    .from("usuarios").select("id").eq("email", novoEmail).maybeSingle();
  if (jaExiste?.id && jaExiste.id !== cliente.usuario_id) {
    return jsonResponse({ error: "este e-mail já é de outra conta no sistema" }, 409);
  }

  // Troca o login (auth) — na hora (email_confirm) e sem link de confirmação do
  // Supabase; o acesso vai pelo magic link abaixo.
  const upd = await admin.auth.admin.updateUserById(cliente.usuario_id, { email: novoEmail, email_confirm: true });
  if (upd.error) {
    const m = upd.error.message || "";
    if (/already|exist|registered|duplicate/i.test(m)) return jsonResponse({ error: "este e-mail já está em uso" }, 409);
    return jsonResponse({ error: "não consegui trocar o login: " + m }, 400);
  }

  // Espelha em usuarios.email (o auth não sincroniza) e no principal clientes.email.
  const upU = await admin.from("usuarios").update({ email: novoEmail }).eq("id", cliente.usuario_id);
  if (upU.error) return jsonResponse({ ok: false, error: "login trocado, mas falha ao espelhar o perfil: " + upU.error.message });
  await admin.from("clientes").update({ email: novoEmail }).eq("id", clienteId).eq("escritorio_id", escritorioId);

  // Novo link de acesso ao novo e-mail (como o reenviar_link do convite).
  let linkEnviado = false;
  let warning: string | undefined;
  const otp = await admin.auth.signInWithOtp({ email: novoEmail, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } });
  if (otp.error) warning = "login trocado, mas o link de acesso falhou: " + otp.error.message;
  else linkEnviado = true;

  await auditar(quem, {
    acao: "cliente.email_login_alterado",
    recurso: "clientes",
    recurso_id: clienteId,
    detalhes: { de: loginAntigo, para: novoEmail, usuario_id: cliente.usuario_id },
  });

  return jsonResponse({ ok: true, de: loginAntigo, para: novoEmail, link_enviado: linkEnviado, ...(warning ? { warning } : {}) });
});
