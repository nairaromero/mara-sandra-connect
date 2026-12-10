// E2E do #355: editar parceiro tem de estar à vista.
//
// Antes, a edição era um lápis sem rótulo no fim da linha (ou do rodapé do
// cartão) e, na largura mínima da tabela, ficava fora da tela. Agora é um botão
// "Editar" com texto, e a coluna de ações fica presa à direita.
//
// Quem vê continua sendo só o admin. O fluxo que grava (e-mail em cópia) é só
// do banco local e devolve o valor original no fim.

import { test, expect, type Page } from "@playwright/test";
import { STORAGE_ADMIN, STORAGE_INTERNO } from "../auth.setup";
import { ENV } from "../env";
import { adminClient } from "../supabase-admin";
import { contaPadrao, idDe, limpezaLocal } from "../rbac";

const admin = adminClient();
const PARCEIRO = contaPadrao("parceiro");
const COPIA = "e2e+copia-editar@marasandraconnect.com";

async function abrirParceiros(page: Page) {
  await page.goto("/parceiros?tab=ativos");
  await expect(page.getByText("Parceiros ativos")).toBeVisible({ timeout: 20_000 });
}

const linhaDaTabela = (page: Page) => page.locator("tbody tr").first();
const primeiroCartao = (page: Page) => page.locator("[data-parceiro-cartao]").first();

test.describe("admin: ação Editar visível", () => {
  test.use({ storageState: STORAGE_ADMIN });

  test.describe("tela larga (tabela)", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("AC-1: cada linha mostra o texto Editar", async ({ page }) => {
      await abrirParceiros(page);
      const editar = linhaDaTabela(page).getByRole("button", { name: "Editar", exact: true });
      await expect(editar).toBeVisible();
      expect(await editar.innerText()).toContain("Editar");
    });
  });

  test.describe("celular (cartões)", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("AC-2: o rodapé do cartão mostra o texto Editar", async ({ page }) => {
      await abrirParceiros(page);
      const editar = primeiroCartao(page).getByRole("button", { name: "Editar", exact: true });
      await expect(editar).toBeVisible();
      expect(await editar.innerText()).toContain("Editar");
    });
  });

  // 768 = breakpoint `md`, a menor largura em que a tabela aparece.
  for (const largura of [768, 390]) {
    test.describe(`AC-3: largura ${largura}px`, () => {
      test.use({ viewport: { width: largura, height: 844 } });

      test("Editar cabe na tela sem rolar para o lado", async ({ page }) => {
        await abrirParceiros(page);
        const alvo = largura >= 768 ? linhaDaTabela(page) : primeiroCartao(page);
        const editar = alvo.getByRole("button", { name: "Editar", exact: true });
        await expect(editar).toBeVisible();
        await expect(editar).toBeInViewport({ ratio: 1 });
        const caixa = await editar.boundingBox();
        expect(caixa).not.toBeNull();
        expect(caixa!.x).toBeGreaterThanOrEqual(0);
        expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(largura);
      });
    });
  }
});

test.describe.serial("admin: Editar abre o diálogo e salva", () => {
  test.use({ storageState: STORAGE_ADMIN, viewport: { width: 1280, height: 800 } });

  let parceiroId = "";
  let copiaOriginal: string[] = [];

  test.beforeAll(async () => {
    test.skip(!ENV.local, "grava no parceiro: só no banco local");
    parceiroId = await idDe(PARCEIRO);
    const { data, error } = await admin.from("usuarios").select("emails_copia").eq("id", parceiroId).single();
    if (error) throw new Error(`emails_copia do parceiro: ${error.message}`);
    copiaOriginal = (data?.emails_copia as string[] | null) ?? [];
  });

  test.afterAll(
    limpezaLocal(async () => {
      if (!parceiroId) return;
      const { error } = await admin.from("usuarios").update({ emails_copia: copiaOriginal }).eq("id", parceiroId);
      if (error) throw new Error(`devolver emails_copia: ${error.message}`);
    }),
  );

  const linhaDoParceiro = (page: Page) => page.locator("tbody tr").filter({ hasText: PARCEIRO });

  async function abrirEdicao(page: Page) {
    await linhaDoParceiro(page).getByRole("button", { name: "Editar", exact: true }).click();
    const dialogo = page.getByRole("dialog");
    await expect(dialogo).toBeVisible();
    return dialogo;
  }

  test("AC-4: Editar abre o diálogo com os dados do parceiro", async ({ page }) => {
    await abrirParceiros(page);
    const nome = (await linhaDoParceiro(page).locator("td").first().innerText()).trim();
    const dialogo = await abrirEdicao(page);
    await expect(dialogo.getByPlaceholder("Nome do advogado parceiro")).toHaveValue(nome);
    await expect(dialogo.getByPlaceholder("parceiro@exemplo.com")).toHaveValue(PARCEIRO);
  });

  test("AC-5: e-mail em cópia salvo aparece ao reabrir", async ({ page }) => {
    await abrirParceiros(page);
    let dialogo = await abrirEdicao(page);
    const campo = dialogo.getByPlaceholder("secretaria@escritorio.com, socio@escritorio.com");
    const atual = (await campo.inputValue()).trim();
    await campo.fill(atual ? `${atual}, ${COPIA}` : COPIA);
    await dialogo.getByRole("button", { name: /salvar/i }).click();
    await expect(dialogo).toBeHidden({ timeout: 20_000 });

    await page.reload();
    await expect(page.getByText("Parceiros ativos")).toBeVisible({ timeout: 20_000 });
    dialogo = await abrirEdicao(page);
    await expect(dialogo.getByPlaceholder("secretaria@escritorio.com, socio@escritorio.com")).toHaveValue(
      new RegExp(COPIA.replace(/[.+]/g, "\\$&")),
    );
  });
});

test.describe("interno sem admin", () => {
  test.use({ storageState: STORAGE_INTERNO, viewport: { width: 1280, height: 800 } });

  test("AC-6: não vê a ação Editar", async ({ page }) => {
    await page.goto("/parceiros?tab=ativos");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: "Editar", exact: true })).toHaveCount(0);
  });
});
