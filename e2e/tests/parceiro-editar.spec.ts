// E2E do #355: a ação de editar parceiro em /parceiros se acha.
//
// Antes era um lápis sem rótulo no fim da linha da tabela (ou do rodapé do
// cartão) e, em tela estreita, podia ficar fora da área visível — a Naira não
// achava onde pôr um e-mail em cópia. Agora é um botão "Editar" com texto,
// primeiro das ações, que não depende de rolar a tabela para o lado.
//
// Quem pode editar não mudou: só admin (gate `isAdmin` na tela e `admin: true`
// na function `update-parceiro`, #403).
//
// O fluxo que grava (AC-5) só roda no banco local e devolve os e-mails em cópia
// do `e2e+parceiro` como estavam.

import { test, expect, type Page } from "@playwright/test";
import { STORAGE_ADMIN, STORAGE_INTERNO } from "../auth.setup";
import { ENV } from "../env";
import { adminClient } from "../supabase-admin";
import { contaPadrao, idDe, limpezaLocal } from "../rbac";

const admin = adminClient();
const PARCEIRO = contaPadrao("parceiro");
const COPIA = "copia-e2e@exemplo.com";

async function abrirParceiros(page: Page) {
  await page.goto("/parceiros");
  await expect(page.getByRole("tab", { name: /Ativos/ }).first()).toBeVisible();
}

const linhaDo = (page: Page, email: string) => page.locator("tbody tr").filter({ hasText: email });
const campoNome = (page: Page) => page.getByRole("dialog").getByPlaceholder("Nome do advogado parceiro");
const campoCopia = (page: Page) =>
  page.getByRole("dialog").getByPlaceholder("secretaria@escritorio.com, socio@escritorio.com");

test.describe("editar parceiro — admin (#355)", () => {
  test.use({ storageState: STORAGE_ADMIN });

  test("AC-1: tela larga, cada linha tem o botão com o texto 'Editar'", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await abrirParceiros(page);
    const linhas = page.locator("tbody tr");
    await expect(linhas.first()).toBeVisible();
    const botao = linhas.first().getByRole("button", { name: "Editar" });
    await expect(botao).toBeVisible();
    await expect(botao).toContainText("Editar");
    // toda linha, não só a primeira
    const total = await linhas.count();
    await expect(page.locator("tbody tr").getByRole("button", { name: "Editar", exact: true })).toHaveCount(total);
  });

  test("AC-2: tela 1280, o 'Editar' da primeira linha aparece sem rolar a tabela", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await abrirParceiros(page);
    const botao = page.locator("tbody tr").first().getByRole("button", { name: "Editar" });
    await expect(botao).toBeInViewport();
    // e a tabela não ficou mais larga que a caixa dela
    const transborda = await page
      .locator("table")
      .first()
      .evaluate((t) => {
        const caixa = t.parentElement!;
        return caixa.scrollWidth > caixa.clientWidth;
      });
    expect(transborda).toBe(false);
  });

  test("AC-3: tela estreita, o rodapé do cartão tem 'Editar' visível", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await abrirParceiros(page);
    const cartao = page.locator("[data-parceiro-card]").first();
    await cartao.scrollIntoViewIfNeeded();
    const botao = cartao.getByRole("button", { name: "Editar" });
    await expect(botao).toBeVisible();
    await expect(botao).toContainText("Editar");
    await expect(botao).toBeInViewport();
  });

  test("AC-4: 'Editar' abre o diálogo com os dados daquele parceiro", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await abrirParceiros(page);
    const linha = linhaDo(page, PARCEIRO);
    await expect(linha).toHaveCount(1);
    await linha.getByRole("button", { name: "Editar" }).click();
    await expect(page.getByRole("dialog", { name: "Editar parceiro" })).toBeVisible();
    await expect(campoNome(page)).toHaveValue("[E2E] Parceiro");
  });
});

test.describe.serial("editar parceiro — e-mail em cópia persiste (#355, local)", () => {
  test.use({ storageState: STORAGE_ADMIN });

  let ID = "";
  let copiaAntes: string[] | null = null;

  test.beforeAll(async () => {
    test.skip(!ENV.local, "grava no parceiro: só no banco local");
    ID = await idDe(PARCEIRO);
    const { data, error } = await admin.from("usuarios").select("emails_copia").eq("id", ID).single();
    if (error) throw new Error(`emails_copia: ${error.message}`);
    copiaAntes = (data as { emails_copia: string[] | null }).emails_copia;
  });

  test.afterAll(
    limpezaLocal(async () => {
      if (!ID) return;
      await admin.from("usuarios").update({ emails_copia: copiaAntes }).eq("id", ID);
    }),
  );

  test("AC-5: acrescenta um e-mail em cópia, salva e o valor volta ao reabrir", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await abrirParceiros(page);
    await linhaDo(page, PARCEIRO).getByRole("button", { name: "Editar" }).click();
    const campo = campoCopia(page);
    await expect(campo).toBeVisible();
    const atual = (await campo.inputValue()).trim();
    await campo.fill(atual ? `${atual}, ${COPIA}` : COPIA);
    await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByRole("dialog", { name: "Editar parceiro" })).toBeHidden();

    await page.reload();
    await expect(page.getByRole("tab", { name: /Ativos/ }).first()).toBeVisible();
    await linhaDo(page, PARCEIRO).getByRole("button", { name: "Editar" }).click();
    await expect(campoCopia(page)).toHaveValue(new RegExp(COPIA.replace(/[.+]/g, "\\$&")));
  });
});

test.describe("editar parceiro — interno sem admin (#355)", () => {
  test.use({ storageState: STORAGE_INTERNO });

  test("AC-6: quem não é admin não vê 'Editar'", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/parceiros");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: "Editar" })).toHaveCount(0);
  });
});
