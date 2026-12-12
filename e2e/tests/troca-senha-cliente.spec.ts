// Troca da senha do Meu INSS pedida DIRETO AO CLIENTE (sem o parceiro).
// Pedido da Naira (12/12): equipe pede → cliente digita a nova senha LOGADO no
// portal → grava criptografada, cumpre o pedido e audita. Prova:
//  - pedir_troca_senha_cliente cria pedido visível ao cliente, SEM tarefa de doc;
//  - cliente_definir_senha_meu_inss grava (ramo cliente) e cumpre;
//  - quem não é o cliente dono é recusado (42501).
import { test, expect } from "@playwright/test";
import { STORAGE_ADMIN } from "../auth.setup";
import { ENV } from "../env";
import { adminClient, cleanupE2E, seedClienteCaso } from "../supabase-admin";
import { clienteComo, contaPadrao } from "../rbac";

test.use({ storageState: STORAGE_ADMIN });

const admin = adminClient();
const uids: string[] = [];
const clienteEmail = `e2e+senha-cli-${Date.now()}@marasandraconnect.com`;

let casoId: string;
let clienteId: string;
let esc: string;
let solicId: string;

test.beforeAll(async () => {
  const seed = await seedClienteCaso(admin, { sufixo: `Troca Senha Cliente ${Date.now()}` });
  casoId = seed.casoId;
  clienteId = seed.clienteId;
  const { data: caso } = await admin.from("casos").select("escritorio_id").eq("id", casoId).single();
  esc = caso!.escritorio_id as string;
  await admin.from("escritorio_integracoes").upsert(
    { escritorio_id: esc, tipo: "portal_cliente", ativo: true, config: {} },
    { onConflict: "escritorio_id,tipo" },
  );
  await admin.from("casos").update({ contato_cliente: true }).eq("id", casoId);
  // Dá login no portal ao cliente (auth user + usuarios(cliente) + liga usuario_id).
  const { data: u, error } = await admin.auth.admin.createUser({
    email: clienteEmail, password: ENV.internoPassword, email_confirm: true,
  });
  if (error) throw new Error("createUser: " + error.message);
  uids.push(u.user.id);
  await admin.from("usuarios").upsert(
    { id: u.user.id, email: clienteEmail, nome: "Cliente Senha Teste", tipo: "cliente", ativo: true, escritorio_origem_id: esc },
    { onConflict: "id" },
  );
  await admin.from("clientes").update({ usuario_id: u.user.id }).eq("id", clienteId);
});

test.afterAll(async () => {
  for (const uid of uids) await admin.auth.admin.deleteUser(uid).catch(() => {});
  await cleanupE2E(admin);
});

test("equipe pede a troca direto ao cliente (visível ao cliente, sem tarefa de documento)", async () => {
  const sess = await clienteComo(contaPadrao("admin"), esc);
  const r = await sess.rpc("pedir_troca_senha_cliente", { p_caso_id: casoId, p_prazo_at: null, p_motivo: "teste" });
  expect(r.error, r.error?.message).toBeFalsy();
  solicId = (r.data as { id: string }).id;

  const { data: s } = await admin
    .from("solicitacoes_documento")
    .select("tipo, visivel_cliente, origem, status")
    .eq("id", solicId)
    .single();
  expect(s!.tipo).toBe("senha_meu_inss");
  expect(s!.visivel_cliente).toBe(true);
  expect(s!.origem).toBe("interna");
  expect(s!.status).toBe("pendente");

  // Senha tem fluxo próprio → NÃO nasce a tarefa de "acompanhar documento".
  const { data: tarefas } = await admin
    .from("tarefas").select("id").eq("origem_ref", `solicitacao:${solicId}`);
  expect((tarefas ?? []).length).toBe(0);
});

test("o cliente define a nova senha logado; pedido é cumprido e auditado", async () => {
  const cli = await clienteComo(clienteEmail, esc);
  const r = await cli.rpc("cliente_definir_senha_meu_inss", { p_solicitacao_id: solicId, p_senha: "NovaSenha@123" });
  expect(r.error, r.error?.message).toBeFalsy();
  expect((r.data as { status: string }).status).toBe("atendido");

  const { data: c } = await admin.from("clientes").select("senha_meu_inss").eq("id", clienteId).single();
  expect(c!.senha_meu_inss, "senha deve ficar gravada (criptografada)").toBeTruthy();

  const { data: s } = await admin.from("solicitacoes_documento").select("status").eq("id", solicId).single();
  expect(s!.status).toBe("atendido");

  const { data: t } = await admin
    .from("tarefas").select("titulo").eq("caso_id", casoId).ilike("titulo", "%Senha do Meu INSS alterada%");
  expect((t ?? []).length, "tarefa de senha alterada p/ quem pediu").toBeGreaterThan(0);

  const { data: a } = await admin
    .from("acessos_senha_inss").select("acao, usuario_id").eq("cliente_id", clienteId).eq("usuario_id", uids[0]);
  expect((a ?? []).some((x) => x.acao === "escrita"), "auditoria de escrita pelo cliente").toBe(true);
});

test("quem não é o cliente dono não cumpre o pedido (gate)", async () => {
  const sess = await clienteComo(contaPadrao("admin"), esc);
  const r = await sess.rpc("cliente_definir_senha_meu_inss", { p_solicitacao_id: solicId, p_senha: "x" });
  expect(r.error, "deveria recusar quem não é o cliente dono").toBeTruthy();
});
