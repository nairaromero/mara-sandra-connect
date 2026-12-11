// TOTP (RFC 6238, SHA-1, 30 s) para os testes de 2FA — FONTE ÚNICA. Calcula o
// código a partir da chave que a tela/Enroll mostra, para a suíte provar o fluxo
// sem nunca digitar senha de ninguém. Importado por e2e/tests/mfa.spec.ts e
// e2e/tests/2fa-obrigatorio.spec.ts (antes a conta vivia copiada na mfa.spec).

import { createHmac } from "node:crypto";

export function base32Decode(s: string): Buffer {
  const alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of s.toUpperCase().replace(/=+$/, "").replace(/\s+/g, "")) {
    const v = alfabeto.indexOf(ch);
    if (v < 0) throw new Error(`base32 inválido: ${ch}`);
    bits += v.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export function totp(secret: string, agora = Date.now()): string {
  const contador = Math.floor(agora / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(contador));
  const h = createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 0xf;
  const codigo = (((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1_000_000;
  return codigo.toString().padStart(6, "0");
}

/** Um código por janela de 30 s: se a janela atual já foi usada, espera a próxima. */
let ultimaJanela = -1;
export async function codigoNovo(secret: string): Promise<string> {
  let janela = Math.floor(Date.now() / 30000);
  if (janela === ultimaJanela) {
    const espera = (janela + 1) * 30000 - Date.now() + 500;
    await new Promise((r) => setTimeout(r, espera));
    janela = Math.floor(Date.now() / 30000);
  }
  ultimaJanela = janela;
  return totp(secret);
}
