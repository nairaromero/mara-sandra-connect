// Lembrete por e-mail para cliente SÓ COM CONTATO (sem login no portal).
// Pedido da Naira (12/12): a opção vale sempre que houver CONTATO (e-mail), não
// só quando o cliente tem login no portal; e o lembrete vai para o e-mail de
// contato (clientes.email) quando não há login. Prova:
//  - get_lembrete_cliente_escritorio devolve tem_email=true p/ cliente só-contato;
//  - a preferência liga/desliga por cliente_id, sem login;
//  - lembretes_cliente_pendentes traz o cliente com o e-mail de CONTATO.
import { test, expect } from "@playwright/test";
import { STORAGE_ADMIN } from "../auth.setup";
import { adminClient, cleanupE2E, seedClienteCaso } from "../supabase-admin";
import { clienteComo, contaPadrao } from "../rbac";

test.use({ storageState: STORAGE_ADMIN });

const admin = adminClient();
const EMAIL_CONTATO = `e2e+lembrete-contato-${Date.now()}@exemplo.com`;

let casoId: string;
let clienteId: string;
let esc: string;

function linha<T extends { recebe?: boolean; tem_email?: boolean }>(data: unknown): T | undefined {
  return (Array.isArray(data) ? data[0] : data) as T | undefined;
}

test.beforeAll(async () => {
  const seed = await seedClienteCaso(admin, { sufixo: `Lembrete Contato ${Date.now()}` });
  casoId = seed.casoId;
  clienteId = seed.clienteId;
  const { data: caso } = await admin.from("casos").select("escritorio_id").eq("id", casoId).single();
  esc = caso!.escritorio_id as string;
  // Cliente SÓ COM CONTATO: tem e-mail de contato, mas NÃO tem usuario_id (login).
  await admin.from("clientes").update({ email: EMAIL_CONTATO }).eq("id", clienteId);
  // Contato ligado + módulo do portal ativo no escritório.
  await admin.from("casos").update({ contato_cliente: true }).eq("id", casoId);
  await admin.from("escritorio_integracoes").upsert(
    { escritorio_id: esc, tipo: "portal_cliente", ativo: true, config: {} },
    { onConflict: "escritorio_id,tipo" },
  );
});

test.afterAll(async () => {
  await admin.from("agenda_eventos").delete().eq("caso_id", casoId);
  await cleanupE2E(admin);
});

test("a opção de lembrete aparece para cliente só com contato (sem login)", async () => {
  const sess = await clienteComo(contaPadrao("admin"), esc);
  const { data, error } = await sess.rpc("get_lembrete_cliente_escritorio", { p_cliente_id: clienteId });
  expect(error, error?.message).toBeFalsy();
  const r = linha<{ tem_email: boolean; recebe: boolean }>(data);
  expect(r?.tem_email).toBe(true); // antes exigia login -> era false
  expect(r?.recebe).toBe(true); // opt-out: sem preferência = recebe
});

test("liga/desliga a preferência por cliente_id, sem login", async () => {
  const sess = await clienteComo(contaPadrao("admin"), esc);
  const off = await sess.rpc("set_lembrete_cliente_escritorio", { p_cliente_id: clienteId, p_receber: false });
  expect(off.error, off.error?.message).toBeFalsy();
  const g1 = await sess.rpc("get_lembrete_cliente_escritorio", { p_cliente_id: clienteId });
  expect(linha<{ recebe: boolean }>(g1.data)?.recebe).toBe(false);

  const on = await sess.rpc("set_lembrete_cliente_escritorio", { p_cliente_id: clienteId, p_receber: true });
  expect(on.error, on.error?.message).toBeFalsy();
  const g2 = await sess.rpc("get_lembrete_cliente_escritorio", { p_cliente_id: clienteId });
  expect(linha<{ recebe: boolean }>(g2.data)?.recebe).toBe(true);
});

test("lembretes_cliente_pendentes manda para o e-mail de CONTATO", async () => {
  const amanha = new Date(Date.now() + 24 * 3600_000);
  const fim = new Date(amanha.getTime() + 3600_000);
  const ev = await admin.from("agenda_eventos").insert({
    caso_id: casoId,
    escritorio_id: esc,
    tipo: "audiencia",
    titulo: "Audiência de teste (lembrete)",
    start_at: amanha.toISOString(),
    end_at: fim.toISOString(),
  });
  expect(ev.error, ev.error?.message).toBeFalsy();

  const { data, error } = await admin.rpc("lembretes_cliente_pendentes");
  expect(error, error?.message).toBeFalsy();
  const linhas = (data ?? []) as Array<{ cliente_id: string; email: string }>;
  const minha = linhas.find((l) => l.cliente_id === clienteId);
  expect(minha, "cliente só-com-contato deve entrar nos pendentes").toBeTruthy();
  expect(minha?.email).toBe(EMAIL_CONTATO); // e-mail de CONTATO (não há login)
});
