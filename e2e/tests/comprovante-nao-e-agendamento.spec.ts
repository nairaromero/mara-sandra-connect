// E2E: arquivo que não é comprovante de agendamento não preenche nada.
//
// Naira, 30/11/2026: anexou a nota de uma balança de caminhões no campo
// "Comprovante do agendamento" e a tela disse "lido", com data e endereço da
// nota nos campos. A resposta da IA é simulada (a function real gasta chave e
// depende do que ela responder); o que se prova é o que a TELA faz com ela.

import { test, expect, type Page } from "@playwright/test";
import { STORAGE_INTERNO } from "../auth.setup";
import { adminClient, cleanupE2E, seedClienteCaso } from "../supabase-admin";
import { abrirNovaTarefaNoCaso } from "../tarefas";

test.use({ storageState: STORAGE_INTERNO });

const admin = adminClient();
let casoId: string;
let nomeCliente: string;

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");

test.beforeAll(async () => {
  const sufixo = `Comprovante ${Date.now()}`;
  nomeCliente = `[E2E] ${sufixo}`;
  ({ casoId } = await seedClienteCaso(admin, { sufixo }));
});

test.afterAll(async () => {
  await cleanupE2E(admin);
});

async function simularLeitura(page: Page, campos: Record<string, unknown>) {
  await page.route("**/functions/v1/extrair-agendamento-pericia", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ campos }),
    }),
  );
}

async function abrirPericia(page: Page) {
  await abrirNovaTarefaNoCaso(page, casoId);
  await page.getByRole("combobox").filter({ hasText: "Escolha um template" }).click();
  await page.getByRole("option", { name: /Perícia INSS/ }).click();
  await expect(page.locator("#t-comprovante")).toBeVisible({ timeout: 15_000 });
}

test("nota de balança no lugar do comprovante: avisa e não preenche", async ({ page }) => {
  // O que a IA devolve para o documento do caso real: achou data e endereço,
  // mas diz que não é agendamento.
  await simularLeitura(page, {
    eh_agendamento: false,
    data: "2026-11-29",
    hora: "14:12",
    local: "Transportadora Exemplo S.A.",
    endereco: "Avenida Industrial, 1000, Cidade Exemplo",
    protocolo: "NF-000123",
  });
  await abrirPericia(page);
  await page
    .locator("#t-comprovante")
    .setInputFiles({ name: "nota-da-balanca.pdf", mimeType: "application/pdf", buffer: PDF });

  await expect(page.getByText("Não é um comprovante de agendamento", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Nada foi preenchido/)).toBeVisible();
  // Não diz "lido", e nada da nota foi parar no formulário.
  await expect(page.getByText(/lido — data, local/)).toHaveCount(0);
  await expect(page.getByText("Comprovante lido")).toHaveCount(0);
  // E o campo não fica com o nome do arquivo recusado, como se estivesse anexado.
  await expect(page.locator("#t-comprovante")).toHaveValue("");
  const html = await page.getByRole("dialog").innerHTML();
  expect(html).not.toContain("Transportadora Exemplo");
  expect(html).not.toContain("Avenida Industrial");
});

test("leitura sem nada de agendamento também é recusada", async ({ page }) => {
  await simularLeitura(page, { data: null, hora: null, local: null, requerente: null });
  await abrirPericia(page);
  await page
    .locator("#t-comprovante")
    .setInputFiles({ name: "qualquer.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(page.getByText("Não é um comprovante de agendamento", { exact: true })).toBeVisible({ timeout: 15_000 });
});

test("comprovante de verdade continua preenchendo", async ({ page }) => {
  const dia = new Date(Date.now() + 20 * 86400_000).toISOString().slice(0, 10);
  await simularLeitura(page, {
    eh_agendamento: true,
    data: dia,
    hora: "10:53",
    local: "Agência da Previdência Social Cabreúva",
    endereco: "Rua das Flores, 100, Cabreúva/SP",
    protocolo: "123456789",
    servico: "Perícia médica",
    requerente: nomeCliente,
  });
  await abrirPericia(page);
  await page
    .locator("#t-comprovante")
    .setInputFiles({ name: "comprovante.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(page.getByText(/lido — data, local/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Não é um comprovante de agendamento", { exact: true })).toHaveCount(0);

  // Anexou por engano: dá para tirar antes de salvar (Naira, 30/11/2026 — o
  // campo não tinha como remover, e o arquivo ia para os Documentos do caso).
  const anexado = page.locator("[data-comprovante-anexado]");
  await expect(anexado).toContainText("comprovante.pdf");
  await page.getByRole("button", { name: "Remover comprovante.pdf" }).click();
  await expect(page.getByText(/Comprovante removido/)).toBeVisible();
  await expect(anexado).toHaveCount(0);
  await expect(page.getByText(/lido — data, local/)).toHaveCount(0);
  await expect(page.locator("#t-comprovante")).toHaveValue("");
});
