// Portal do cliente — ISOLAMENTO do papel novo `cliente` e as travas do CONTATO,
// provados pela API com a sessão de cada papel (a RLS e as RPCs são a barreira
// real; a tela só esconde botão). Cobre o que a revisão sênior (2026-12-09)
// apontou faltar:
//   - o cliente vê SÓ o próprio caso, e só com o contato ligado;
//   - o cliente vê andamento `visivel_cliente`, nunca a anotação interna;
//   - set_contato_cliente / pedir_autorizacao_contato exigem equipe
//     (casos:editar) e NÃO ligam caso de parceiro direto (migration 21);
//   - só o PARCEIRO dono responde à autorização, e aí o contato liga;
//   - pedido não fica visível ao cliente com o contato desligado (gatilho
//     trg_solicitacao_respeita_contato, migration 21).
//
// Só no banco local: usa as contas do Canário (bun run local:rbac) e as RPCs/
// migration 21, que ainda não estão no staging.
import { test, expect } from "@playwright/test";
import { ENV } from "../env";
import { adminClient, cpfValido, MARCADOR } from "../supabase-admin";
import { clienteComo, contaDoCanario, escritorioCanario, idDoCanario, limpezaLocal } from "../rbac";
import { TERMOS_CLIENTE_VERSAO } from "../../supabase/functions/_shared/termos";

// Os testes compartilham estado (liga/desliga contato, pedido de autorização):
// rodam em série, na ordem escrita.
test.describe.configure({ mode: "serial" });

const admin = adminClient();
const CLIENTE_EMAIL = "e2e+portaliso@marasandraconnect.com";

let ESC: string;
let uidCliente: string;
let clienteId: string;
let casoMeu: string; // caso do cliente, sem parceiro, contato ligado
let casoParceiro: string; // caso com parceiro (para as travas de autorização)
let outroCaso: string; // caso de OUTRO cliente — o nosso não pode ver
let andVisivel: string;
let andInterno: string;

async function apagarUsuarioDescartavel() {
  const { data: u } = await admin.from("usuarios").select("id").eq("email", CLIENTE_EMAIL).maybeSingle();
  const { data: lista } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const authUser = lista?.users.find((x) => x.email === CLIENTE_EMAIL);
  const id = (u?.id as string | undefined) ?? authUser?.id;
  if (!id) return;
  await admin.from("membros").delete().eq("usuario_id", id);
  await admin.from("usuarios").delete().eq("id", id);
  await admin.auth.admin.deleteUser(id);
}

