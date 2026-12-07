// supabase/functions/convidar-cliente/index.ts
//
// Dá acesso ao PORTAL a um cliente final já cadastrado. Espelha convidar-usuario,
// mas parte de um `cliente_id` (não de nome/e-mail soltos) e exige o módulo
// `portal_cliente` LIGADO no escritório.
//
// O que faz (service role):
//   1. confere quem convida (interno com casos:editar no escritório ativo);
//   2. confere o módulo portal_cliente ligado (senão 412);
//   3. lê o cliente no escritório (precisa de e-mail);
//   4. cria o auth user e manda o magic link (admin.inviteUserByEmail);
//   5. insere em public.usuarios (tipo 'cliente', onboarded_em NULL → a ciência
//      leve é pedida no 1º acesso) com escritorio_origem_id → o gatilho
//      usuarios→membros cria o vínculo com papel 'cliente' (migration 08);
//   6. liga clientes.usuario_id e grava o rastro do convite;
//   7. audita 'cliente.convidado'.
//
// Body: { cliente_id, redirect_to?, reenviar_link? }
//   reenviar_link=true: cliente que já tem acesso recebe um novo magic link.
// Auth: JWT de usuário interno com casos:editar.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { exigirUsuario } from "../_shared/auth.ts";
import { auditar } from "../_shared/auditoria.ts";
import { marcaDoEscritorio } from "../_shared/marca.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-escritorio-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "metodo nao permitido" }, 405);
  if (!SUPABASE_URL || !SERVICE_ROLE) {
    return jsonResponse({ error: "supabase env vars ausentes" }, 500);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  // ---- Autorização: interno com casos:editar no escritório ativo ----
  const quem = await exigirUsuario(req, { tipo: "interno", permissao: "casos:editar" });
  if (quem instanceof Response) return quem;
  const escritorioId = quem.perfil.escritorio_id;
  if (!escritorioId) return jsonResponse({ error: "sem escritório ativo" }, 400);

  // ---- Body ----
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "body json invalido" }, 400);
  }
  const clienteId = String(body.cliente_id || "").trim();
  if (!clienteId) return jsonResponse({ error: "cliente_id obrigatório" }, 400);
  const redirectTo = body.redirect_to ? String(body.redirect_to) : undefined;

  // ---- Módulo portal_cliente ligado? ----
  const { data: modulo } = await admin
    .from("escritorio_integracoes")
    .select("ativo")
    .eq("escritorio_id", escritorioId)
    .eq("tipo", "portal_cliente")
    .maybeSingle();
  if (!modulo?.ativo) {
    return jsonResponse({ error: "portal do cliente desligado neste escritório" }, 412);
  }

  // ---- Cliente do escritório ----
  const { data: cliente, error: errCliente } = await admin
    .from("clientes")
    .select("id, nome, email, usuario_id, escritorio_id")
    .eq("id", clienteId)
    .eq("escritorio_id", escritorioId)
    .maybeSingle();
  if (errCliente) return jsonResponse({ error: "falha ao ler o cliente: " + errCliente.message }, 503);
  if (!cliente) return jsonResponse({ error: "cliente não encontrado neste escritório" }, 404);

  const nome = String(cliente.nome || "").trim() || "Cliente";
  const email = String(cliente.email || "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return jsonResponse({ error: "cliente sem e-mail válido — cadastre o e-mail antes de dar acesso" }, 400);
  }

  const marca = await marcaDoEscritorio(admin, escritorioId);

  // Já tem acesso? Só reenvia o link, se pedido.
  if (cliente.usuario_id) {
    let linkEnviado = false;
    let warning: string | undefined;
    if (body.reenviar_link === true) {
      const otp = await admin.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
      });
      if (otp.error) warning = "novo magic link falhou: " + otp.error.message;
      else linkEnviado = true;
    }
    return jsonResponse({ ok: true, ja_tinha_acesso: true, link_enviado: linkEnviado, ...(warning ? { warning } : {}), usuario_id: cliente.usuario_id });
  }

  // ---- Convite via admin API (cria o auth user + magic link) ----
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: {
      nome,
      tipo: "cliente",
      escritorio_id: escritorioId,
      escritorio_nome: marca.nome,
    },
    redirectTo,
  });

  let newId = data?.user?.id || null;
  let reaproveitado = false;

  if (error) {
    const msg = error.message || "";
    // Já existe auth user com esse e-mail. NUNCA sobrescrevemos uma conta de
    // OUTRO papel: converter um interno/parceiro em 'cliente' o trancaria fora
    // da UI interna e rebaixaria o vínculo no `membros` (diferente do
    // convidar-usuario, que no "já existe" só cria vínculo e não toca o tipo).
    // Só reaproveitamos uma conta que JÁ é cliente.
    if (/already.*regist|already.*exist/i.test(msg)) {
      const { data: existente, error: exErr } = await admin
        .from("usuarios")
        .select("id, tipo")
        .eq("email", email)
        .maybeSingle();
      if (exErr) return jsonResponse({ error: "falha ao ler o usuário existente: " + exErr.message }, 503);
      if (!existente?.id) {
        return jsonResponse({ error: "este e-mail já tem conta de acesso, mas sem perfil no sistema — fale com o suporte" }, 409);
      }
      if (existente.tipo !== "cliente") {
        return jsonResponse({ error: "este e-mail já é de um usuário da equipe ou de um parceiro — não dá para transformá-lo em cliente do portal" }, 409);
      }
      newId = existente.id;
      reaproveitado = true;
    } else {
      return jsonResponse({ error: "erro ao convidar: " + msg }, 400);
    }
  }

  if (!newId) return jsonResponse({ error: "convite sem id de usuário" }, 500);

  // ---- Perfil em usuarios (não há trigger auth.users→usuarios) ----
  // Só para conta NOVA: tipo 'cliente' + escritorio_origem_id → o gatilho
  // usuarios→membros cria o vínculo com papel 'cliente'; onboarded_em NULL pede
  // a ciência leve. Conta de cliente JÁ existente não é tocada (não zera
  // onboarded_em/ativo nem troca o nome) — só é religada ao cliente abaixo.
  if (!reaproveitado) {
    const { error: upErr } = await admin.from("usuarios").upsert(
      {
        id: newId,
        nome,
        email,
        tipo: "cliente",
        ativo: true,
        onboarded_em: null,
        escritorio_origem_id: escritorioId,
      },
      { onConflict: "id" },
    );
    if (upErr) {
      return jsonResponse({ ok: false, usuario_id: newId, error: "Convite enviado, mas falha ao criar o perfil: " + upErr.message });
    }
  }

  // ---- Liga o cliente ao usuário + rastro do convite ----
  const { error: linkErr } = await admin
    .from("clientes")
    .update({ usuario_id: newId, portal_convidado_em: new Date().toISOString(), portal_convidado_por: quem.uid })
    .eq("id", clienteId)
    .eq("escritorio_id", escritorioId);
  if (linkErr) {
    return jsonResponse({ ok: false, usuario_id: newId, error: "Perfil criado, mas falha ao ligar o cliente: " + linkErr.message });
  }

  await auditar(quem, {
    acao: "cliente.convidado",
    recurso: "clientes",
    recurso_id: clienteId,
    detalhes: { nome, email },
  });

  return jsonResponse({ ok: true, usuario_id: newId, nome, email });
});
