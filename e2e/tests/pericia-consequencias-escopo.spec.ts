// E2E (só local): a consequência de uma ação permitida alcança a linha ligada,
// mesmo quando ela está no nome de OUTRA pessoa — e só a consequência.
//
// O Assistente tem alcance "atribuídos" em tarefas e na agenda. Antes desta
// correção, responder o comparecimento não encerrava a perícia de outra pessoa
// e remarcar não levava as tarefas de outra pessoa: o banco recusava em
// silêncio (zero linhas, sem erro) e a tela seguia como se tivesse feito.
// Decisão da Naira (27/11/2026): a consequência acompanha.
//
// Pela API, com a sessão do assistente do Canário — a regra é do banco.

import { test, expect } from "@playwright/test";
import { ENV } from "../env";
import { adminClient } from "../supabase-admin";
import { clienteComo, contaDoCanario, escritorioCanario, idDoCanario, limpezaLocal } from "../rbac";

const admin = adminClient();
const DIA = 86400_000;
let ESC: string;
let assistente: string;
let outra: string;
let clienteId: string | null = null;
let casoId: string;
let judId: string;

test.beforeAll(async () => {
  test.skip(!ENV.local, "só no banco local");
  ESC = await escritorioCanario();
  assistente = await idDoCanario("assistente");
  outra = await idDoCanario("advogado");

  const cli = await admin
    .from("clientes")
    .insert({ nome: `[E2E] Escopo perícia ${Date.now()}`, cpf: `998${String(Date.now()).slice(-8)}`, escritorio_id: ESC })
    .select("id")
    .single();
  if (cli.error) throw new Error(cli.error.message);
  clienteId = cli.data.id;
  const caso = await admin
    .from("casos")
    .insert({ cliente_id: clienteId, tipo_beneficio: "Salário-maternidade", fase: "judicial", escritorio_id: ESC })
    .select("id")
    .single();
  if (caso.error) throw new Error(caso.error.message);
  casoId = caso.data.id;
  const jud = await admin
    .from("processos_judiciais")
    .insert({ caso_id: casoId, numero_processo: `E2E-ESC-${Date.now()}`, escritorio_id: ESC })
    .select("id")
    .single();
  if (jud.error) throw new Error(jud.error.message);
  judId = jud.data.id;
});

test.afterAll(limpezaLocal(async () => {
  if (!clienteId) return;
  await admin.from("tarefas").delete().eq("caso_id", casoId);
  await admin.from("tarefas_excluidas").delete().eq("caso_id", casoId);
  await admin.from("andamentos").delete().eq("caso_id", casoId);
  await admin.from("agenda_eventos").delete().eq("caso_id", casoId);
  await admin.from("processos_judiciais").delete().eq("caso_id", casoId);
  await admin.from("casos").delete().eq("id", casoId);
  await admin.from("clientes").delete().eq("id", clienteId);
}));

async function pericia(responsavel: string, quando: Date) {
  const { data, error } = await admin
    .from("agenda_eventos")
    .insert({
      caso_id: casoId,
      processo_judicial_id: judId,
      escritorio_id: ESC,
      responsavel_id: responsavel,
      tipo: "pericia",
      titulo: `[E2E] Perícia ${Date.now()}`,
      start_at: quando.toISOString(),
      end_at: new Date(quando.getTime() + 3600_000).toISOString(),
    })
    .select("id, start_at")
    .single();
  if (error) throw new Error(`perícia: ${error.message}`);
  return data as { id: string; start_at: string };
}

async function tarefa(responsavel: string, periciaEm: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await admin
    .from("tarefas")
    .insert({
      caso_id: casoId,
      processo_judicial_id: judId,
      escritorio_id: ESC,
      responsavel_id: responsavel,
      tipo: "contato_cliente",
      status: "a_fazer",
      prioridade: 2,
      origem: "manual",
      titulo: `[E2E] Tarefa da perícia ${Date.now()}-${Math.random()}`,
      due_at: new Date(Date.now() + 30 * DIA).toISOString(),
      metadata: { ancora_prazo: "agenda", pericia_em: periciaEm, ...extra },
    })
    .select("id")
    .single();
  if (error) throw new Error(`tarefa: ${error.message}`);
  return data.id as string;
}

const ontem = () => new Date(Date.now() - DIA);
const quarta = (min: number) => {
  const d = new Date(Date.now() + min * DIA);
  d.setUTCHours(17, 0, 0, 0);
  while (d.getUTCDay() !== 3) d.setUTCDate(d.getUTCDate() + 1);
  return d;
};

test("o update direto do assistente na perícia de outra pessoa não altera nada (o silêncio de antes)", async () => {
  const ev = await pericia(outra, quarta(14));
  const sb = await clienteComo(contaDoCanario("assistente"), ESC);
  const upd = await sb
    .from("agenda_eventos")
    .update({ concluido_em: new Date().toISOString() })
    .eq("id", ev.id)
    .select("id");
  expect(upd.error).toBeNull();
  expect(upd.data).toHaveLength(0);
});

