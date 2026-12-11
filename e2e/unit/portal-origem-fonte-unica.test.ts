// Régua: a lista de ORIGENS que entram visíveis ao cliente vive num lugar só.
//   bun test e2e/unit/portal-origem-fonte-unica.test.ts
//
// A regra "andamento de fonte externa (inss_email/djen/datajud/legalmail/
// tramitacao) nasce visível ao cliente" é um túnel: private.andamento_visivel_
// ao_cliente(origem), chamado pelo gatilho ac_visivel_cliente_por_origem
// (migration_portal_cliente_11). Se alguém reintroduzir a lista inline numa
// rotina/função (a 2ª cópia), as duas podem divergir — o cliente passa a ver
// (ou deixar de ver) uma origem num caminho e não no outro.
//
// Esta régua acusa qualquer array que combine 'inss_email' e 'datajud' (a
// assinatura da lista) fora da migration 11, e confirma que a função-túnel
// existe. Sem banco, rede nem .env.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = join(import.meta.dir, "../..");
const DONO = "planning/sql-migrations/migration_portal_cliente_11_visibilidade_por_origem.sql";

function arquivos(dir: string, fim: RegExp): string[] {
  return readdirSync(join(RAIZ, dir), { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && fim.test(d.name) && !d.parentPath.includes("node_modules"))
    .map((d) => join(d.parentPath, d.name));
}
// tira comentários (SQL -- e /* */, TS // e /* */) — a régua olha só o código
function semComentarios(txt: string): string {
  return txt.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "").replace(/\/\/[^\n]*/g, "");
}
// a assinatura da lista: 'inss_email' e 'datajud' no mesmo array (qualquer ordem)
const LISTA = /'inss_email'[\s\S]{0,160}'datajud'|'datajud'[\s\S]{0,160}'inss_email'/;

describe("portal: origem que fica visível ao cliente tem fonte única", () => {
  test("a lista de origens externas só aparece na migration 11 (função-túnel)", () => {
    const alvos = [
      ...arquivos("planning/sql-migrations", /\.sql$/),
      ...arquivos("supabase/functions", /\.ts$/),
      ...arquivos("src", /\.tsx?$/),
    ];
    const comLista = alvos
      .filter((p) => LISTA.test(semComentarios(readFileSync(p, "utf8"))))
      .map((p) => relative(RAIZ, p))
      .sort();
    expect(comLista, "a lista de origens externas deve viver só em andamento_visivel_ao_cliente (migration 11)").toEqual([DONO]);
  });

  test("a função-túnel andamento_visivel_ao_cliente existe", () => {
    const sql = readFileSync(join(RAIZ, DONO), "utf8");
    expect(sql).toContain("function private.andamento_visivel_ao_cliente");
  });
});
