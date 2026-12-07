// Nome do fator TOTP no cadastro. Precisa ser ÚNICO por pessoa: o Supabase
// recusa dois fatores com o mesmo friendly name ("A factor with the friendly
// name ... already exists"). Truncar o ISO no minuto (slice(0, 16)) deixava o
// nome igual para dois enroll no mesmo minuto — e, quando a limpeza do fator
// pendente corria com um novo enroll, o segundo colidia e a tela travava sem
// QR. Agora o nome carrega o timestamp completo (com milissegundos) e um
// sufixo aleatório, então nunca repete. Módulo puro (sem Supabase) de propósito:
// a régua `e2e/unit/mfa-nome-unico.test.ts` o importa e roda sem banco nem .env.
export function nomeDeFator(agora: Date = new Date(), token: string = crypto.randomUUID()): string {
  return `Autenticador ${agora.toISOString()} ${token.slice(0, 8)}`;
}
