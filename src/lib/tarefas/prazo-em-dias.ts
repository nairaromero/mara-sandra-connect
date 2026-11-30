// Prazo de "tantos dias a partir de hoje" — o ÚNICO jeito de a tela calcular
// um. Antes havia `Date.now() + n * 86400_000` espalhado por uma dúzia de
// componentes, cada um caindo (ou não) no fim de semana do seu jeito.
//
// A conta é a do escritório (`@shared/prazos`): começa no próximo dia útil;
// sábado/domingo voltam para a sexta. O banco ainda garante o fim de semana na
// gravação (gatilho `zz_prazo_fora_do_fds`) — isto aqui é para a data já sair
// certa da tela, igual à que o robô do INSS e o banco calculam.

import { diaDoPrazo } from "@shared/prazos";
import { hojeChaveBR, instanteBR, partesBR } from "@/lib/fuso";

/** Vence daqui a `dias`, às `hora`:`minuto` de Brasília (padrão 09:00). */
export function prazoEmDias(dias: number, hora = 9, minuto = 0): string {
  const [y, m, d] = diaDoPrazo(hojeChaveBR(), dias).split("-").map(Number);
  return instanteBR(y, m, d, hora, minuto).toISOString();
}

/** Vence daqui a `dias`, no horário de AGORA (para "amanhã a esta hora"). */
export function prazoEmDiasNesteHorario(dias: number): string {
  const agora = new Date();
  const p = partesBR(agora);
  const [y, m, d] = diaDoPrazo(hojeChaveBR(), dias).split("-").map(Number);
  return instanteBR(y, m, d, p.hora, p.min).toISOString();
}
