-- ============================================================================
-- 2FA obrigatório · 01 · chave liga/desliga (#261)
--
-- Molde: migration_rbac_11_qg_aal2 (qg_exigir_aal2). Diferença importante: esta
-- chave nasce DESLIGADA ('false') em TODO ambiente. Ligar é passo deliberado —
-- primeiro no staging para validar, e em produção só quando a Naira aprovar,
-- e sempre DEPOIS de o "Redefinir 2FA" (edge redefinir-2fa) estar no ar, para
-- ninguém ficar trancado do lado de fora.
--   staging/prod: update public.app_config set valor = 'true' where chave = 'mfa_obrigatorio';
--
-- Lida SÓ dentro de função SECURITY DEFINER (app_config tem RLS sem policy).
-- Pré-requisito no Supabase: MFA TOTP habilitado (Authentication → Multi-factor).
-- Idempotente.
-- ============================================================================

insert into public.app_config (chave, valor)
values ('mfa_obrigatorio', 'false')
on conflict (chave) do nothing;
