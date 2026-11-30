// E2E: o sistema reconhece a publicação que manda manifestar sobre o laudo —
// nas redações reais, e só nelas.
//
// A decisão mora no banco (`private.publicacao_fala_do_laudo`), então a prova
// é contra o banco: cada texto entra como uma publicação do tribunal num
// processo com uma conferência de laudo aberta, e se confere se a tarefa que
// nasce leva a marca de análise do laudo.
//
// Achado da revisão do lote (30/11/2026): a primeira versão perdia a redação
// mais comum ("(art. 477, §1º, do CPC)" no meio da frase) e pegava LTCAT.

import { test, expect } from "@playwright/test";
import { adminClient, cleanupE2E, seedClienteCaso } from "../supabase-admin";
import { REDACOES_DO_LAUDO } from "../publicacoes-laudo";

const admin = adminClient();
let casoId: string;
let judId: string;

test.beforeAll(async () => {
  const sufixo = Date.now();
  ({ casoId } = await seedClienteCaso(admin, { sufixo: `Redações do laudo ${sufixo}` }));
  const jud = await admin
    .from("processos_judiciais")
    .insert({ caso_id: casoId, numero_processo: `E2E-JUD-${sufixo}` })
    .select("id")
    .single();
  if (jud.error) throw new Error(jud.error.message);
  judId = jud.data.id;
});

test.afterAll(async () => {
  await cleanupE2E(admin);
});

test("as redações reais de publicação são reconhecidas — e só as do laudo da perícia", async () => {
  const erradas: string[] = [];
  for (const r of REDACOES_DO_LAUDO) {
    const and = await admin
      .from("andamentos")
      .insert({
        caso_id: casoId,
        processo_judicial_id: judId,
        origem: "djen",
        titulo: "Intimação — TRF3",
        descricao: r.texto,
        data_evento: new Date().toISOString(),
        visivel_parceiro: false,
      })
      .select("id")
      .single();
    if (and.error) throw new Error(and.error.message);
    const { data, error } = await admin
      .from("tarefas")
      .select("metadata")
      .eq("caso_id", casoId)
      .eq("metadata->>origem_andamento_id", and.data.id);
    if (error) throw error;
    const reconhecida = (data ?? []).some((t) => t.metadata?.analise_laudo_pericia === true);
    if (reconhecida !== r.ehLaudo) {
      erradas.push(`${r.ehLaudo ? "NÃO reconheceu" : "reconheceu indevidamente"} — ${r.porque}: "${r.texto.slice(0, 70)}…"`);
    }
  }
  expect(erradas).toEqual([]);
});
