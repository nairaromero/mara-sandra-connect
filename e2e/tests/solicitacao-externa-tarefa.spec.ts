// E2E #323: pedido EXTERNO de documento abre a tarefa de cobrança "Aguardando
// documentos do parceiro" (igual ao interno), e "Revogar" (dispensar com motivo)
// exige a justificativa, fecha a tarefa e deixa trilha.
//
// Cobre:
//  - o gatilho abre a tarefa no responsável (quem pediu) e no prazo do pedido;
//  - pedido de senha do Meu INSS (#305) NÃO gera essa tarefa (tem a própria);
//  - atender o pedido fecha a tarefa sozinha (fecho estendido);
//  - revogar_solicitacao recusa motivo vazio e, com motivo, dispensa o pedido,
//    fecha a tarefa, registra andamento no caso e deixa linha na auditoria.

import { test, expect } from "@playwright/test";
import { STORAGE_INTERNO } from "../auth.setup";
import { ENV } from "../env";
import { adminClient, cleanupE2E, seedClienteCaso, escritorioE2E } from "../supabase-admin";
import { clienteComo, contaPadrao, ultimaLinhaDaTrilha } from "../rbac";

test.use({ storageState: STORAGE_INTERNO });

const admin = adminClient();

let casoId: string;
let internoId: string;
let escritorioId: string;
let solicGatilho: string; // prova do gatilho + fecho ao atender
let prazoGatilho: string | null;
let solicRevogar: string; // prova do revogar (backend)
let solicSenha: string; // prova de que senha_meu_inss fica de fora

async function criarExterna(tipo: string, prazoAt: string | null) {
  const { data, error } = await admin
    .from("solicitacoes_documento")
    .insert({
      caso_id: casoId,
      tipo,
      descricao: "[E2E] pedido externo ao parceiro",
      status: "pendente",
      origem: "externa",
      solicitado_por: internoId,
      prazo_at: prazoAt,
    })
    .select("id, escritorio_id, prazo_at")
    .single();
  if (error) throw new Error(`seed externa (${tipo}): ${error.message}`);
  return data as { id: string; escritorio_id: string | null; prazo_at: string | null };
}

// Pedido AO CLIENTE pelo portal: origem externa + visivel_cliente. O guard da
// migration 21 zera visivel_cliente se o caso estiver sem contato — por isso o
// caso precisa estar com contato ligado.
async function criarExternaAoCliente(tipo: string) {
  await admin.from("casos").update({ contato_cliente: true }).eq("id", casoId);
  const { data, error } = await admin
    .from("solicitacoes_documento")
    .insert({
      caso_id: casoId,
      tipo,
      descricao: "[E2E] pedido ao cliente pelo portal",
      status: "pendente",
      origem: "externa",
      solicitado_por: internoId,
      visivel_cliente: true,
    })
    .select("id, visivel_cliente")
    .single();
  if (error) throw new Error(`seed externa ao cliente (${tipo}): ${error.message}`);
  return data as { id: string; visivel_cliente: boolean };
}

const abertasParceiro = async (solic: string) =>
  (
    await admin
      .from("tarefas")
      .select("id")
      .eq("origem_ref", `solicitacao:${solic}`)
      .eq("status", "a_fazer")
      .contains("metadata", { aguardando_parceiro: true })
  ).data?.length ?? 0;

const abertasCliente = async (solic: string) =>
  (
    await admin
      .from("tarefas")
      .select("id")
      .eq("origem_ref", `solicitacao:${solic}`)
      .eq("status", "a_fazer")
      .contains("metadata", { acompanhamento_cliente_doc: true })
  ).data?.length ?? 0;

test.beforeAll(async () => {
  const { data: interno } = await admin
    .from("usuarios")
    .select("id")
    .eq("email", ENV.internoEmail)
    .single();
  if (!interno) throw new Error(`interno de teste não encontrado: ${ENV.internoEmail}`);
  internoId = interno.id as string;

  ({ casoId } = await seedClienteCaso(admin, { sufixo: `Externa ${Date.now()}` }));

  const prazo = new Date(Date.now() + 5 * 86400_000).toISOString();
  const a = await criarExterna("cnis", prazo);
  solicGatilho = a.id;
  prazoGatilho = a.prazo_at;
  escritorioId = a.escritorio_id ?? (await escritorioE2E(admin))!;

  solicRevogar = (await criarExterna("comprovante_residencia", prazo)).id;
  solicSenha = (await criarExterna("senha_meu_inss", null)).id;
});

test.afterAll(async () => {
  await cleanupE2E(admin);
});

test("pedido externo abre a tarefa de acompanhamento (responsável = quem pediu, no prazo)", async () => {
  const { data: tarefas, error } = await admin
    .from("tarefas")
    .select("id, titulo, status, responsavel_id, due_at, metadata")
    .eq("origem_ref", `solicitacao:${solicGatilho}`);
  expect(error, "erro ao ler as tarefas do pedido").toBeFalsy();
  expect(tarefas?.length, "tarefa de aguardando não nasceu").toBe(1);
  const t = tarefas![0];
  expect(t.status).toBe("a_fazer");
  expect(t.responsavel_id).toBe(internoId);
  expect((t.metadata as { aguardando_parceiro?: boolean })?.aguardando_parceiro).toBe(true);
  expect(t.titulo as string).toContain("Aguardando documentos do parceiro");
  // Vencimento = "Enviar até" do pedido (ambos já passaram pelo mesmo ajuste de
  // fim de semana, então batem no instante).
  expect(t.due_at).toBe(prazoGatilho);

  // Senha do Meu INSS (#305) NÃO gera a tarefa de aguardando.
  const { data: tSenha } = await admin
    .from("tarefas")
    .select("metadata")
    .eq("origem_ref", `solicitacao:${solicSenha}`);
  expect(
    (tSenha ?? []).some((x) => (x.metadata as { aguardando_parceiro?: boolean })?.aguardando_parceiro),
    "senha do Meu INSS não deveria abrir a tarefa de aguardando",
  ).toBe(false);
});