test("responder o comparecimento da SUA tarefa encerra a perícia a que ela está ligada, mesmo no nome de outra pessoa", async () => {
  const ev = await pericia(outra, ontem());
  const minha = await tarefa(assistente, ev.start_at, { confirmar_comparecimento: true, evento_id: ev.id });
  const sb = await clienteComo(contaDoCanario("assistente"), ESC);

  const r = await sb.rpc("concluir_pericia_da_tarefa", { p_tarefa_id: minha });
  expect(r.error).toBeNull();
  expect(r.data).toBe("concluida");
  const { data } = await admin.from("agenda_eventos").select("concluido_em, concluido_por").eq("id", ev.id).single();
  expect(data!.concluido_em).toBeTruthy();
  expect(data!.concluido_por).toBe(assistente);
});

test("só a tarefa de comparecimento, só a perícia ligada — nunca 'a única aberta'", async () => {
  const ev = await pericia(outra, ontem());
  const sb = await clienteComo(contaDoCanario("assistente"), ESC);

  // Tarefa de outra pessoa: sem permissão.
  const deOutra = await tarefa(outra, ev.start_at, { confirmar_comparecimento: true, evento_id: ev.id });
  expect((await sb.rpc("concluir_pericia_da_tarefa", { p_tarefa_id: deOutra })).error?.code).toBe("42501");

  // Tarefa dele que NÃO é a de comparecimento: não serve de chave.
  const qualquer = await tarefa(assistente, ev.start_at, { evento_id: ev.id });
  expect((await sb.rpc("concluir_pericia_da_tarefa", { p_tarefa_id: qualquer })).error?.code).toBe("P0001");

  // Tarefa de comparecimento SEM vínculo: há uma única perícia aberta no
  // processo, e mesmo assim ela não é encerrada (era o defeito da revisão).
  const semVinculo = await tarefa(assistente, ev.start_at, { confirmar_comparecimento: true });
  const r = await sb.rpc("concluir_pericia_da_tarefa", { p_tarefa_id: semVinculo });
  expect(r.error).toBeNull();
  expect(r.data).toBe("sem_pericia");

  const { data } = await admin.from("agenda_eventos").select("concluido_em").eq("id", ev.id).single();
  expect(data!.concluido_em).toBeNull();
});

test("perícia que ainda não aconteceu só encerra com justificativa", async () => {
  const ev = await pericia(outra, quarta(14));
  const minha = await tarefa(assistente, ev.start_at, { confirmar_comparecimento: true, evento_id: ev.id });
  const sb = await clienteComo(contaDoCanario("assistente"), ESC);

  const sem = await sb.rpc("concluir_pericia_da_tarefa", { p_tarefa_id: minha });
  expect(sem.error?.code).toBe("MSC05");
  const vazia = await sb.rpc("concluir_pericia_da_tarefa", { p_tarefa_id: minha, p_justificativa: "   " });
  expect(vazia.error?.code).toBe("MSC05");

  const com = await sb.rpc("concluir_pericia_da_tarefa", {
    p_tarefa_id: minha,
    p_justificativa: "Perícia antecipada pelo juízo",
  });
  expect(com.error).toBeNull();
  expect(com.data).toBe("concluida");
  const { data } = await admin.from("agenda_eventos").select("concluido_em, metadata").eq("id", ev.id).single();
  expect(data!.concluido_em).toBeTruthy();
  expect(data!.metadata.encerrada_antes_da_data.justificativa).toBe("Perícia antecipada pelo juízo");
});

test("remarcar a SUA perícia leva junto as tarefas ligadas, com o prazo calculado pelo banco", async () => {
  const antes = quarta(35);
  const minhaPericia = await pericia(assistente, antes);
  const deOutra = await tarefa(outra, minhaPericia.start_at, {
    evento_id: minhaPericia.id,
    ancora_offset_dias: 1,
  });
  // Tarefa do mesmo caso que NÃO é desta perícia: não pode ser tocada.
  const alheia = await tarefa(outra, minhaPericia.start_at, { ancora_offset_dias: 1 });
  const depois = new Date(antes.getTime() + 7 * DIA);
  await admin
    .from("agenda_eventos")
    .update({ start_at: depois.toISOString(), end_at: new Date(depois.getTime() + 3600_000).toISOString() })
    .eq("id", minhaPericia.id);

  const sb = await clienteComo(contaDoCanario("assistente"), ESC);
  const r = await sb.rpc("reancorar_tarefas_do_evento", { p_evento_id: minhaPericia.id });
  expect(r.error).toBeNull();
  expect(r.data).toBe(1);

  const { data: t } = await admin.from("tarefas").select("due_at, metadata, responsavel_id").eq("id", deOutra).single();
  // quarta + 1 dia = quinta, no mesmo horário: quem calculou foi o banco.
  expect(new Date(t!.due_at).toISOString()).toBe(new Date(depois.getTime() + DIA).toISOString());
  expect(new Date(t!.metadata.pericia_em).toISOString()).toBe(depois.toISOString());
  expect(t!.responsavel_id).toBe(outra); // só o prazo e a data da perícia mudam

  const { data: a } = await admin.from("tarefas").select("metadata").eq("id", alheia).single();
  expect(new Date(a!.metadata.pericia_em).toISOString()).toBe(antes.toISOString());
});

