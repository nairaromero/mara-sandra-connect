// Textos dos avisos por e-mail da COLETA de documentos do cliente.
//
// Dois sentidos:
//  - pedido ao cliente: o escritório pediu um documento → avisa o CLIENTE.
//  - envio do cliente: o cliente mandou um documento → avisa a EQUIPE.
//
// Módulo PURO (sem Date/Intl/fuso/rede): datas chegam já formatadas, como no
// _shared/lembrete-cliente.ts. A régua e2e/unit/coleta-cliente-email.test.ts prova.

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function layout(opts: { marcaNome: string; titulo: string; corpoHtml: string; botaoTexto: string; link: string }): string {
  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8" /><title>${esc(opts.titulo)}</title></head>
<body style="margin:0;padding:0;background:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1f2937;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f9;padding:24px 0;"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:8px;border:1px solid #e5e7eb;overflow:hidden;">
      <tr><td style="padding:24px 24px 0 24px;">
        <h1 style="margin:0 0 4px 0;font-size:18px;font-weight:600;color:#111827;">${esc(opts.marcaNome)}</h1>
        <p style="margin:0;font-size:13px;color:#6b7280;">Legal Connect</p>
      </td></tr>
      <tr><td style="padding:0 24px;"><hr style="border:0;border-top:1px solid #e5e7eb;margin:16px 0;"/></td></tr>
      <tr><td style="padding:0 24px;">
        ${opts.corpoHtml}
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px 0;"><tr>
          <td bgcolor="#1f2937" style="border-radius:6px;">
            <a href="${opts.link}" target="_blank" rel="noopener" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:600;color:#fff;text-decoration:none;border-radius:6px;">${esc(opts.botaoTexto)}</a>
          </td>
        </tr></table>
        <p style="margin:0 0 24px 0;font-size:12px;color:#3b82f6;word-break:break-all;">${opts.link}</p>
      </td></tr>
      <tr><td style="padding:16px 24px 24px 24px;border-top:1px solid #e5e7eb;">
        <p style="margin:0;font-size:12px;color:#9ca3af;line-height:1.5;">Este e-mail foi enviado automaticamente.</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

export interface EmailMontado { assunto: string; html: string; texto: string; }

// Avisa o CLIENTE que o escritório pediu um documento.
// cobranca=true → mesmo pedido, tom de LEMBRETE (o escritório está cobrando um
// documento ainda pendente). Mesma fonte, só muda a abertura e o assunto.
export function montarPedidoAoCliente(opts: {
  clienteNome: string | null;
  documentos: string;        // "Comprovante de residência, CNIS"
  prazo: string | null;      // "16/12/2026" (já formatado) ou null
  marcaNome: string;
  link: string;              // link do portal
  cobranca?: boolean;
  senha?: boolean;           // pedido de TROCA DA SENHA do Meu INSS (não é documento)
}): EmailMontado {
  const nome = (opts.clienteNome ?? "").trim() || "você";
  const prazoLinha = opts.prazo ? ` O prazo para enviar é ${esc(opts.prazo)}.` : "";
  const prazoTexto = opts.prazo ? ` O prazo para enviar é ${opts.prazo}.` : "";

  // Pedido de troca da senha do Meu INSS: o cliente entra no portal e informa a
  // nova senha (write-only). Nunca pedimos a senha por e-mail/mensagem.
  if (opts.senha) {
    const pz = opts.prazo ? ` O prazo é ${esc(opts.prazo)}.` : "";
    const pzT = opts.prazo ? ` O prazo é ${opts.prazo}.` : "";
    const fraseHtml = `O escritório precisa que você <strong>troque a senha do seu Meu INSS</strong> e informe a nova senha com segurança.${pz} É só entrar no portal, pelo botão abaixo — nunca envie a senha por e-mail ou mensagem.`;
    const fraseTexto = `O escritório precisa que você troque a senha do seu Meu INSS e informe a nova senha com segurança.${pzT} Entre no portal (link abaixo) — nunca envie a senha por e-mail ou mensagem.`;
    const corpo = `
    <p style="margin:0 0 12px 0;font-size:15px;">Olá, <strong>${esc(nome)}</strong>.</p>
    <p style="margin:0 0 16px 0;font-size:15px;line-height:1.5;">${fraseHtml}</p>`;
    return {
      assunto: `Troca da senha do Meu INSS — ${opts.marcaNome}`,
      html: layout({ marcaNome: opts.marcaNome, titulo: "Troca de senha solicitada", corpoHtml: corpo, botaoTexto: "Informar no portal", link: opts.link }),
      texto: [`Olá, ${nome}.`, "", fraseTexto, "Entre no portal:", opts.link, "", "--", opts.marcaNome].join("\n"),
    };
  }
  const fraseHtml = opts.cobranca
    ? `Passando para lembrar: ainda precisamos de um documento seu — <strong>${esc(opts.documentos)}</strong>.${prazoLinha} Você pode enviar pelo portal, pelo botão abaixo.`
    : `O escritório precisa de um documento seu: <strong>${esc(opts.documentos)}</strong>.${prazoLinha} Você pode enviar pelo portal, pelo botão abaixo.`;
  const fraseTexto = opts.cobranca
    ? `Passando para lembrar: ainda precisamos de um documento seu — ${opts.documentos}.${prazoTexto}`
    : `O escritório precisa de um documento seu: ${opts.documentos}.${prazoTexto}`;
  const titulo = opts.cobranca ? "Lembrete de documento pendente" : "Documento solicitado";
  const corpo = `
    <p style="margin:0 0 12px 0;font-size:15px;">Olá, <strong>${esc(nome)}</strong>.</p>
    <p style="margin:0 0 16px 0;font-size:15px;line-height:1.5;">${fraseHtml}</p>`;
  return {
    assunto: opts.cobranca
      ? `Lembrete: documento pendente — ${opts.documentos}`
      : `Documento solicitado — ${opts.documentos}`,
    html: layout({ marcaNome: opts.marcaNome, titulo, corpoHtml: corpo, botaoTexto: "Enviar pelo portal", link: opts.link }),
    texto: [
      `Olá, ${nome}.`, "",
      fraseTexto,
      "Envie pelo portal:", opts.link, "", "--", opts.marcaNome,
    ].join("\n"),
  };
}

// Avisa a EQUIPE que o cliente enviou um documento.
export function montarEnvioDaEquipe(opts: {
  equipeNome: string | null;
  clienteNome: string | null;
  documentoNome: string;
  espontaneo: boolean;
  marcaNome: string;
  link: string;              // link do caso
}): EmailMontado {
  const nome = (opts.equipeNome ?? "").trim() || "equipe";
  const cliente = (opts.clienteNome ?? "").trim() || "o cliente";
  const contexto = opts.espontaneo ? "enviou um documento pelo portal" : "atendeu um pedido de documento";
  const corpo = `
    <p style="margin:0 0 12px 0;font-size:15px;">Olá, <strong>${esc(nome)}</strong>.</p>
    <p style="margin:0 0 16px 0;font-size:15px;line-height:1.5;"><strong>${esc(cliente)}</strong> ${contexto}: <strong>${esc(opts.documentoNome)}</strong>. Confira na tarefa de acompanhamento do caso.</p>`;
  return {
    assunto: `Documento do cliente — ${cliente}`,
    html: layout({ marcaNome: opts.marcaNome, titulo: "Documento enviado pelo cliente", corpoHtml: corpo, botaoTexto: "Abrir o caso", link: opts.link }),
    texto: [
      `Olá, ${nome}.`, "",
      `${cliente} ${contexto}: ${opts.documentoNome}. Confira na tarefa de acompanhamento do caso.`,
      opts.link, "", "--", opts.marcaNome,
    ].join("\n"),
  };
}