test("atender o pedido externo fecha a tarefa sozinha", async () => {
  const { error } = await admin
    .from("solicitacoes_documento")
    .update({ status: "atendido", data_atendimento: new Date().toISOString() })
    .eq("id", solicGatilho);
  expect(error, "erro ao atender o pedido").toBeFalsy();

  await expect
    .poll(
      async () => {
        const { data } = await admin
          .from("tarefas")
          .select("status")
          .eq("origem_ref", `solicitacao:${solicGatilho}`)
          .single();
        return data?.status;
      },
      { timeout: 20_000 },
    )
    .toBe("feito");
});

test("revogar exige motivo; com motivo dispensa, fecha a tarefa e deixa trilha", async () => {
  const sess = await clienteComo(contaPadrao("admin"), escritorioId);

  // Sem motivo → recusado pela RPC (freio no banco, MSC07).
  const vazio = await sess.rpc("revogar_solicitacao", { p_id: solicRevogar, p_motivo: "   " });
  expect(vazio.error, "revogar sem motivo deveria falhar").toBeTruthy();

  // O pedido continua pendente (nada mudou).
  const { data: aindaPendente } = await admin
    .from("solicitacoes_documento")
    .select("status")
    .eq("id", solicRevogar)
    .single();
  expect(aindaPendente?.status).toBe("pendente");

  // Com motivo → dispensa.
  const motivo = "Cliente não vai enviar; documento desnecessário para o benefício.";
  const ok = await sess.rpc("revogar_solicitacao", { p_id: solicRevogar, p_motivo: motivo });
  expect(ok.error?.message, ok.error?.message).toBeFalsy();

  const { data: s } = await admin
    .from("solicitacoes_documento")
    .select("status, motivo_dispensa")
    .eq("id", solicRevogar)
    .single();
  expect(s?.status).toBe("dispensado");
  expect(s?.motivo_dispensa).toBe(motivo);

  // A tarefa de cobrança fecha sozinha.
  await expect
    .poll(
      async () => {
        const { data } = await admin
          .from("tarefas")
          .select("status")
          .eq("origem_ref", `solicitacao:${solicRevogar}`)
          .single();
        return data?.status;
      },
      { timeout: 20_000 },
    )
    .toBe("feito");

  // Andamento no caso + linha na auditoria.
  const { data: ands } = await admin
    .from("andamentos")
    .select("titulo, metadata")
    .eq("caso_id", casoId);
  expect(
    (ands ?? []).some((a) => (a.titulo as string)?.includes("revogada")),
    "andamento da revogação não foi registrado",
  ).toBe(true);

  const trilha = await ultimaLinhaDaTrilha(escritorioId, "solicitacao.revogada");
  expect(trilha?.recurso_id).toBe(solicRevogar);
});

// Regressão (portal do cliente × #323): "Pedir ao cliente" grava origem=externa +
// visivel_cliente, e os DOIS gatilhos disparavam na mesma linha — nascia também a
// tarefa de parceiro, errada. Agora o pedido ao cliente abre SÓ a tarefa dele.
test("pedido AO CLIENTE (externa + visível) abre só a tarefa do cliente, não a de parceiro", async () => {
  const s = await criarExternaAoCliente("comprovante_residencia");
  expect(s.visivel_cliente, "o guard de contato zerou visivel_cliente — caso sem contato?").toBe(true);

  expect(await abertasParceiro(s.id), "pedido ao cliente não pode abrir a tarefa de parceiro").toBe(0);
  expect(await abertasCliente(s.id), "a tarefa de acompanhamento do cliente deveria nascer").toBe(1);
});

test("ligar/desligar 'Pedir ao cliente' na edição troca a tarefa certa (parceiro ↔ cliente)", async () => {
  await admin.from("casos").update({ contato_cliente: true }).eq("id", casoId);
  const { data: s, error } = await admin
    .from("solicitacoes_documento")
    .insert({
      caso_id: casoId,
      tipo: "comprovante_residencia",
      descricao: "[E2E] transição parceiro↔cliente",
      status: "pendente",
      origem: "externa",
      solicitado_por: internoId,
      visivel_cliente: false,
    })
    .select("id")
    .single();
  if (error) throw new Error(`seed transição: ${error.message}`);
  const id = (s as { id: string }).id;

  // Nasce como pedido ao parceiro.
  expect(await abertasParceiro(id), "deveria nascer a tarefa de parceiro").toBe(1);
  expect(await abertasCliente(id)).toBe(0);

  // Liga "Pedir ao cliente" → a de parceiro cancela, a do cliente nasce.
  await admin.from("solicitacoes_documento").update({ visivel_cliente: true }).eq("id", id);
  expect(await abertasParceiro(id), "a tarefa de parceiro deveria cancelar ao virar pedido ao cliente").toBe(0);
  expect(await abertasCliente(id), "a tarefa do cliente deveria nascer").toBe(1);

  // Desliga de novo → a de parceiro volta.
  await admin.from("solicitacoes_documento").update({ visivel_cliente: false }).eq("id", id);
  expect(await abertasParceiro(id), "a tarefa de parceiro deveria voltar ao desligar 'pedir ao cliente'").toBe(1);
});