test.beforeAll(async () => {
  test.skip(!ENV.local, "só no banco local");
  ESC = await escritorioCanario();
  const parceiro = await idDoCanario("parceiro");

  // módulo do portal ligado no Canário (portal_cliente_ativo()).
  await admin
    .from("escritorio_integracoes")
    .upsert(
      { escritorio_id: ESC, tipo: "portal_cliente", ativo: true, config: {}, updated_at: new Date().toISOString() },
      { onConflict: "escritorio_id,tipo" },
    );

  // conta de cliente descartável (sobra de run interrompido sai antes).
  await apagarUsuarioDescartavel();
  const { data: novo, error: criaErr } = await admin.auth.admin.createUser({
    email: CLIENTE_EMAIL,
    password: ENV.internoPassword,
    email_confirm: true,
  });
  if (criaErr || !novo.user) throw new Error(`criar cliente descartável: ${criaErr?.message}`);
  uidCliente = novo.user.id;
  const agora = new Date().toISOString();
  const { error: perfilErr } = await admin.from("usuarios").upsert({
    id: uidCliente,
    email: CLIENTE_EMAIL,
    nome: `${MARCADOR} Titular Portal`,
    tipo: "cliente",
    ativo: true,
    onboarded_em: agora,
    aceitou_termos_em: agora,
    termos_versao: TERMOS_CLIENTE_VERSAO,
    senha_definida_em: agora,
    escritorio_origem_id: ESC,
    escritorio_ativo_id: ESC,
  });
  if (perfilErr) throw new Error(`perfil cliente: ${perfilErr.message}`);
  const { data: papelCliente } = await admin
    .from("papeis")
    .select("id")
    .eq("chave", "cliente")
    .is("escritorio_id", null)
    .single();
  const { error: membroErr } = await admin
    .from("membros")
    .upsert(
      { escritorio_id: ESC, usuario_id: uidCliente, papel_id: papelCliente!.id, status: "ativo" },
      { onConflict: "escritorio_id,usuario_id" },
    );
  if (membroErr) throw new Error(`membro cliente: ${membroErr.message}`);

  // cliente titular + 3 casos (meu sem parceiro; com parceiro; de OUTRO cliente).
  const c1 = await admin
    .from("clientes")
    .insert({ escritorio_id: ESC, nome: `${MARCADOR} Titular Portal`, cpf: cpfValido(), usuario_id: uidCliente })
    .select("id")
    .single();
  if (c1.error) throw new Error(`clientes titular: ${c1.error.message}`);
  clienteId = c1.data!.id;

  const c2 = await admin
    .from("clientes")
    .insert({ escritorio_id: ESC, nome: `${MARCADOR} Outro Cliente`, cpf: cpfValido() })
    .select("id")
    .single();
  if (c2.error) throw new Error(`clientes outro: ${c2.error.message}`);

  const casos = await admin
    .from("casos")
    .insert([
      { escritorio_id: ESC, cliente_id: clienteId, tipo_beneficio: "Aposentadoria por idade", fase: "analise", contato_cliente: true, parceiro_id: null },
      { escritorio_id: ESC, cliente_id: clienteId, tipo_beneficio: "Auxílio-doença", fase: "analise", contato_cliente: false, parceiro_id: parceiro },
      { escritorio_id: ESC, cliente_id: c2.data!.id, tipo_beneficio: "BPC/LOAS", fase: "analise", contato_cliente: true, parceiro_id: null },
    ])
    .select("id, cliente_id, parceiro_id");
  if (casos.error) throw new Error(`casos: ${casos.error.message}`);
  casoMeu = casos.data!.find((c) => c.cliente_id === clienteId && !c.parceiro_id)!.id;
  casoParceiro = casos.data!.find((c) => c.parceiro_id === parceiro)!.id;
  outroCaso = casos.data!.find((c) => c.cliente_id === c2.data!.id)!.id;

  const ands = await admin
    .from("andamentos")
    .insert([
      { caso_id: casoMeu, escritorio_id: ESC, origem: "interno", titulo: `${MARCADOR} Protocolado no INSS`, visivel_cliente: true, visivel_parceiro: false, data_evento: agora, metadata: {} },
      { caso_id: casoMeu, escritorio_id: ESC, origem: "interno", titulo: `${MARCADOR} Estratégia interna`, visivel_cliente: false, visivel_parceiro: false, data_evento: agora, metadata: {} },
    ])
    .select("id, visivel_cliente");
  if (ands.error) throw new Error(`andamentos: ${ands.error.message}`);
  andVisivel = ands.data!.find((a) => a.visivel_cliente)!.id;
  andInterno = ands.data!.find((a) => !a.visivel_cliente)!.id;
});

test.afterAll(
  limpezaLocal(async () => {
    for (const caso of [casoMeu, casoParceiro, outroCaso]) {
      if (!caso) continue;
      await admin.from("solicitacoes_documento").delete().eq("caso_id", caso);
      await admin.from("andamentos").delete().eq("caso_id", caso);
      await admin.from("tarefas").delete().eq("caso_id", caso);
      await admin.from("casos").delete().eq("id", caso);
    }
    await admin.from("clientes").delete().like("nome", `${MARCADOR}%`);
    await apagarUsuarioDescartavel();
  }),
);

test("o cliente vê só o próprio caso e só o andamento visível", async () => {
  const sb = await clienteComo(CLIENTE_EMAIL, ESC);

  const casos = await sb.from("casos").select("id").in("id", [casoMeu, casoParceiro, outroCaso]);
  expect(casos.error).toBeNull();
  const ids = (casos.data ?? []).map((c) => c.id);
  expect(ids).toEqual([casoMeu]); // nem o de parceiro (contato off), nem o de outro cliente

  const ands = await sb.from("andamentos").select("id").eq("caso_id", casoMeu);
  expect(ands.error).toBeNull();
  const andIds = (ands.data ?? []).map((a) => a.id);
  expect(andIds).toContain(andVisivel);
  expect(andIds).not.toContain(andInterno); // anotação interna nunca aparece
});

