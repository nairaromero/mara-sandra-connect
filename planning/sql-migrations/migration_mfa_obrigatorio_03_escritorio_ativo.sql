-- ============================================================================
-- 2FA obrigatório · 03 · trava no banco via private.escritorio_ativo() (#261)
--
-- A trava do 2FA que FALTAVA no produto (o QG já tinha, em private.exigir_staff).
-- Entra no chokepoint único: escritorio_ativo() é o que todo RLS de domínio usa
-- para isolar por escritório, e "inválido → NULL (nada visível)" já é o contrato
-- dela. Com a chave mfa_obrigatorio ligada e a sessão sem AAL2, retorna NULL →
-- nenhum dado de domínio visível nem gravável, para interno e parceiro, numa
-- mudança só. O caminho das edge functions (service_role ignora RLS) é fechado
-- à parte, no túnel exigirUsuario (_shared/auth.ts). O QG (exigir_staff) não é
-- tocado.
--
-- ORDEM: esta migration REQUER a _02 (usa private.exige_2fa). Aplicar sempre
-- 01 → 02 → 03. Rodar a 03 sem a 02 faz escritorio_ativo() lançar em TODA
-- avaliação de RLS (o sistema inteiro cai, não é no-op). Nunca reverter a 02
-- deixando a 03 no ar.
--
-- Corpo copiado do pg_get_functiondef de PRODUÇÃO (md5 7c029f7d60021e6c175d5a415b6ead27,
-- idêntico no staging em 2026-12-11) + o guard no topo. NÃO reescrever a partir de
-- migration velha (migration_rbac_01): migrations posteriores podem ter mexido nela.
-- Idempotente (create or replace).
-- ============================================================================

create or replace function private.escritorio_ativo()
 returns uuid
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_hdr text;
  v_esc uuid;
begin
  if v_uid is null then
    return null;
  end if;

  -- 2FA obrigatório (#261): quem é obrigado (interno/parceiro, chave ligada) e
  -- está sem AAL2 não enxerga escritório nenhum. Trava de banco, não só de tela.
  -- Ordem de propósito: o teste de AAL vem primeiro, então sessão AAL2 (o estado
  -- normal depois do portão) nem chama private.exige_2fa() — custo zero no banco.
  -- exige_2fa() lê membros/papeis direto (NÃO meu_vinculo, que chamaria de volta
  -- escritorio_ativo e recursionaria) e exclui o cliente do portal.
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' and private.exige_2fa() then
    return null;
  end if;

  begin
    v_hdr := nullif(btrim(current_setting('request.headers', true)::json ->> 'x-escritorio-id'), '');
  exception when others then
    v_hdr := null;
  end;

  -- Header presente decide sozinho: inválido é NULO, nunca cai para outro
  -- escritório (senão um id forjado viraria "o que der").
  if v_hdr is not null then
    begin
      v_esc := v_hdr::uuid;
    exception when others then
      return null;
    end;
    if private.pode_entrar(v_uid, v_esc) then
      return v_esc;
    end if;
    return null;
  end if;

  select u.escritorio_ativo_id into v_esc from public.usuarios u where u.id = v_uid;
  if v_esc is not null and private.pode_entrar(v_uid, v_esc) then
    return v_esc;
  end if;

  select case when count(*) = 1 then (array_agg(m.escritorio_id))[1] end
    into v_esc
    from public.membros m
    join public.escritorios e on e.id = m.escritorio_id
   where m.usuario_id = v_uid and m.status = 'ativo' and e.status = 'ativo';
  return v_esc;
end;
$function$;
