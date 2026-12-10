// Régua dos avisos por e-mail da COLETA (pedido→cliente, envio→equipe).
//   bun test e2e/unit/coleta-cliente-email.test.ts
// Puro: sem banco, rede nem .env.
import { describe, expect, test } from "bun:test";
import { montarEnvioDaEquipe, montarPedidoAoCliente } from "../../supabase/functions/_shared/coleta-cliente-email";

describe("pedido → avisa o cliente", () => {
  const m = montarPedidoAoCliente({
    clienteNome: "Maria da Silva",
    documentos: "Comprovante de residência, CNIS",
    prazo: "16/12/2026",
    marcaNome: "Canário Advocacia",
    link: "https://app.exemplo/portal",
  });
  test("fala COM o cliente e traz os documentos + prazo", () => {
    expect(m.texto).toContain("Maria da Silva");
    expect(m.texto).toContain("Comprovante de residência, CNIS");
    expect(m.texto).toContain("16/12/2026");
    expect(m.html).toContain("Enviar pelo portal");
    expect(m.html).toContain("https://app.exemplo/portal");
    expect(m.assunto).toContain("Comprovante de residência");
  });
  test("sem prazo não inventa data", () => {
    const s = montarPedidoAoCliente({ clienteNome: null, documentos: "RG", prazo: null, marcaNome: "X", link: "l" });
    expect(s.texto).not.toContain("prazo");
    expect(s.texto).toContain("você"); // nome ausente vira genérico
  });

  test("cobrança: mesmo pedido, tom de lembrete", () => {
    const base = { clienteNome: "Maria da Silva", documentos: "CNIS", prazo: "16/12/2026", marcaNome: "Canário", link: "https://app.exemplo/portal" };
    const normal = montarPedidoAoCliente(base);
    const cob = montarPedidoAoCliente({ ...base, cobranca: true });
    // tom de lembrete, mas ainda o mesmo pedido (documento + link + prazo)
    expect(cob.assunto).toContain("Lembrete");
    expect(cob.texto.toLowerCase()).toContain("lembrar");
    expect(cob.texto).toContain("CNIS");
    expect(cob.texto).toContain("16/12/2026");
    expect(cob.html).toContain("Enviar pelo portal");
    expect(cob.html).toContain("https://app.exemplo/portal");
    // diferente do pedido normal
    expect(cob.assunto).not.toBe(normal.assunto);
    expect(normal.assunto).not.toContain("Lembrete");
  });
});

describe("envio → avisa a equipe", () => {
  test("espontâneo e atendido mudam a frase", () => {
    const esp = montarEnvioDaEquipe({ equipeNome: "Diego", clienteNome: "Maria", documentoNome: "extrato.pdf", espontaneo: true, marcaNome: "Canário", link: "https://app/casos/1" });
    expect(esp.texto).toContain("Diego");
    expect(esp.texto).toContain("Maria");
    expect(esp.texto).toContain("extrato.pdf");
    expect(esp.texto).toContain("enviou um documento");
    expect(esp.html).toContain("https://app/casos/1");

    const ped = montarEnvioDaEquipe({ equipeNome: null, clienteNome: "Maria", documentoNome: "cnis.pdf", espontaneo: false, marcaNome: "Canário", link: "l" });
    expect(ped.texto).toContain("atendeu um pedido");
    expect(ped.texto).toContain("equipe"); // nome ausente vira genérico
  });
});

test("escapa HTML (sem XSS)", () => {
  const m = montarPedidoAoCliente({ clienteNome: "<b>x</b>", documentos: "<i>doc</i>", prazo: null, marcaNome: "M", link: "l" });
  expect(m.html).not.toContain("<b>x</b>");
  expect(m.html).toContain("&lt;b&gt;");
});
