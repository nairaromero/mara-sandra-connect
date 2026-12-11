// E2E: 2FA OBRIGATÓRIO para equipe e parceiros (#261). Só no banco local.
//
// Prova as quatro pontas do conserto, com a chave app_config.mfa_obrigatorio
// ligada/desligada em volta de cada caso (a limpeza devolve o valor que ESTAVA):
//   1. Trava no banco: pessoa obrigada (interno) sem AAL2 não enxerga escritório
//      (private.escritorio_ativo → null); com o código (AAL2), enxerga.
//   2. Portão na tela: sem fator, o login força o cadastro guiado (passos + apps
//      + QR); com o código, entra.
//   3. Caminho das edge functions: admin em AAL1 é recusado (mfa_requerido).
//   4. Redefinir 2FA: admin apaga o fator de outra pessoa do escritório.
//
// Usa dois usuários descartáveis no Canário (um advogado e um admin), removidos
// no fim. O código TOTP vem de e2e/totp.ts — nunca digitamos senha.

import { test, expect, type Browser, type BrowserContext } from "@playwright/test";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { ENV, PROJECT_REF } from "../env";
import { adminClient } from "../supabase-admin";
import { cursorVisivel } from "../cursor";
import { limpezaLocal } from "../rbac";
import { codigoNovo } from "../totp";

const admin = adminClient();
const DOM = "marasandraconnect.com";

