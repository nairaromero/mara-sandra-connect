// integracoes-escritorio — configuração de integrações POR ESCRITÓRIO
//   (tipo "ia" também tem: modelos { config?, segredo? } — os modelos que a chave enxerga)
// (WhatsApp/Evolution, Legalmail, Tramitação Inteligente e a IA), gravada pela function porque
// o segredo (chave da API) é cifrado com a master key antes de ir ao banco e
// nunca volta ao navegador. Quem chama: quem gerencia integrações no
// escritório ativo (admin). Ações:
//   salvar      { tipo, config, segredo?, ativo? }  — upsert; segredo só se vier
//   gerar_token { tipo: "whatsapp" | "zapsign" }    — novo token de entrada do webhook
//   testar      { tipo }                            — uma leitura barata no provedor (whatsapp, legalmail, ti, zapsign, ia)
//   status      { tipo }                            — config sem segredo + "segredo definido em"

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { exigirUsuario, fetchT } from "../_shared/auth.ts";
import { auditar, type AcaoAuditada } from "../_shared/auditoria.ts";
import { encryptSecret, decryptSecret } from "../_shared/crypto.ts";
import { baseLegalmail, baseTI, integracaoDoEscritorio } from "../_shared/integracoes.ts";
import { fraseDoErroZapsign, testarToken } from "../_shared/zapsign.ts";
import { chatWith, classeDoErro, type Credencial, listarModelos, mensagemDoErro, modeloAposentado, PROVIDERS } from "../_shared/ia-providers.ts";
import { abrirCredencial, integracaoDaLinha, registroDeUso } from "../_shared/ia-integracao.ts";
import { lerEsforcos } from "../_shared/ia-esforco.ts";

/** ID de workspace da Anthropic: `wrkspc_` + letras e números. */
const WORKSPACE_RE = /^wrkspc_[A-Za-z0-9]+$/;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-escritorio-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const TIPOS = new Set(["whatsapp", "legalmail", "ti", "djen", "ia", "zapsign", "portal_cliente"]);
// campos de config aceitos por tipo (o resto é descartado: nada de segredo em config)
const CAMPOS: Record<string, string[]> = {
  whatsapp: ["base_url", "instance", "inbound_token", "numero"],
  legalmail: ["usuario"],
  ti: ["base_url", "usuario"],
  djen: [],
  // Portal do cliente (módulo sem credencial externa): só o liga/desliga (ativo)
  // por enquanto; a configuração de login entra junto com o portal (fase 1).
  portal_cliente: [],
  // ZapSign (#517): produção ou sandbox; o token de entrada do webhook só nasce
  // por `gerar_token` (não se aceita um escolhido pela tela).
  zapsign: ["ambiente"],
  // IA (#451): provedor, modelo e — para chave da Anthropic que vale para mais
  // de um workspace — o ID do workspace; a chave vai no segredo.
  // + o esforço por tarefa que o escritório trocou (_shared/ia-esforco.ts).
  ia: ["provider", "modelo", "workspace_id", "esforcos"],
};

/** Lista da tela para a IA: sai dos perfis de modelo (uma fonte só). */
const PROVIDERS_IA = Object.fromEntries(
  Object.entries(PROVIDERS).map(([k, v]) => [k, { label: v.label, models: v.models }]),
);

