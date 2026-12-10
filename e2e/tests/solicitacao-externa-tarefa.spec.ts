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
