// E2E: perícia não se exclui sem dizer por quê — o mesmo de excluir tarefa.
//
// Naira, 30/11/2026: "Não se pode excluir perícia sem justificativa", tanto
// pelo box da perícia dentro do cliente quanto direto na agenda. Os dois
// abrem o mesmo formulário; aqui se prova pelo caso. As tarefas abertas
// ligadas à perícia saem junto, com o mesmo motivo.

import { test, expect } from "@playwright/test";
import { STORAGE_INTERNO } from "../auth.setup";
import { adminClient, cleanupE2E, seedClienteCaso } from "../supabase-admin";
import { abrirAtividadesDoCaso } from "../tarefas";

test.use({ storageState: STORAGE_INTERNO });

const admin = adminClient();
let casoId: string;
let eventoId: string;
let tituloEvento: string;
let tituloTarefa: string;

test.beforeAll(async () => {
  const sufixo = Date.now();
  ({ casoId } = await seedClienteCaso(admin, { sufixo: `Excluir perícia ${sufixo}` }));
  const jud = await admin
    .from("processos_judiciais")
    .insert({ caso_id: casoId, numero_processo: `E2E-JUD-${sufixo}` })
    .select("id")
    .single();
  if (jud.error) throw new Error(jud.error.message);

  const quando = new Date(Date.now() + 20 * 86400_000);
  quando.setUTCHours(14, 0, 0, 0);
  tituloEvento = `[E2E] Perícia a excluir ${sufixo}`;
  const ev = await admin
    .from("agenda_eventos")
    .insert({
      caso_id: casoId,
      processo_judicial_id: jud.data.id,
      tipo: "pericia",
      titulo: tituloEvento,
      start_at: quando.toISOString(),
      end_at: new Date(quando.getTime() + 3600_000).toISOString(),
    })
    .select("id")
    .single();
  if (ev.error) throw new Error(ev.error.message);
  eventoId = ev.data.id;

  tituloTarefa = `[E2E] Confirmar comparecimento ${sufixo}`;
  const t = await admin.from("tarefas").insert({
    caso_id: casoId,
    processo_judicial_id: jud.data.id,
    tipo: "contato_cliente",
    status: "a_fazer",
    prioridade: 2,
    origem: "manual",
    titulo: tituloTarefa,
    metadata: { confirmar_comparecimento: true, pericia_em: quando.toISOString(), evento_id: eventoId },
  });
  if (t.error) throw new Error(t.error.message);
});

test.afterAll(async () => {
  await cleanupE2E(admin);
});

test("excluir a perícia pede o motivo e leva junto a tarefa dela", async ({ page }) => {
  await abrirAtividadesDoCaso(page, casoId);
  await page.getByText(tituloEvento, { exact: true }).click();
  const painel = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("heading", { name: "Editar agendamento" }) });
  await expect(painel).toBeVisible({ timeout: 20_000 });
  await painel.getByRole("button", { name: "Excluir", exact: true }).click();

  const dlg = page.getByRole("dialog").filter({ hasText: "Excluir perícia" });
  await expect(dlg.getByLabel(/Motivo da exclusão/)).toBeVisible();
  // Sem motivo, não exclui.
  await dlg.getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(dlg.getByText("Escreva antes de continuar.")).toBeVisible();
  expect((await admin.from("agenda_eventos").select("id").eq("id", eventoId)).data).toHaveLength(1);

  await dlg.getByLabel(/Motivo da exclusão/).fill("Agendada em duplicidade");
  await dlg.getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(page.getByText(/Evento excluído\. 1 tarefa dele foi excluída junto/)).toBeVisible({
    timeout: 20_000,
  });

  // Sumiram a perícia e a tarefa; ficou o rastro, com o motivo.
  await expect(page.getByText(tituloEvento, { exact: true })).toHaveCount(0);
  // (o título da tarefa segue na tela, dentro do andamento "Tarefa excluída:
  // …" — por isso a conferência dela é no banco)
  expect(
    (await admin.from("tarefas").select("id").eq("caso_id", casoId).eq("titulo", tituloTarefa)).data,
  ).toHaveLength(0);
  expect((await admin.from("agenda_eventos").select("id").eq("id", eventoId)).data).toHaveLength(0);
  const { data: ands, error } = await admin
    .from("andamentos")
    .select("titulo, descricao, visivel_parceiro")
    .eq("caso_id", casoId)
    .eq("metadata->>evento_id", eventoId);
  if (error) throw error;
  expect(ands).toHaveLength(1);
  expect(ands![0].titulo).toContain("Perícia excluída da agenda");
  expect(ands![0].descricao).toContain("Motivo: Agendada em duplicidade");
  expect(ands![0].visivel_parceiro).toBe(false);
  // O andamento da exclusão diz "Estava marcada para…": isso não é um
  // agendamento, e não pode abrir tarefa de aviso de perícia.
  const { data: avisos } = await admin
    .from("tarefas")
    .select("id")
    .eq("caso_id", casoId)
    .like("origem_ref", "andamento:%");
  expect(avisos).toHaveLength(0);
  const { data: log } = await admin
    .from("tarefas_excluidas")
    .select("motivo")
    .eq("caso_id", casoId)
    .eq("titulo", tituloTarefa);
  expect(log![0].motivo).toContain("Agendada em duplicidade");
});