function tokenAleatorio(): string {
  const arr = new Uint8Array(24);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const quem = await exigirUsuario(req, { tipo: "interno", permissao: "integracoes:gerenciar" });
  if (quem instanceof Response) return quem;
  const escritorioId = quem.perfil.escritorio_id;
  if (!escritorioId) return json({ error: "sem escritório ativo" }, 400);

  let body: { action?: string; tipo?: string; config?: Record<string, unknown>; segredo?: string; ativo?: boolean } = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "body inválido" }, 400);
  }
  const tipo = String(body.tipo ?? "");
  if (!TIPOS.has(tipo)) return json({ error: "tipo de integração desconhecido" }, 400);
  const admin = quem.admin;

  const { data: atual, error: eAtual } = await admin
    .from("escritorio_integracoes")
    .select("config, ativo, segredo_cipher, segredo_iv, segredo_definido_em, updated_at")
    .eq("escritorio_id", escritorioId)
    .eq("tipo", tipo)
    .maybeSingle();
  if (eAtual) return json({ error: `lendo integração: ${eAtual.message}` }, 500);

  const extra = tipo === "ia" ? { providers: PROVIDERS_IA } : {};
  const semSegredo = (row: typeof atual) =>
    row
      ? { tipo, config: row.config ?? {}, ativo: row.ativo, segredo_definido_em: row.segredo_definido_em, updated_at: row.updated_at, ...extra }
      : { tipo, config: {}, ativo: false, segredo_definido_em: null, updated_at: null, ...extra };

  /**
   * Atalho desta function: o recurso é sempre a integração desta chamada. O
   * resto (escritório, ator, tipo de ator, tratamento de erro) fica no túnel
   * `_shared/auditoria.ts`, que é quem sabe montar a linha.
   */
  const registrar = (acao: AcaoAuditada, detalhes: Record<string, unknown> = {}) =>
    auditar(quem, { acao, recurso: "escritorio_integracoes", recurso_id: tipo, detalhes });

  if (body.action === "status" || !body.action) return json(semSegredo(atual));

  if (body.action === "salvar" || body.action === "gerar_token") {
    const permitidos = CAMPOS[tipo];
    const configNova: Record<string, unknown> = { ...(atual?.config ?? {}) };
    for (const k of permitidos) {
      if (body.config && k in body.config) {
        const v = body.config[k];
        configNova[k] = typeof v === "string" ? v.trim() : v;
      }
    }
    if (body.action === "gerar_token") {
      if (tipo !== "whatsapp" && tipo !== "zapsign") return json({ error: "token de entrada só existe para whatsapp e zapsign" }, 400);
      configNova.inbound_token = tokenAleatorio();
    }
    if (tipo === "zapsign") {
      configNova.ambiente = configNova.ambiente === "sandbox" ? "sandbox" : "producao";
      // o webhook precisa de um segredo desde o primeiro salvamento
      if (!configNova.inbound_token) configNova.inbound_token = tokenAleatorio();
    }
    if (tipo === "ia") {
      const provider = String(configNova.provider ?? "");
      const modelo = String(configNova.modelo ?? "");
      if (!PROVIDERS[provider]) return json({ error: "provedor de IA desconhecido" }, 400);
      if (!modelo) return json({ error: "informe o modelo" }, 400);
      const aposentado = modeloAposentado(provider, modelo);
      if (aposentado) return json({ error: aposentado }, 400);
      // A dica (últimos caracteres) ajuda a reconhecer a chave sem mostrá-la.
      const seg = typeof body.segredo === "string" ? body.segredo.trim() : "";
      if (seg) configNova.hint = seg.length > 8 ? "…" + seg.slice(-4) : "…";
      if (!seg && !atual?.segredo_cipher) return json({ error: "informe a chave da API" }, 400);
      const ws = String(configNova.workspace_id ?? "").trim();
      if (!ws || provider !== "anthropic") delete configNova.workspace_id;
      else if (!WORKSPACE_RE.test(ws)) return json({ error: "ID do workspace inválido: começa com wrkspc_" }, 400);
      else configNova.workspace_id = ws;
      delete configNova.origem;
      // Só tarefa conhecida, nível válido e diferente do padrão (lerEsforcos).
      const esforcos = lerEsforcos(configNova.esforcos);
      if (Object.keys(esforcos).length) configNova.esforcos = esforcos;
      else delete configNova.esforcos;
    }
    const linha: Record<string, unknown> = {
      escritorio_id: escritorioId,
      tipo,
      config: configNova,
      ativo: typeof body.ativo === "boolean" ? body.ativo : (atual?.ativo ?? true),
      atualizado_por: quem.uid,
      updated_at: new Date().toISOString(),
    };
    const segredo = typeof body.segredo === "string" ? body.segredo.trim() : "";
    if (segredo && tipo === "zapsign") {
      // Uma conta do ZapSign por escritório: o aviso de lá vale para a conta
      // inteira, e dois escritórios com o mesmo token receberiam (e adotariam)
      // os contratos um do outro.
      const { data: outros, error: eOutros } = await admin
        .from("escritorio_integracoes").select("segredo_cipher, segredo_iv").eq("tipo", "zapsign").neq("escritorio_id", escritorioId).not("segredo_cipher", "is", null);
      if (eOutros) return json({ error: `conferindo o token: ${eOutros.message}` }, 500);
      for (const o of outros ?? []) {
        // Credencial que não abre (cifrada com outra chave: cópia de outro
        // ambiente, troca de chave) não é igual a nada — e não pode derrubar o
        // "salvar" de todos os outros escritórios com um 500.
        const doOutro = await decryptSecret(o.segredo_cipher, o.segredo_iv).catch((e) => {
          console.warn(`[integracoes-escritorio] token do ZapSign de outro escritório não abriu: ${String((e as Error)?.message ?? e)}`);
          return null;
        });
        if (doOutro === segredo) {
          return json({ error: "Este token do ZapSign já está em uso em outro escritório. Cada escritório precisa da sua própria conta do ZapSign.", code: "token_em_uso" }, 409);
        }
      }
    }
    if (segredo) {
      try {
        const { cipher, iv } = await encryptSecret(segredo);
        linha.segredo_cipher = cipher;
        linha.segredo_iv = iv;
        linha.segredo_definido_em = new Date().toISOString();
      } catch (e) {
        // sem master key no ambiente: erro claro (e nada gravado), não 500 mudo
        return json({ error: `não consegui cifrar a chave: ${String((e as Error)?.message ?? e)}` }, 500);
      }
    }
    const { data: salvo, error } = await admin
      .from("escritorio_integracoes")
      .upsert(linha, { onConflict: "escritorio_id,tipo" })
      .select("config, ativo, segredo_cipher, segredo_iv, segredo_definido_em, updated_at")
      .single();
    if (error) return json({ error: `salvando: ${error.message}` }, 500);
    const antesDepois = tipo === "ia"
      ? {
          antes: {
            provider: atual?.config?.provider ?? null, modelo: atual?.config?.modelo ?? null, ativo: atual?.ativo ?? null,
            esforcos: lerEsforcos(atual?.config?.esforcos),
          },
          depois: {
            provider: configNova.provider, modelo: configNova.modelo, ativo: linha.ativo,
            esforcos: lerEsforcos(configNova.esforcos),
          },
        }
      : {};
    await registrar(body.action === "gerar_token" ? "integracao.token" : "integracao.salvar", {
      campos: Object.keys(body.config ?? {}), segredo: !!segredo, ativo: linha.ativo, ...antesDepois,
    });
    return json({ ok: true, ...semSegredo(salvo) });
  }

  /**
   * Credencial do que está na tela (chave colada agora) ou do que está salvo,
   * com o workspace — pelo túnel (abrirCredencial). Texto = motivo de não ter.
   */
  async function credencialDaTela(cfg: Record<string, unknown>): Promise<Credencial | string> {
    const ws = String(cfg.workspace_id ?? "").trim();
    if (ws && !WORKSPACE_RE.test(ws)) return "ID do workspace inválido: começa com wrkspc_";
    const colada = typeof body.segredo === "string" ? body.segredo.trim() : "";
    if (colada) return { chave: colada, workspaceId: ws || null };
    const integ = atual ? integracaoDaLinha(atual, { ...cfg, workspace_id: ws }) : null;
    if (!integ) return "informe a chave da API";
    return await abrirCredencial(integ);
  }

  if (body.action === "modelos" && tipo === "ia") {
    // Quais modelos ESTA chave enxerga — a lista da tela passa a ser a dela.
    const cfg = { ...(atual?.config ?? {}), ...(body.config ?? {}) } as Record<string, unknown>;
    const provider = String(cfg.provider ?? "");
    if (!PROVIDERS[provider]) return json({ ok: false, erro: "provedor de IA desconhecido" });
    const credencial = await credencialDaTela(cfg);
    if (typeof credencial === "string") return json({ ok: false, erro: credencial });
    try {
      const modelos = await listarModelos(provider, credencial);
      return json({ ok: true, modelos });
    } catch (e) {
      console.warn("[integracoes-escritorio] modelos IA:", String((e as Error)?.message ?? e).slice(0, 300));
      return json({ ok: false, erro: mensagemDoErro(e, "Não consegui listar os modelos desta chave.") });
    }
  }

  if (body.action === "testar" && tipo === "ia") {
    // Testa o que está na tela (chave colada agora) ou o que está salvo.
    const cfg = { ...(atual?.config ?? {}), ...(body.config ?? {}) } as Record<string, unknown>;
    const provider = String(cfg.provider ?? "");
    const modelo = String(cfg.modelo ?? "").trim();
    if (!PROVIDERS[provider]) return json({ ok: false, erro: "provedor de IA desconhecido" });
    if (!modelo) return json({ ok: false, erro: "informe o modelo" });
    const aposentado = modeloAposentado(provider, modelo);
    if (aposentado) return json({ ok: false, erro: aposentado });
    const credencial = await credencialDaTela(cfg);
    if (typeof credencial === "string") return json({ ok: false, erro: credencial });
    try {
      await chatWith(provider, credencial, modelo, {
        system: "Responda apenas: ok",
        messages: [{ role: "user", content: "ping" }],
        tools: [],
        maxTokens: 20,
        signal: AbortSignal.timeout(20_000),
        registro: registroDeUso(admin, { escritorioId, usuarioId: quem.uid, funcao: "integracoes-escritorio:testar", origem: "teste" }),
      });
      await registrar("integracao.testar", { ok: true, provider, modelo });
      return json({ ok: true });
    } catch (e) {
      // O texto cru do provedor (JSON, request id) fica no log; a tela recebe
      // uma frase que diz o que fazer.
      console.warn("[integracoes-escritorio] testar IA:", String((e as Error)?.message ?? e).slice(0, 300));
      await registrar("integracao.testar", { ok: false, provider, modelo, erro: classeDoErro(e) });
      return json({ ok: false, erro: mensagemDoErro(e) });
    }
  }

  if (body.action === "testar" && (tipo === "legalmail" || tipo === "ti")) {
    if (!atual?.segredo_cipher || !atual.segredo_iv) return json({ ok: false, erro: "informe a chave da API" });
    const chave = await decryptSecret(atual.segredo_cipher, atual.segredo_iv);
    const cfg = (atual.config ?? {}) as Record<string, unknown>;
    const url = tipo === "legalmail"
      ? `${baseLegalmail()}/api/v1/lawsuit/search?api_key=${encodeURIComponent(chave)}&limit=1&offset=0`
      : `${baseTI(cfg)}/clientes?page=1&per_page=1`;
    try {
      const r = await fetchT(url, {
        headers: tipo === "legalmail" ? { Accept: "application/json" } : { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
        timeoutMs: 15_000,
      });
      const texto = await r.text();
      let ok = r.ok;
      try {
        const j = JSON.parse(texto) as Record<string, unknown>;
        ok = r.ok && (tipo === "legalmail" ? Array.isArray(j.lawsuits) : Array.isArray(j.customers ?? j.clientes));
      } catch { ok = false; }
      await registrar("integracao.testar", { http: r.status, ok });
      return json({ ok, http: r.status, detalhe: ok ? null : texto.slice(0, 200) });
    } catch (e) {
      return json({ ok: false, erro: `não alcancei o ${tipo === "legalmail" ? "Legalmail" : "Tramitação Inteligente"}: ${String((e as Error)?.message ?? e)}` });
    }
  }

  if (body.action === "testar" && tipo === "zapsign") {
    // o mesmo caminho do envio (`_shared/zapsign.ts`): se o teste passa, o envio fala com o mesmo lugar
    const integ = await integracaoDoEscritorio(admin, escritorioId, "zapsign");
    if (!integ) return json({ ok: false, erro: atual?.segredo_cipher ? "a integração está desligada" : "informe o token da API" });
    try {
      const r = await testarToken(integ);
      await registrar("integracao.testar", { http: r.http, ok: r.ok, ambiente: integ.config.ambiente ?? "producao" });
      return json({ ok: r.ok, http: r.http, detalhe: r.ok ? null : fraseDoErroZapsign(r.http, "O ZapSign recusou a chamada. Confira o token e o ambiente escolhido.") });
    } catch (e) {
      return json({ ok: false, erro: `não alcancei o ZapSign: ${String((e as Error)?.message ?? e)}` });
    }
  }

  if (body.action === "testar") {
    if (tipo !== "whatsapp") return json({ error: "teste só existe para whatsapp, legalmail, ti, zapsign e ia" }, 400);
    if (!atual) return json({ ok: false, erro: "integração ainda não configurada" });
    const cfg = (atual.config ?? {}) as { base_url?: string; instance?: string };
    if (!cfg.base_url || !cfg.instance) return json({ ok: false, erro: "informe a URL e a instância" });
    if (!atual.segredo_cipher || !atual.segredo_iv) return json({ ok: false, erro: "informe a chave da API" });
    const chave = await decryptSecret(atual.segredo_cipher, atual.segredo_iv);
    try {
      const r = await fetchT(`${cfg.base_url.replace(/\/+$/, "")}/instance/connectionState/${encodeURIComponent(cfg.instance)}`, {
        headers: { apikey: chave },
        timeoutMs: 10_000,
      });
      const texto = await r.text();
      let estado: string | null = null;
      try {
        const j = JSON.parse(texto) as { instance?: { state?: string }; state?: string };
        estado = j.instance?.state ?? j.state ?? null;
      } catch { /* resposta sem JSON */ }
      await registrar("integracao.testar", { http: r.status, estado });
      return json({ ok: r.ok, http: r.status, estado, detalhe: r.ok ? null : texto.slice(0, 200) });
    } catch (e) {
      return json({ ok: false, erro: `não alcancei o Evolution: ${String((e as Error)?.message ?? e)}` });
    }
  }

  return json({ error: "ação desconhecida" }, 400);
});