test("a perícia de outra pessoa o assistente não remarca nem exclui; compromisso comum não reancora nada", async () => {
  const sb = await clienteComo(contaDoCanario("assistente"), ESC);
  const alheia = await pericia(outra, quarta(42));
  expect((await sb.rpc("reancorar_tarefas_do_evento", { p_evento_id: alheia.id })).error?.code).toBe("42501");
  expect(
    (await sb.rpc("excluir_evento_com_motivo", { p_evento_id: alheia.id, p_motivo: "teste" })).error?.code,
  ).toBe("42501");

  // Compromisso dele que não é perícia nem audiência: nada a reancorar.
  const meu = await admin
    .from("agenda_eventos")
    .insert({
      caso_id: casoId,
      escritorio_id: ESC,
      responsavel_id: assistente,
      tipo: "atendimento",
      titulo: `[E2E] Atendimento ${Date.now()}`,
      start_at: quarta(28).toISOString(),
      end_at: new Date(quarta(28).getTime() + 3600_000).toISOString(),
    })
    .select("id, start_at")
    .single();
  if (meu.error) throw new Error(meu.error.message);
  await tarefa(outra, meu.data.start_at, { evento_id: meu.data.id, ancora_offset_dias: 1 });
  const r = await sb.rpc("reancorar_tarefas_do_evento", { p_evento_id: meu.data.id });
  expect(r.error).toBeNull();
  expect(r.data).toBe(0);
});

test("excluir perícia exige motivo — e o DELETE direto de quem está logado é recusado", async () => {
  const ev = await pericia(assistente, quarta(49));
  const ligada = await tarefa(outra, ev.start_at, { confirmar_comparecimento: true, evento_id: ev.id });
  const sb = await clienteComo(contaDoCanario("assistente"), ESC);

  // DELETE direto: o banco recusa (a tela não tem esse caminho, mas a API tem).
  const direto = await sb.from("agenda_eventos").delete().eq("id", ev.id);
  expect(direto.error?.code).toBe("MSC06");
  // Sem motivo: recusa.
  expect(
    (await sb.rpc("excluir_evento_com_motivo", { p_evento_id: ev.id, p_motivo: "  " })).error?.code,
  ).toBe("P0001");

  const r = await sb.rpc("excluir_evento_com_motivo", {
    p_evento_id: ev.id,
    p_motivo: "Agendada em duplicidade",
  });
  expect(r.error).toBeNull();
  expect(r.data).toBe(1); // a tarefa ligada foi junto

  expect((await admin.from("agenda_eventos").select("id").eq("id", ev.id)).data).toHaveLength(0);
  expect((await admin.from("tarefas").select("id").eq("id", ligada)).data).toHaveLength(0);
  const { data: log } = await admin.from("tarefas_excluidas").select("motivo").eq("tarefa_id", ligada).single();
  expect(log!.motivo).toContain("Agendada em duplicidade");
  const { data: and } = await admin
    .from("andamentos")
    .select("titulo, descricao, visivel_parceiro")
    .eq("caso_id", casoId)
    .eq("metadata->>evento_id", ev.id)
    .single();
  expect(and!.titulo).toMatch(/^Perícia excluída da agenda/);
  expect(and!.descricao).toContain("Motivo: Agendada em duplicidade");
  expect(and!.visivel_parceiro).toBe(false);
});

test("parceiro não chama nenhuma das três", async () => {
  const ev = await pericia(outra, quarta(56));
  const t = await tarefa(outra, ev.start_at, { confirmar_comparecimento: true, evento_id: ev.id });
  const sb = await clienteComo(contaDoCanario("parceiro"), ESC);
  expect((await sb.rpc("concluir_pericia_da_tarefa", { p_tarefa_id: t })).error).not.toBeNull();
  expect((await sb.rpc("reancorar_tarefas_do_evento", { p_evento_id: ev.id })).error).not.toBeNull();
  expect(
    (await sb.rpc("excluir_evento_com_motivo", { p_evento_id: ev.id, p_motivo: "x" })).error,
  ).not.toBeNull();
});
