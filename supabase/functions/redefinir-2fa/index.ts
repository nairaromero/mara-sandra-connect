// supabase/functions/redefinir-2fa/index.ts
//
// "Redefinir 2FA" do admin do escritório (#261). Apaga os fatores TOTP de uma
// pessoa do MESMO escritório, para quem perdeu o aparelho: no próximo login o
// portão de 2FA força o cadastro de um fator novo.
//
// Supabase não tem códigos de recuperação (backup codes) no TOTP, então a
// recuperação é esta — feita por um administrador, nunca pela própria pessoa.
//
// Body: { usuario_id }
// Auth: admin do escritório ativo (exigirUsuario já exige AAL2 quando a chave
//   mfa_obrigatorio está ligada — o próprio admin precisa ter passado pelo 2FA).
// Alcance: só membro do escritório ativo (confirmado pela RLS da sessão do
//   admin, igual ao exigirRecurso). Auditado ("membro.2fa_redefinido").

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { exigirUsuario, respostaOptions } from "../_shared/auth.ts";
import { auditar } from "../_shared/auditoria.ts";
import { jsonResponse } from "../_shared/cors.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") return respostaOptions();
  if (req.method !== "POST") return jsonResponse({ error: "método não permitido" }, 405);

  // Só admin do escritório ativo. (interno; parceiro nunca é admin.)
  const quem = await exigirUsuario(req, { admin: true });
  if (quem instanceof Response) return quem;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "body json inválido" }, 400);
  }
  const alvo = String(body.usuario_id ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(alvo)) {
    // uuid canônico: um id torto vira 400 (não um 503 de erro de cast lá no .eq).
    return jsonResponse({ error: "usuario_id inválido" }, 400);
  }

  // O alvo tem que ser do MESMO escritório. A pergunta é feita com a SESSÃO do
  // admin: a RLS de `membros` isola por escritório, então uma pessoa de outro
  // escritório responde "não encontrado", igual a um id que não existe.
  const { data: membro, error: erroMembro } = await quem.rls
    .from("membros").select("usuario_id").eq("usuario_id", alvo).maybeSingle();
  if (erroMembro) {
    console.error("redefinir-2fa: falha ao conferir o vínculo", erroMembro.message);
    return jsonResponse({ error: "falha ao verificar o acesso ao registro" }, 503);
  }
  if (!membro) return jsonResponse({ error: "registro não encontrado" }, 404);

  // Lista e apaga os fatores pela Admin API (service role). Sem fator = idempotente.
  const { data: lista, error: erroLista } = await quem.admin.auth.admin.mfa.listFactors({ userId: alvo });
  if (erroLista) {
    console.error("redefinir-2fa: listFactors", erroLista.message);
    return jsonResponse({ error: "não consegui ler os fatores da pessoa" }, 502);
  }
  const fatores = lista?.factors ?? [];

  // Trilha: mudança de acesso audita (migration_rbac_25). tipo_ator/ator/escritório
  // vêm do `quem` — o túnel não deixa forjar. Registra o que FOI removido, mesmo
  // se um deleteFactor falhar no meio (senão a remoção parcial fica sem rastro).
  let removidos = 0;
  const trilha = (parcial: boolean) =>
    auditar(quem, {
      acao: "membro.2fa_redefinido",
      recurso: "usuarios",
      recurso_id: alvo,
      detalhes: { fatores_removidos: removidos, ...(parcial ? { parcial: true } : {}) },
    });

  for (const f of fatores) {
    const { error } = await quem.admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: alvo });
    if (error) {
      console.error("redefinir-2fa: deleteFactor", f.id, error.message);
      if (removidos > 0) await trilha(true);
      return jsonResponse({ error: "falha ao remover um fator", removidos }, 502);
    }
    removidos++;
  }

  await trilha(false);
  return jsonResponse({ ok: true, removidos });
});
