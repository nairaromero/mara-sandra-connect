// E2E: "Cobrar" um documento pedido ao cliente.
//  - RPC cobrar_documento_cliente: registra andamento VISÍVEL ao cliente, marca
//    lembretes_enviados (1 por dia) e recusa a 2ª cobrança no mesmo dia (MSC08).
//  - O card da atividade mostra "Cobrar por e-mail" sem precisar abrir a tarefa.
// O e-mail em si sai pelo notify-coleta-cliente (fire-and-forget) — a régua do
// texto é e2e/unit/coleta-cliente-email.test.ts.

import { test, expect } from "@playwright/test";
import { STORAGE_ADMIN } from "../auth.setup";
import { ENV } from "../env";
import { adminClient, cleanupE2E, seedClienteCaso, escritorioE2E } from "../supabase-admin";
import { clienteComo, contaPadrao } from "../rbac";

test.use({ storageState: STORAGE_ADMIN });

const admin = adminClient();

let casoId: string;
let adminId: string;
let escritorioId: string;
let clienteNome: string;
let solicId: string;

test.beforeAll(async () => {
  const { data: a } = await admin.from("usuarios").select("id").eq("email", ENV.adminEmail).single();
  if (!a) throw new Error(`admin de teste não encontrado: ${ENV.adminEmail}`);
  adminId = a.id as string;

  ({ casoId } = await seedClienteCaso(admin, { sufixo: `Cobrar ${Date.now()}` }));
  // O guard da migration 21 zera visivel_cliente se o caso estiver sem contato.
  await admin.from("casos").update({ contato_cliente: true }).eq("id", casoId);
  const { data: caso } = await admin
    .from("casos")
    .select("escritorio_id, clientes:cliente_id(nome)")
    .eq("id", casoId)
    .single();
  escritorioId = (caso?.escritorio_id as string) ?? (await escritorioE2E(admin))!;
  clienteNome = (caso as unknown as { clientes: { nome: string } | null })?.clientes?.nome ?? "";

  const { data: s, error } = await admin
    .from("solicitacoes_documento")
    .insert({
      caso_id: casoId,
      tipo: "comprovante_residencia",
      descricao: "[E2E] pedido ao cliente",
      status: "pendente",
      origem: "externa",
      solicitado_por: adminId,
      responsavel_id: adminId,
      visivel_cliente: true,
    })
    .select("id, visivel_cliente")
    .single();
  if (error) throw new Error(`seed pedido ao cliente: ${error.message}`);
  if (!(s as { visivel_cliente: boolean }).visivel_cliente) throw new Error("guard zerou visivel_cliente — caso sem contato?");
  solicId = (s as { id: string }).id;
});

test.afterAll(async () => {
  await cleanupE2E(admin);
});

test("cobrar registra andamento visível + marca 1/dia; repetir no mesmo dia é recusado", async () => {
  const sess = await clienteComo(contaPadrao("admin"), escritorioId);

  const r1 = await sess.rpc("cobrar_documento_cliente", { p_solicitacao_id: solicId });
  expect(r1.error?.message, r1.error?.message).toBeFalsy();

  // Andamento visível ao cliente, marcado como cobrança.
  const { data: ands } = await admin
    .from("andamentos")
    .select("titulo, visivel_cliente, metadata")
    .eq("caso_id", casoId);
  const cob = (ands ?? []).find((a) => (a.metadata as { cobranca_documento?: boolean })?.cobranca_documento);
  expect(cob, "andamento de cobrança não foi criado").toBeTruthy();
  expect(cob!.visivel_cliente).toBe(true);
  expect(cob!.titulo as string).toContain("Cobrança de documento");

  // lembretes_enviados ganhou a marca do dia.
  const { data: sol } = await admin
    .from("solicitacoes_documento")
    .select("lembretes_enviados")
    .eq("id", solicId)
    .single();
  expect(
    (sol!.lembretes_enviados as string[]).some((k) => String(k).startsWith("cobranca:")),
    "lembretes_enviados não marcou a cobrança",
  ).toBe(true);

  // Uma por dia: a segunda cobrança hoje é recusada (MSC08).
  const r2 = await sess.rpc("cobrar_documento_cliente", { p_solicitacao_id: solicId });
  expect(r2.error, "segunda cobrança no mesmo dia deveria falhar").toBeTruthy();
});

test("card da atividade mostra 'Cobrar por e-mail' sem abrir a tarefa", async ({ page }) => {
  // Aba "Atividades" do caso: o TarefaCard traz as ações do pedido no próprio
  // card — conferir/requerer/cancelar/cobrar sem abrir a tarefa.
  await page.goto(`/casos/${casoId}`);
  await page.getByRole("tab", { name: /Atividades/i }).click();
  await expect(page.getByText("Acompanhar documento do cliente", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Cobrar por e-mail/i }).first()).toBeVisible();
});
