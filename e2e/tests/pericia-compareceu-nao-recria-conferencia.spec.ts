// E2E: confirmar o comparecimento DEPOIS de registrar o resultado não recria a
// conferência.
//
// Naira, 30/11/2026: viu o laudo antes de dar baixa no comparecimento. Clicou
// no laudo (a conferência concluiu), depois em "Compareceu" — e a tarefa de
// conferir o laudo nasceu de novo. O mesmo na perícia do INSS. O comparecimento
// só olhava conferência ABERTA para decidir se criava outra.

import { test, expect } from "@playwright/test";
import { STORAGE_INTERNO } from "../auth.setup";
import { adminClient, cleanupE2E, seedClienteCaso } from "../supabase-admin";
import { abrirAtividadesDoCaso } from "../tarefas";

test.use({ storageState: STORAGE_INTERNO });

const admin = adminClient();

test.afterAll(async () => {
  await cleanupE2E(admin);
});

for (const natureza of ["judicial", "administrativa"] as const) {
  test(`perícia ${natureza}: resultado registrado antes, "Compareceu" depois — a conferência não volta`, async ({
    page,
  }) => {
    const sufixo = `${natureza} ${Date.now()}`;
    const { casoId } = await seedClienteCaso(admin, { sufixo: `Ordem trocada ${sufixo}` });
    const proc =
      natureza === "judicial"
        ? await admin
            .from("processos_judiciais")
            .insert({ caso_id: casoId, numero_processo: `E2E-JUD-${Date.now()}` })
            .select("id")
            .single()
        : await admin
            .from("processos_admin")
            .insert({ caso_id: casoId, numero_requerimento: `E2E-REQ-${Date.now()}` })
            .select("id")
            .single();
    if (proc.error) throw new Error(proc.error.message);
    const vinculo =
      natureza === "judicial"
        ? { processo_judicial_id: proc.data.id }
        : { processo_admin_id: proc.data.id };

    const quando = new Date(Date.now() - 2 * 86400_000);
    quando.setUTCHours(13, 53, 0, 0);
    const template = natureza === "judicial" ? "pericia_judicial" : "pericia_parceiro";
    const tituloConfirmar = `[E2E] Confirmar comparecimento ${sufixo}`;
    const base = {
      caso_id: casoId,
      ...vinculo,
      tipo: "contato_cliente",
      prioridade: 2,
      origem: "manual",
    };
    const comum = { template_aplicado: template, ancora_prazo: "agenda", pericia_em: quando.toISOString() };
    const t = await admin.from("tarefas").insert([
      {
        ...base,
        status: "a_fazer",
        titulo: tituloConfirmar,
        metadata: { ...comum, confirmar_comparecimento: true },
      },
      {
        // A conferência JÁ concluída: o resultado/laudo foi registrado antes.
        ...base,
        status: "feito",
        completed_at: new Date().toISOString(),
        titulo: `[E2E] Conferir resultado ${sufixo}`,
        metadata: { ...comum, acompanhamento_pericia: true, resultado_em: new Date().toISOString() },
      },
    ]);
    if (t.error) throw new Error(`seed tarefas: ${t.error.message}`);

    await abrirAtividadesDoCaso(page, casoId);
    const card = page.locator("div.group").filter({ hasText: tituloConfirmar }).first();
    await card.getByRole("button", { name: "Compareceu", exact: true }).click();
    await expect(page.getByText(/Comparecimento registrado/)).toBeVisible({ timeout: 20_000 });

    const { data, error } = await admin
      .from("tarefas")
      .select("titulo, status")
      .eq("caso_id", casoId)
      .eq("metadata->>acompanhamento_pericia", "true");
    if (error) throw error;
    // Continua só a que já estava concluída: nenhuma conferência nova.
    expect(data).toHaveLength(1);
    expect(data![0].status).toBe("feito");
  });
}
