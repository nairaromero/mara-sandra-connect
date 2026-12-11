// E2E: editar o e-mail de um cliente COM acesso ao portal.
//  - Backend (trocar-login-cliente): troca o login (auth + usuarios + clientes),
//    audita cliente.email_login_alterado, e recusa e-mail já usado por outra conta.
//  - UI: ao mudar o "E-mail" abre o diálogo "novo login × secundário"; escolher
//    "secundário" grava clientes.email_secundario sem trocar o login.
// O login é usuarios.email (pra onde vão as notificações); clientes.email o espelha.

import { test, expect } from "@playwright/test";
import { STORAGE_ADMIN } from "../auth.setup";
import { ENV } from "../env";
import { adminClient, cleanupE2E, seedClienteCaso } from "../supabase-admin";
import { clienteComo, contaPadrao, ultimaLinhaDaTrilha } from "../rbac";

test.use({ storageState: STORAGE_ADMIN });

const admin = adminClient();
const uidsCriados: string[] = [];

interface Cenario {
  casoId: string;
  clienteId: string;
  esc: string;
  uid: string;
  email0: string;
}

async function criarComAcesso(sufixo: string): Promise<Cenario> {
  const { casoId } = await seedClienteCaso(admin, { sufixo });
  const { data: caso } = await admin.from("casos").select("escritorio_id, cliente_id").eq("id", casoId).single();
  const esc = caso!.escritorio_id as string;
  const clienteId = caso!.cliente_id as string;
  // módulo portal ligado (a function exige)
  await admin.from("escritorio_integracoes").upsert(
    { escritorio_id: esc, tipo: "portal_cliente", ativo: true, config: {} },
    { onConflict: "escritorio_id,tipo" },
  );
  // dá acesso: auth user + usuarios(cliente) + liga clientes.usuario_id
  const email0 = `e2e+el-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@marasandraconnect.com`;
  const { data: u, error } = await admin.auth.admin.createUser({ email: email0, email_confirm: true });
  if (error) throw new Error("createUser: " + error.message);
  const uid = u.user.id;
  uidsCriados.push(uid);
  await admin.from("usuarios").upsert(
    { id: uid, email: email0, nome: "Cliente E-mail Login", tipo: "cliente", ativo: true, escritorio_origem_id: esc },
    { onConflict: "id" },
  );
  await admin.from("clientes").update({ usuario_id: uid, email: email0 }).eq("id", clienteId);
  return { casoId, clienteId, esc, uid, email0 };
}

let back: Cenario;
let ui: Cenario;

test.beforeAll(async () => {
  back = await criarComAcesso(`EmailLogin BE ${Date.now()}`);
  ui = await criarComAcesso(`EmailLogin UI ${Date.now()}`);
});

test.afterAll(async () => {
  for (const uid of uidsCriados) {
    await admin.auth.admin.deleteUser(uid).catch(() => {});
  }
  await cleanupE2E(admin);
});

test("troca o login (auth + usuarios + clientes) e audita", async () => {
  const sess = await clienteComo(contaPadrao("admin"), back.esc);
  const novo = `e2e+el-novo-${Date.now()}@marasandraconnect.com`;
  const r = await sess.functions.invoke("trocar-login-cliente", {
    body: { cliente_id: back.clienteId, novo_email: novo },
  });
  expect(r.error, r.error?.message).toBeFalsy();
  expect((r.data as { ok?: boolean })?.ok).toBe(true);

  const { data: au } = await admin.auth.admin.getUserById(back.uid);
  expect(au.user?.email).toBe(novo);
  const { data: us } = await admin.from("usuarios").select("email").eq("id", back.uid).single();
  expect(us!.email).toBe(novo);
  const { data: cl } = await admin.from("clientes").select("email").eq("id", back.clienteId).single();
  expect(cl!.email).toBe(novo);

  const trilha = await ultimaLinhaDaTrilha(back.esc, "cliente.email_login_alterado");
  expect(trilha?.recurso_id).toBe(back.clienteId);
  expect((trilha?.detalhes as { para?: string })?.para).toBe(novo);
});

test("recusa e-mail já usado por outra conta", async () => {
  const sess = await clienteComo(contaPadrao("admin"), back.esc);
  // o e-mail do admin já é de outra conta → 409
  const r = await sess.functions.invoke("trocar-login-cliente", {
    body: { cliente_id: back.clienteId, novo_email: ENV.adminEmail },
  });
  expect(r.error, "deveria recusar e-mail já em uso").toBeTruthy();
});

test("editar o e-mail abre o diálogo; 'secundário' grava sem trocar o login", async ({ page }) => {
  await page.goto(`/casos/${ui.casoId}`);
  await page.getByRole("button", { name: "Editar", exact: true }).first().click();

  const dialog = page.getByRole("dialog");
  const emailInput = dialog.locator('input[type="email"]').first();
  await expect(emailInput).toHaveValue(ui.email0); // prefill = login

  const novoSec = `e2e+sec-${Date.now()}@exemplo.com`;
  await emailInput.fill(novoSec);
  await page.getByRole("button", { name: "Salvar", exact: true }).click();

  // Abre o diálogo de decisão.
  await expect(page.getByText(/novo login do cliente/i)).toBeVisible();
  await page.getByRole("button", { name: /secundário/i }).click();

  // Grava o secundário e NÃO troca o login (clientes.email continua o email0).
  await expect
    .poll(async () => {
      const { data } = await admin
        .from("clientes")
        .select("email, email_secundario")
        .eq("id", ui.clienteId)
        .single();
      return data;
    })
    .toMatchObject({ email: ui.email0, email_secundario: novoSec });
});
