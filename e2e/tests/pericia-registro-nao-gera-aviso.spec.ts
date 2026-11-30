// E2E: registrar comparecimento e laudo NÃO cria tarefa de aviso de perícia.
//
// Naira, 30/11/2026, validando o PR #566: a cada clique ("Compareceu" e "Laudo
// favorável", os dois com justificativa por a perícia ainda não ter acontecido)
// nascia mais uma "Avisar o cliente da perícia". O gatilho que cria o aviso lê
// o texto do andamento, e o andamento que o próprio sistema escrevia dizia
// "antes da data marcada para a perícia" — fora o que a pessoa digita na
// justificativa. A justificativa daqui usa essas palavras de propósito.

import { test, expect } from "@playwright/test";
import { STORAGE_INTERNO } from "../auth.setup";
import { adminClient, cleanupE2E, seedClienteCaso } from "../supabase-admin";
import { abrirAtividadesDoCaso } from "../tarefas";

test.use({ storageState: STORAGE_INTERNO });

const admin = adminClient();
let casoId: string;
let tituloConfirmar: string;
let tituloConferir: string;

/** Tarefas de aviso do caso: a do cliente sem parceiro e a do parceiro. */
async function avisos() {
  const { data, error } = await admin
    .from("tarefas")
    .select("id, titulo, origem_ref")
    .eq("caso_id", casoId)
    .or("titulo.ilike.Avisar%,titulo.ilike.Enviar aviso%");
  if (error) throw error;
  return data!;
}

test.beforeAll(async () => {
  const sufixo = Date.now();
  ({ casoId } = await seedClienteCaso(admin, { sufixo: `Sem aviso repetido ${sufixo}` }));
  const jud = await admin
    .from("processos_judiciais")
    .insert({ caso_id: casoId, numero_processo: `E2E-JUD-${sufixo}` })
    .select("id")
    .single();
  if (jud.error) throw new Error(jud.error.message);
  const quando = new Date(Date.now() + 15 * 86400_000);
  quando.setUTCHours(18, 14, 0, 0);
  const ev = await admin
    .from("agenda_eventos")
    .insert({
      caso_id: casoId,
      processo_judicial_id: jud.data.id,
      tipo: "pericia",
      titulo: `[E2E] Perícia Judicial ${sufixo}`,
      start_at: quando.toISOString(),
      end_at: new Date(quando.getTime() + 3600_000).toISOString(),
    })
    .select("id")
    .single();
  if (ev.error) throw new Error(ev.error.message);

  tituloConfirmar = `[E2E] Confirmar comparecimento ${sufixo}`;
  tituloConferir = `[E2E] Conferir laudo ${sufixo}`;
  const base = {
    caso_id: casoId,
    processo_judicial_id: jud.data.id,
    tipo: "contato_cliente",
    status: "a_fazer",
    prioridade: 2,
    origem: "manual",
  };
  const comum = {
    template_aplicado: "pericia_judicial",
    ancora_prazo: "agenda",
    pericia_em: quando.toISOString(),
    evento_id: ev.data.id,
  };
  const t = await admin.from("tarefas").insert([
    { ...base, titulo: tituloConfirmar, metadata: { ...comum, confirmar_comparecimento: true } },
    { ...base, titulo: tituloConferir, metadata: { ...comum, acompanhamento_pericia: true } },
  ]);
  if (t.error) throw new Error(t.error.message);
});

test.afterAll(async () => {
  await cleanupE2E(admin);
});

test("comparecimento e laudo com justificativa não abrem tarefa de aviso de perícia", async ({
  page,
}) => {
  // O agendamento em si pode ter aberto o aviso dele (caso sem parceiro): é o
  // ponto de partida. Daqui em diante não pode nascer nenhum.
  const antes = (await avisos()).length;

  await abrirAtividadesDoCaso(page, casoId);
  const justificar = async (texto: string) => {
    const dlg = page.getByRole("dialog").filter({ hasText: "A perícia ainda não aconteceu" });
    await dlg.getByRole("button", { name: "Sim, registrar" }).click();
    await dlg.getByLabel(/Por que registrar antes da data/).fill(texto);
    await dlg.getByRole("button", { name: "Registrar", exact: true }).click();
  };

  const cardConfirmar = page.locator("div.group").filter({ hasText: tituloConfirmar }).first();
  await cardConfirmar.getByRole("button", { name: "Compareceu", exact: true }).click();
  await justificar("A perícia foi remarcada e antecipada: estava agendada para outra data.");
  await expect(page.getByText(/Comparecimento registrado/)).toBeVisible({ timeout: 20_000 });
  expect(await avisos()).toHaveLength(antes);

  const cardConferir = page.locator("div.group").filter({ hasText: tituloConferir }).first();
  await cardConferir.getByRole("button", { name: "Laudo favorável" }).click();
  await justificar("Perícia designada para antes; o laudo já foi juntado.");
  await expect(page.getByText(/Laudo registrado/)).toBeVisible({ timeout: 20_000 });
  expect(await avisos()).toHaveLength(antes);
});