async function sessaoDe(email: string, escritorio?: string): Promise<{ sb: SupabaseClient; session: Session }> {
  const sb = createClient(ENV.supabaseUrl, ENV.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: escritorio ? { headers: { "x-escritorio-id": escritorio } } : {},
  });
  const { data, error } = await sb.auth.signInWithPassword({ email, password: ENV.internoPassword });
  if (error || !data.session) throw new Error(`login ${email}: ${error?.message}`);
  return { sb, session: data.session };
}
async function contexto(browser: Browser, origem: string, session: Session, escritorio?: string): Promise<BrowserContext> {
  return browser.newContext({
    storageState: {
      cookies: [],
      origins: [{
        origin: origem,
        localStorage: [
          { name: `sb-${PROJECT_REF}-auth-token`, value: JSON.stringify(session) },
          ...(escritorio ? [{ name: "msc:escritorio_ativo", value: escritorio }] : []),
        ],
      }],
    },
  });
}
async function apagarFatores(userId: string) {
  const { data } = await admin.auth.admin.mfa.listFactors({ userId });
  for (const f of data?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId });
}
async function setChave(valor: string) {
  const { error } = await admin.from("app_config").upsert({ chave: "mfa_obrigatorio", valor });
  if (error) throw new Error(`app_config: ${error.message}`);
}
async function criarInterno(email: string, papelChave: "advogado" | "admin", esc: string): Promise<string> {
  const { data: novo, error } = await admin.auth.admin.createUser({
    email, password: ENV.internoPassword, email_confirm: true, user_metadata: { nome: `[E2E] ${papelChave}` },
  });
  if (error || !novo.user) throw new Error(`criar ${email}: ${error?.message}`);
  const id = novo.user.id;
  const agora = new Date().toISOString();
  const { error: eU } = await admin.from("usuarios").upsert({
    id, email, nome: `[E2E] ${papelChave}`, tipo: "interno", ativo: true,
    onboarded_em: agora, aceitou_termos_em: agora, senha_definida_em: agora,
  });
  if (eU) throw new Error(`usuarios ${email}: ${eU.message}`);
  const { data: papel } = await admin.from("papeis").select("id").is("escritorio_id", null).eq("chave", papelChave).single();
  const { error: eM } = await admin.from("membros").insert({ escritorio_id: esc, usuario_id: id, papel_id: papel!.id, status: "ativo" });
  if (eM) throw new Error(`membros ${email}: ${eM.message}`);
  return id;
}
async function apagarInterno(id: string | null) {
  if (!id) return;
  await apagarFatores(id);
  await admin.from("membros").delete().eq("usuario_id", id);
  await admin.from("usuarios").delete().eq("id", id);
  await admin.auth.admin.deleteUser(id);
}
// Chama a edge function com a sessão da pessoa. O edge runtime LOCAL esquenta o
// isolado na primeira chamada e às vezes devolve 5xx frio — repete nesse caso
// (um 401/403/200 é determinístico e volta na hora). No staging/prod não ocorre.
async function chamarFn(path: string, token: string, body: unknown): Promise<Response> {
  let r: Response | null = null;
  for (let i = 0; i < 5; i++) {
    r = await fetch(`${ENV.supabaseUrl}/functions/v1/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, apikey: ENV.anonKey, "Content-Type": "application/json", "x-escritorio-id": ESC },
      body: JSON.stringify(body),
    });
    if (r.status < 500) return r;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return r!;
}

let ESC: string;
const EMAIL_ADV = `e2e+2fa-adv-${Date.now()}@${DOM}`;
const EMAIL_ADMIN = `e2e+2fa-admin-${Date.now()}@${DOM}`;
let advId: string | null = null;
let adminId: string | null = null;
let chaveAntes: string | null = null;

test.describe.serial("2FA obrigatório", () => {
  test.beforeAll(async () => {
    test.skip(!ENV.local, "só no banco local");
    const { data: canario, error } = await admin.from("escritorios").select("id").eq("slug", "canario").maybeSingle();
    test.skip(!!error || !canario, "canário ausente — rode `bun run local:rbac`");
    ESC = canario!.id;
    const { data: cfg } = await admin.from("app_config").select("valor").eq("chave", "mfa_obrigatorio").maybeSingle();
    chaveAntes = (cfg?.valor as string | undefined) ?? null;
    advId = await criarInterno(EMAIL_ADV, "advogado", ESC);
    adminId = await criarInterno(EMAIL_ADMIN, "admin", ESC);
  });
  test.afterAll(limpezaLocal(async () => {
    await setChave(chaveAntes ?? "false");
    await apagarInterno(advId);
    await apagarInterno(adminId);
  }));

  test("trava no banco: obrigado sem AAL2 não vê escritório; com o código, vê", async () => {
    await setChave("true");
    await apagarFatores(advId!);
    const { sb } = await sessaoDe(EMAIL_ADV, ESC);

    // AAL1: meu_2fa exige, e o escritório ativo some (nada de domínio visível).
    const antes = await sb.rpc("meu_2fa");
    expect(antes.error, antes.error?.message).toBeNull();
    const m = (antes.data as Array<{ exige: boolean; aal: string; tem_fator: boolean }>)[0];
    expect(m.exige, "pessoa obrigada ao 2FA").toBe(true);
    expect(m.aal).toBe("aal1");
    expect(m.tem_fator).toBe(false);
    const escA1 = await sb.rpc("escritorio_ativo");
    expect(escA1.data, "AAL1 não resolve escritório").toBeNull();

    // Cadastra o fator e sobe para AAL2 (a mesma sessão é promovida).
    const enroll = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "e2e-trava" });
    expect(enroll.error).toBeNull();
    const ch = await sb.auth.mfa.challenge({ factorId: enroll.data!.id });
    expect(ch.error).toBeNull();
    const ok = await sb.auth.mfa.verify({ factorId: enroll.data!.id, challengeId: ch.data!.id, code: await codigoNovo(enroll.data!.totp.secret) });
    expect(ok.error, ok.error?.message).toBeNull();

    // AAL2: o escritório ativo volta.
    const depois = await sb.rpc("meu_2fa");
    expect((depois.data as Array<{ aal: string }>)[0].aal).toBe("aal2");
    const escA2 = await sb.rpc("escritorio_ativo");
    expect(escA2.data, "AAL2 resolve o Canário").toBe(ESC);
  });

  test("portão na tela: sem fator, o login força o cadastro guiado e entra", async ({ browser, baseURL }) => {
    await setChave("true");
    await apagarFatores(advId!);
    const { session } = await sessaoDe(EMAIL_ADV, ESC);
    const ctx = await contexto(browser, new URL(baseURL!).origin, session, ESC);
    const page = await ctx.newPage();
    await cursorVisivel(page);
    try {
      await page.goto("/casos");
      await expect(page.getByRole("heading", { name: "Ative a verificação em duas etapas" })).toBeVisible({ timeout: 15000 });
      const cadastro = page.locator('[data-duas-etapas="cadastrar"]');
      await expect(cadastro).toBeVisible();
      // a ajuda guiada aparece (apps recomendados)
      await expect(page.getByText("Apps recomendados")).toBeVisible();
      await expect(cadastro.getByRole("img", { name: "QR do autenticador" })).toBeVisible();
      const secret = (await cadastro.locator("[data-mfa-secret]").textContent())!.trim();
      expect(secret.length).toBeGreaterThan(10);
      await page.getByLabel("Código de 6 dígitos").fill(await codigoNovo(secret));
      await page.getByRole("button", { name: "Ativar e entrar" }).click();
      // passou o portão: o sistema abre (sai da tela de cadastro)
      await expect(page.locator('[data-duas-etapas="cadastrar"]')).toBeHidden({ timeout: 15000 });
    } finally {
      await ctx.close();
    }
  });

  test("edge function: admin em AAL1 é recusado (mfa_requerido)", async () => {
    await setChave("true");
    await apagarFatores(adminId!);
    const { session } = await sessaoDe(EMAIL_ADMIN, ESC);
    const r = await chamarFn("redefinir-2fa", session.access_token, { usuario_id: advId });
    expect(r.status, "AAL1 recusada na function").toBe(403);
    const corpo = await r.json();
    expect(corpo.code).toBe("mfa_requerido");
  });

  test("redefinir 2FA: admin apaga o fator de outra pessoa; não-admin é recusado", async () => {
    // Chave desligada: o admin pode chamar a function em AAL1 (o foco aqui é a
    // ação de redefinir, não a trava — que o teste acima já cobre).
    await setChave("false");

    // dá um fator ao advogado (limpa antes: testes anteriores podem ter deixado um)
    await apagarFatores(advId!);
    const { sb: sbAdv } = await sessaoDe(EMAIL_ADV, ESC);
    const enroll = await sbAdv.auth.mfa.enroll({ factorType: "totp", friendlyName: "e2e-reset" });
    expect(enroll.error, enroll.error?.message).toBeNull();
    const ch = await sbAdv.auth.mfa.challenge({ factorId: enroll.data!.id });
    await sbAdv.auth.mfa.verify({ factorId: enroll.data!.id, challengeId: ch.data!.id, code: await codigoNovo(enroll.data!.totp.secret) });
    const antes = await admin.auth.admin.mfa.listFactors({ userId: advId! });
    expect((antes.data?.factors ?? []).filter((f) => f.status === "verified").length).toBeGreaterThan(0);

    // admin redefine
    const { session: sAdmin } = await sessaoDe(EMAIL_ADMIN, ESC);
    const r = await chamarFn("redefinir-2fa", sAdmin.access_token, { usuario_id: advId });
    expect(r.status, await r.text()).toBe(200);
    const depois = await admin.auth.admin.mfa.listFactors({ userId: advId! });
    expect((depois.data?.factors ?? []).length).toBe(0);

    // trilha: a ação ficou registrada
    const { data: trilha } = await admin.from("auditoria").select("acao")
      .eq("acao", "membro.2fa_redefinido").eq("recurso_id", advId!).limit(1);
    expect((trilha ?? []).length, "redefinição auditada").toBeGreaterThan(0);

    // não-admin (o advogado) é recusado
    const { session: sAdv } = await sessaoDe(EMAIL_ADV, ESC);
    const r2 = await chamarFn("redefinir-2fa", sAdv.access_token, { usuario_id: adminId });
    expect(r2.status, "não-admin recusado").toBe(403);
  });
});
