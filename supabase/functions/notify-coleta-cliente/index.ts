// supabase/functions/notify-coleta-cliente/index.ts
//
// Avisos por e-mail da COLETA de documentos do cliente (portal):
//   { solicitacao_id } → avisa o CLIENTE que o escritório pediu um documento.
//   { documento_id }   → avisa a EQUIPE que o cliente enviou um documento.
//
// Chamado pelo front (fire-and-forget): na criação de um pedido "visível ao
// cliente", e no portal após o cliente enviar. Fonte única do e-mail:
// _shared/email.ts; textos no módulo puro _shared/coleta-cliente-email.ts.
//
// Secrets: RESEND_API_KEY, APP_BASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { exigirRecurso, exigirUsuarioOuSistema } from "../_shared/auth.ts";
import { marcaDoEscritorio, remetente } from "../_shared/marca.ts";
import { emailConfigurado, enviarEmail } from "../_shared/email.ts";
import { montarEnvioDaEquipe, montarPedidoAoCliente } from "../_shared/coleta-cliente-email.ts";

const APP_BASE_URL = Deno.env.get("APP_BASE_URL") || "https://marasandraconnect.com";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-escritorio-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function prazoBR(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "metodo nao permitido" }, 405);

  const quem = await exigirUsuarioOuSistema(req, "notify-coleta-cliente");
  if (quem instanceof Response) return quem;
  if (!emailConfigurado()) return jsonResponse({ ok: true, enviado: false, aviso: "email nao configurado" });
  const admin = quem.admin;

  let solicitacaoId: string | null = null;
  let documentoId: string | null = null;
  let cobranca = false;
  try {
    const body = await req.json();
    solicitacaoId = body.solicitacao_id ? String(body.solicitacao_id) : null;
    documentoId = body.documento_id ? String(body.documento_id) : null;
    cobranca = body.cobranca === true;
  } catch {
    return jsonResponse({ error: "body json invalido" }, 400);
  }

  // ---- Pedido → avisa o CLIENTE ----
  if (solicitacaoId) {
    // Lemos a linha com service role (joins + e-mail), mas o ACESSO é conferido
    // com a sessão de quem chamou: a RLS dela tem de enxergar a solicitação,
    // senão é 404 — igual a um id que não existe (sistema/HMAC passa direto).
    const acesso = await exigirRecurso(quem, "solicitacoes_documento", solicitacaoId);
    if (acesso) return acesso;
    const { data, error } = await admin
      .from("solicitacoes_documento")
      .select("id, escritorio_id, tipo, tipos, status, visivel_cliente, prazo_at, casos:caso_id(id, contato_cliente, clientes:cliente_id(nome, usuarios:usuario_id(id, email)))")
      .eq("id", solicitacaoId)
      .maybeSingle();
    if (error) return jsonResponse({ error: "erro ao buscar solicitacao", detail: error.message }, 500);
    const s = data as unknown as {
      escritorio_id: string; tipo: string; tipos: Array<{ tipo: string; label: string }> | null;
      status: string; visivel_cliente: boolean; prazo_at: string | null;
      casos: { id: string; contato_cliente: boolean; clientes: { nome: string | null; usuarios: { id: string; email: string | null } | null } | null } | null;
    } | null;
    if (!s) return jsonResponse({ enviado: false, motivo: "solicitacao nao encontrada" });
    if (!s.visivel_cliente || s.status !== "pendente") return jsonResponse({ enviado: false, motivo: "pedido nao visivel ao cliente ou ja resolvido" });
    if (!s.casos?.contato_cliente) return jsonResponse({ enviado: false, motivo: "contato com o cliente desligado" });
    const email = s.casos?.clientes?.usuarios?.email;
    if (!email) return jsonResponse({ enviado: false, motivo: "cliente sem acesso ao portal (sem e-mail)" });

    let docs: string;
    if (s.tipos && s.tipos.length > 0) {
      docs = s.tipos.map((t) => t.label || t.tipo).join(", ");
    } else {
      // Fallback de tipo único: a MESMA fonte do título da tarefa (gatilho SQL),
      // public.documento_tipo_label — antes o e-mail mandava o slug cru.
      const { data: lbl } = await admin.rpc("documento_tipo_label", { p_tipo: s.tipo ?? null });
      docs = (lbl as string | null) ?? "documento";
    }
    const marca = await marcaDoEscritorio(admin, s.escritorio_id);
    const { assunto, html, texto } = montarPedidoAoCliente({
      clienteNome: s.casos?.clientes?.nome ?? null,
      documentos: docs,
      prazo: s.prazo_at ? prazoBR(s.prazo_at) : null,
      marcaNome: marca.nome,
      link: `${APP_BASE_URL}/portal`,
      cobranca,
      senha: s.tipo === "senha_meu_inss",
    });
    const res = await enviarEmail({ de: remetente(marca), para: email, assunto, html, texto });
    return jsonResponse({ enviado: res.ok, to: email, detalhe: res.ok ? undefined : `${res.status}: ${res.detalhe}` });
  }

  // ---- Envio → avisa a EQUIPE ----
  if (documentoId) {
    // Mesmo freio: o chamador (cliente/interno/parceiro) só segue se a RLS dele
    // enxerga o documento; cross-escritório vira 404. Sistema/HMAC passa direto.
    const acesso = await exigirRecurso(quem, "documentos", documentoId);
    if (acesso) return acesso;
    const { data, error } = await admin
      .from("documentos")
      .select("id, nome_arquivo, solicitacao_id, uploaded_by, escritorio_id, autor:usuarios!documentos_uploaded_by_fkey(tipo), casos:caso_id(id, clientes:cliente_id(nome), responsavel:responsavel_id(id, nome, email))")
      .eq("id", documentoId)
      .maybeSingle();
    if (error) return jsonResponse({ error: "erro ao buscar documento", detail: error.message }, 500);
    const d = data as unknown as {
      nome_arquivo: string | null; solicitacao_id: string | null; escritorio_id: string;
      autor: { tipo: string | null } | null;
      casos: { id: string; clientes: { nome: string | null } | null; responsavel: { id: string; nome: string | null; email: string | null } | null } | null;
    } | null;
    if (!d) return jsonResponse({ enviado: false, motivo: "documento nao encontrado" });
    if (d.autor?.tipo !== "cliente") return jsonResponse({ enviado: false, motivo: "documento nao e envio de cliente" });
    const email = d.casos?.responsavel?.email;
    if (!email) return jsonResponse({ enviado: false, motivo: "caso sem responsavel com e-mail" });

    const marca = await marcaDoEscritorio(admin, d.escritorio_id);
    const { assunto, html, texto } = montarEnvioDaEquipe({
      equipeNome: d.casos?.responsavel?.nome ?? null,
      clienteNome: d.casos?.clientes?.nome ?? null,
      documentoNome: d.nome_arquivo ?? "documento",
      espontaneo: d.solicitacao_id === null,
      marcaNome: marca.nome,
      link: `${APP_BASE_URL}/casos/${d.casos?.id}`,
    });
    const res = await enviarEmail({ de: remetente(marca), para: email, assunto, html, texto });
    return jsonResponse({ enviado: res.ok, to: email, detalhe: res.ok ? undefined : `${res.status}: ${res.detalhe}` });
  }

  return jsonResponse({ error: "solicitacao_id ou documento_id obrigatorio" }, 400);
});
