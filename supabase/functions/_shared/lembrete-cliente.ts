// Texto do LEMBRETE de compromisso enviado ao CLIENTE por e-mail (fase 2 do
// portal). Módulo PURO (sem import) — a edge lembrete-cliente usa, e a régua
// e2e/unit/lembrete-cliente.test.ts cobre, sem banco/rede. O e-mail em si sai
// pela fonte única _shared/email.ts; aqui só o conteúdo.
//
// A data/hora vem JÁ FORMATADA em Brasília do SQL (compromisso_quando_br): este
// módulo é Deno e não pode importar src/lib/fuso, então nunca escreve o fuso à
// mão (igual ao texto do parceiro, montado no SQL).
//
// Diferente do texto do PARCEIRO (dirigido ao parceiro, "confirmar que o cliente
// comparecerá"): este fala COM o cliente.

export interface DadosLembrete {
  nome: string | null;
  tipo: "pericia" | "audiencia";
  natureza?: string | null; // 'judicial' | 'admin' — só para rotular a perícia
  quando: string; // já formatado em Brasília pelo SQL, ou "a confirmar"
  local: string | null;
  tipo_beneficio?: string | null;
  marca_nome: string; // nome do escritório, para a assinatura
}

/** Rótulo do compromisso para o cliente. */
export function rotuloCompromisso(tipo: "pericia" | "audiencia", natureza?: string | null): string {
  if (tipo === "audiencia") return "audiência";
  return natureza === "judicial" ? "perícia médica (judicial)" : "perícia médica (INSS)";
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Monta assunto + html + texto do lembrete. Puro e determinístico. */
export function montarLembreteCliente(d: DadosLembrete): { assunto: string; html: string; texto: string } {
  const rotulo = rotuloCompromisso(d.tipo, d.natureza);
  const quando = (d.quando ?? "").trim() || "a confirmar";
  const temData = quando !== "a confirmar";
  const nome = (d.nome ?? "").trim().split(/\s+/)[0] || "";
  const ola = nome ? `Olá, ${nome}.` : "Olá.";
  const local = (d.local ?? "").trim();

  const orient = d.tipo === "audiencia"
    ? ["Chegue com 30 minutos de antecedência", "Leve um documento oficial com foto", "Vista-se de forma adequada para o ato", "Se houver testemunhas, elas também devem chegar antes"]
    : ["Chegue com 25 minutos de antecedência", "Leve um documento oficial com foto", "Leve TODOS os laudos, exames, atestados e receitas (originais)"];

  // "DD/MM" para o assunto (quando começa com DD/MM/AAAA).
  const assunto = `Lembrete: sua ${d.tipo === "audiencia" ? "audiência" : "perícia"}${temData ? ` em ${quando.slice(0, 5)}` : ""}`;

  const texto =
    `${ola}\n\n` +
    `Passando para lembrar da sua ${rotulo} que está chegando:\n\n` +
    `Data: ${quando}\n` +
    (local ? `Local: ${local}\n` : "") +
    `\nPara o dia:\n` + orient.map((o) => `• ${o}`).join("\n") +
    `\n\nQualquer dúvida, fale com o escritório.\n${d.marca_nome}\n\n` +
    `Você recebe estes lembretes porque tem acesso ao portal do cliente. Pode desligá-los no portal, em "Lembretes".`;

  const html =
    `<div style="font-family:ui-sans-serif,system-ui,Arial,sans-serif;font-size:15px;color:#111;line-height:1.5">` +
    `<p>${esc(ola)}</p>` +
    `<p>Passando para lembrar da sua <strong>${esc(rotulo)}</strong> que está chegando:</p>` +
    `<p style="margin:16px 0;padding:12px 16px;background:#f6f6f4;border-radius:8px">` +
    `📅 <strong>Data:</strong> ${esc(quando)}` +
    (local ? `<br>📍 <strong>Local:</strong> ${esc(local)}` : "") +
    `</p>` +
    `<p><strong>Para o dia:</strong></p><ul>` + orient.map((o) => `<li>${esc(o)}</li>`).join("") + `</ul>` +
    `<p>Qualquer dúvida, fale com o escritório.<br>${esc(d.marca_nome)}</p>` +
    `<hr style="border:none;border-top:1px solid #e5e5e5;margin:20px 0">` +
    `<p style="font-size:12px;color:#777">Você recebe estes lembretes porque tem acesso ao portal do cliente. Pode desligá-los no portal, em “Lembretes”.</p>` +
    `</div>`;

  return { assunto, html, texto };
}
