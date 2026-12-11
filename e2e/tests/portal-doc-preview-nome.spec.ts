// E2E do lote: nome do documento + visão geral + preview.
//  - C: documento enviado para ATENDER um pedido é salvo com o nome do que foi
//       solicitado (documento_tipo_label), não o nome cru do arquivo; envio
//       espontâneo mantém o nome.
//  - A: a Visão geral mostra o LOGIN do portal (usuarios.email), não clientes.email.
//  - B: o olhinho do envio abre um MODAL (não uma aba nova).

import { test, expect } from "@playwright/test";
import { STORAGE_ADMIN } from "../auth.setup";
import { ENV } from "../env";
import { adminClient, cleanupE2E, seedClienteCaso } from "../supabase-admin";
import { clienteComo } from "../rbac";

test.use({ storageState: STORAGE_ADMIN });

const admin = adminClient();
const uidsCriados: string[] = [];

let casoId: string;
let clienteId: string;
let esc: string;
let clienteEmail: string; // login do portal
let solicId: string;
let rotulo: string; // documento_tipo_label('comprovante_residencia')

test.beforeAll(async () => {
  ({ casoId } = await seedClienteCaso(admin, { sufixo: `DocPreview ${Date.now()}` }));
  const { data: caso } = await admin.from("casos").select("escritorio_id, cliente_id").eq("id", casoId).single();
  esc = caso!.escritorio_id as string;
  clienteId = caso!.cliente_id as string;
  await admin.from("casos").update({ contato_cliente: true }).eq("id", casoId);
  await admin.from("escritorio_integracoes").upsert(
    { escritorio_id: esc, tipo: "portal_cliente", ativo: true, config: {} },
    { onConflict: "escritorio_id,tipo" },
  );
  // Cliente COM acesso: login = clienteEmail; clientes.email fica DIFERENTE
  // (contato antigo) de propósito, para provar que a Visão geral mostra o login.
  clienteEmail = `e2e+docprev-${Date.now()}@marasandraconnect.com`;
  const { data: u, error } = await admin.auth.admin.createUser({ email: clienteEmail, email_confirm: true, password: ENV.internoPassword });
  if (error) throw new Error("createUser: " + error.message);
  uidsCriados.push(u.user.id);
  await admin.from("usuarios").upsert(
    { id: u.user.id, email: clienteEmail, nome: "Cliente Doc Preview", tipo: "cliente", ativo: true, escritorio_origem_id: esc },
    { onConflict: "id" },
  );
  await admin.from("clientes").update({ usuario_id: u.user.id, email: "contato-antigo@exemplo.com" }).eq("id", clienteId);
  // Pedido de Comprovante de residência, visível ao cliente.
  const { data: s } = await admin.from("solicitacoes_documento").insert({
    caso_id: casoId, escritorio_id: esc, tipo: "comprovante_residencia",
    origem: "externa", status: "pendente", visivel_cliente: true, descricao: "[E2E] pedido",
  }).select("id").single();
  solicId = s!.id as string;
  const { data: lbl } = await admin.rpc("documento_tipo_label", { p_tipo: "comprovante_residencia" });
  rotulo = lbl as string;

  // O cliente envia o documento para o pedido (nome cru de scanner).
  const sbCliente = await clienteComo(clienteEmail, esc);
  // NÃO subimos o arquivo real: a trigger trg_upload_link_fecha_solicitacao
  // marcaria a solicitação como atendida (fecharia a tarefa do pedido). No portal
  // o arquivo sobe ANTES do doc, então não dispara; aqui o preview é stubado.
  const up = await sbCliente.rpc("cliente_enviar_documento", {
    p_caso_id: casoId,
    p_storage_path: `${casoId}/CamScanner 04-12-2026 10.37.pdf`,
    p_nome: "CamScanner 04-12-2026 10.37.pdf",
    p_tipo: "comprovante_residencia",
    p_solicitacao_id: solicId,
  });
  if (up.error) throw new Error("cliente_enviar_documento: " + up.error.message);
});

test.afterAll(async () => {
  for (const uid of uidsCriados) await admin.auth.admin.deleteUser(uid).catch(() => {});
  await cleanupE2E(admin);
});

test("C: documento do pedido é salvo com o nome do que foi solicitado (não o do arquivo)", async () => {
  const { data: doc } = await admin
    .from("documentos").select("nome_arquivo, tipo, solicitacao_id")
    .eq("solicitacao_id", solicId).single();
  expect(doc!.nome_arquivo).toBe(`${rotulo}.pdf`); // "Comprovante de residência.pdf"
  expect(doc!.nome_arquivo).not.toContain("CamScanner");
});

test("C: envio espontâneo (sem pedido) mantém o nome original", async () => {
  const sbCliente = await clienteComo(clienteEmail, esc);
  const up = await sbCliente.rpc("cliente_enviar_documento", {
    p_caso_id: casoId,
    p_storage_path: `${casoId}/foto do RG.jpg`,
    p_nome: "foto do RG.jpg",
    p_tipo: "outro",
    p_solicitacao_id: null,
  });
  expect(up.error, up.error?.message).toBeFalsy();
  const { data: doc } = await admin.from("documentos").select("nome_arquivo").eq("id", up.data as string).single();
  expect(doc!.nome_arquivo).toBe("foto do RG.jpg");
});

test("A: a Visão geral mostra o login do portal, não o contato antigo", async ({ page }) => {
  await page.goto(`/casos/${casoId}`);
  // Dados do cliente (aba Visão geral, default) — o "E-mail" é o login.
  await expect(page.getByText(clienteEmail, { exact: false }).first()).toBeVisible();
  await expect(page.getByText("contato-antigo@exemplo.com")).toHaveCount(0);
});

test("B: o olhinho do envio abre o documento num modal (não em aba nova)", async ({ page }) => {
  // O que importa aqui é o FRONT (abre modal, não aba). A assinatura da URL do
  // storage é stubada para o teste não depender de RLS/arquivo real.
  await page.route("**/storage/v1/object/sign/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ signedURL: "/object/sign/documentos/fake?token=e2e" }),
    }),
  );
  await page.goto(`/casos/${casoId}`);
  await page.getByRole("tab", { name: /Atividades/i }).click();
  await expect(page.getByText("Acompanhar documento do cliente", { exact: false }).first()).toBeVisible();
  // o olhinho existe no envio
  await expect(page.getByRole("button", { name: "Ver documento" }).first()).toBeVisible();
  // abre o preview do documento certo (nome do pedido, único na tela)
  await page.getByRole("button", { name: `${rotulo}.pdf`, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(`${rotulo}.pdf`)).toBeVisible();
});
