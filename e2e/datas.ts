import { TZ_BR } from "./fuso";

// Datas de calendário de Brasília para as specs (o banco conta prazos no dia
// de Brasília, não no do runner).

/** Dia de Brasília, `n` dias a partir de hoje ("YYYY-MM-DD"). */
export function diaBR(n: number): string {
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: TZ_BR });
  const [y, m, d] = hoje.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// As contas de prazo NÃO são refeitas aqui: vêm do mesmo módulo puro que a
// tela e as functions usam. Cópia em helper de teste é como a spec passa a
// concordar consigo mesma em vez de com o sistema.
export {
  recuaFimDeSemana as recua,
  fatalEmDiasCorridos as prazoDe,
} from "../supabase/functions/_shared/prazos";
import { recuaFimDeSemana as recua } from "../supabase/functions/_shared/prazos";

/** Primeiro dia útil a partir de `min` dias à frente: { dias, iso do meio-dia de Brasília }. */
export function diaUtilAFrente(min: number): { dias: number; iso: string } {
  let dias = min;
  for (;;) {
    const dia = diaBR(dias);
    if (recua(dia) === dia) return { dias, iso: `${dia}T12:00:00-03:00` };
    dias++;
  }
}

/** Dia de Brasília de um instante ISO. */
export function diaDoInstanteBR(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ_BR });
}

/** "YYYY-MM-DD" → "dd/mm/aaaa". */
export function dataBR(dia: string): string {
  return dia.split("-").reverse().join("/");
}

/** Dias entre dois dias de calendário (b − a). */
export function diasEntre(a: string, b: string): number {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

/** Soma `n` dias a um dia de calendário "YYYY-MM-DD". */
export function somarDias(dia: string, n: number): string {
  const [y, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
