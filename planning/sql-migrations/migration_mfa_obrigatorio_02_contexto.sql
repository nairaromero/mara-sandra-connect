-- ============================================================================
-- 2FA obrigatório · 02 · obrigação, contexto da sessão e status (#261)
--
-- private.exige_2fa(): a FONTE ÚNICA de "esta pessoa precisa de 2FA" — chave
--   ligada E a pessoa tem vínculo ativo como interno OU parceiro. Cliente
--   (portal) fica de FORA. Lê membros/papeis DIRETO, sem passar por
--   escritorio_ativo(): meu_vinculo() chama escritorio_ativo(), então usá-lo
--   aqui (ou no guard do escritorio_ativo) seria recursão; e a obrigação não
--   pode depender do AAL (um interno em AAL1 continua obrigado).
--
-- public.meu_2fa(): espelho de qg_eu() para o PRODUTO — diz à tela se a sessão
--   precisa do 2FA (exige), o aal atual e se já há fator verificado. A decisão
--   vem do servidor, não do AAL do cliente.
--
-- public.status_2fa_do_escritorio(): /equipe e /parceiros mostram quem tem /
--   está sem 2FA. Só admin (quem gerencia acesso e redefine o fator).
--
-- Idempotente.
-- ============================================================================

create or replace function private.exige_2fa()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select
    coalesce((select valor from public.app_config where chave = 'mfa_obrigatorio'), 'false') = 'true'
    and exists (
      select 1
        from public.membros m
        join public.papeis p on p.id = m.papel_id
       where m.usuario_id = (select auth.uid())
         and m.status = 'ativo'
         and p.tipo_acesso in ('interno', 'parceiro')
    )
$function$;

create or replace function public.meu_2fa()
returns table(exige boolean, aal text, tem_fator boolean)
language sql
stable
security definer
set search_path to ''
as $function$
  select
    private.exige_2fa(),
    coalesce(auth.jwt() ->> 'aal', 'aal1'),
    exists (
      select 1 from auth.mfa_factors f
      where f.user_id = (select auth.uid()) and f.status = 'verified'
    )
$function$;

grant execute on function public.meu_2fa() to authenticated;
-- Tira o EXECUTE que o Postgres dá a PUBLIC por padrão ao criar a função: RPC de
-- produto não é do anon (mesma regra de meu_contexto/minhas_permissoes).
revoke execute on function public.meu_2fa() from public, anon;

create or replace function public.status_2fa_do_escritorio()
returns table(usuario_id uuid, tem_2fa boolean)
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_esc uuid := private.escritorio_ativo();
begin
  -- Status de 2FA de outra pessoa é dado de acesso: só o admin do escritório vê
  -- (é quem redefine o fator). Fora isso a tela esconde a coluna/botão.
  if not public.is_admin() then
    raise exception 'só o administrador do escritório vê o status de 2FA' using errcode = '42501';
  end if;
  if v_esc is null then
    return;
  end if;
  return query
    select m.usuario_id,
           exists (
             select 1 from auth.mfa_factors f
             where f.user_id = m.usuario_id and f.status = 'verified'
           )
      from public.membros m
     where m.escritorio_id = v_esc and m.status = 'ativo';
end;
$function$;

grant execute on function public.status_2fa_do_escritorio() to authenticated;
revoke execute on function public.status_2fa_do_escritorio() from public, anon;