test("contato desligado some com o caso no portal do cliente", async () => {
  await admin.from("casos").update({ contato_cliente: false }).eq("id", casoMeu);
  const sb = await clienteComo(CLIENTE_EMAIL, ESC);
  const casos = await sb.from("casos").select("id").eq("id", casoMeu);
  expect(casos.error).toBeNull();
  expect(casos.data ?? []).toHaveLength(0);
  await admin.from("casos").update({ contato_cliente: true }).eq("id", casoMeu);
});

test("mudar o contato exige equipe; ligar caso de parceiro é recusado no servidor", async () => {
  // cliente não é equipe → recusado.
  const sbCliente = await clienteComo(CLIENTE_EMAIL, ESC);
  const r1 = await sbCliente.rpc("set_contato_cliente", { p_caso_id: casoMeu, p_ativo: false });
  expect(r1.error).not.toBeNull();

  // parceiro não tem casos:editar → recusado.
  const sbParceiro = await clienteComo(contaDoCanario("parceiro"), ESC);
  const r2 = await sbParceiro.rpc("set_contato_cliente", { p_caso_id: casoMeu, p_ativo: false });
  expect(r2.error).not.toBeNull();

  // advogado (casos:editar) NÃO liga caso de parceiro direto — é do parceiro.
  const sbAdv = await clienteComo(contaDoCanario("advogado"), ESC);
  const r3 = await sbAdv.rpc("set_contato_cliente", { p_caso_id: casoParceiro, p_ativo: true });
  expect(r3.error, "ligar caso de parceiro tem de ser recusado").not.toBeNull();
  expect(r3.error!.message).toMatch(/parceiro/i);

  // mas desligar um caso de parceiro, e ligar/desligar um caso sem parceiro, ok.
  const r4 = await sbAdv.rpc("set_contato_cliente", { p_caso_id: casoMeu, p_ativo: true });
  expect(r4.error).toBeNull();
});

test("só o parceiro dono responde à autorização, e aí o contato liga", async () => {
  // equipe pede a autorização (abre o pedido).
  const sbAdv = await clienteComo(contaDoCanario("advogado"), ESC);
  const pedir = await sbAdv.rpc("pedir_autorizacao_contato", { p_caso_id: casoParceiro, p_pedir: true });
  expect(pedir.error).toBeNull();

  // a própria equipe NÃO responde (gate é titularidade do parceiro).
  const respEquipe = await sbAdv.rpc("responder_autorizacao_contato", { p_caso_id: casoParceiro, p_autoriza: true });
  expect(respEquipe.error).not.toBeNull();

  // o parceiro dono autoriza → contato liga, pedido some.
  const sbParceiro = await clienteComo(contaDoCanario("parceiro"), ESC);
  const resp = await sbParceiro.rpc("responder_autorizacao_contato", { p_caso_id: casoParceiro, p_autoriza: true });
  expect(resp.error).toBeNull();

  const depois = await admin.from("casos").select("contato_cliente, contato_pedido_em").eq("id", casoParceiro).single();
  expect(depois.data!.contato_cliente).toBe(true);
  expect(depois.data!.contato_pedido_em).toBeNull();
});

test("pedido não fica visível ao cliente com o contato desligado (gatilho)", async () => {
  await admin.from("casos").update({ contato_cliente: false }).eq("id", casoMeu);
  const ins = await admin
    .from("solicitacoes_documento")
    .insert({ caso_id: casoMeu, escritorio_id: ESC, tipo: "comprovante_residencia", origem: "externa", status: "pendente", visivel_cliente: true })
    .select("id, visivel_cliente")
    .single();
  expect(ins.error).toBeNull();
  expect(ins.data!.visivel_cliente, "o gatilho zera visivel_cliente com o contato off").toBe(false);

  // e a tarefa de acompanhamento DO CLIENTE não nasceu (o origem_ref também é
  // usado pela tarefa de "providenciar" da solicitação externa — essa é
  // legítima; a que o gate impede é a `acompanhamento_cliente_doc`).
  const tar = await admin
    .from("tarefas")
    .select("id, metadata")
    .eq("origem_ref", `solicitacao:${ins.data!.id}`);
  expect(tar.error).toBeNull();
  const acomp = (tar.data ?? []).filter(
    (t) => (t.metadata as { acompanhamento_cliente_doc?: boolean } | null)?.acompanhamento_cliente_doc === true,
  );
  expect(acomp, "tarefa de acompanhamento do cliente não deve nascer com o contato off").toHaveLength(0);

  await admin.from("casos").update({ contato_cliente: true }).eq("id", casoMeu);
});
