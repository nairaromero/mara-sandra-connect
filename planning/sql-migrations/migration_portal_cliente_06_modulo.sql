-- Portal do cliente (fase 0) — parte 6/6: módulo do escritório (liga/desliga).
--
-- "Cada escritório opta por ter ou não" = módulo de escritorio_integracoes
-- (tipo portal_cliente, ativo), igual ZapSign/Legalmail. Sem credencial externa:
-- config guarda os ajustes. tem("portal_cliente") = linha existe E ativo (D7).

-- 1) CHECK: acrescenta 'portal_cliente' de forma ADITIVA (não hard-coda a lista
--    inteira — mesmo padrão do migration_zapsign_assinaturas). Hard-codar
--    estreitaria em silêncio um tipo que staging/prod tenha derivado.
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(oid) into v_def
    from pg_constraint
   where conrelid = 'public.escritorio_integracoes'::regclass and conname = 'escritorio_integracoes_tipo_check';
  if v_def is null then
    raise exception 'escritorio_integracoes_tipo_check não existe: confira a tabela antes de rodar';
  end if;
  if position('portal_cliente' in v_def) > 0 then
    return;
  end if;
  if position('ARRAY[' in v_def) = 0 then
    raise exception 'escritorio_integracoes_tipo_check fora do formato esperado: %', v_def;
  end if;
  v_def := replace(v_def, 'ARRAY[', 'ARRAY[''portal_cliente''::text, ');
  alter table public.escritorio_integracoes drop constraint escritorio_integracoes_tipo_check;
  execute 'alter table public.escritorio_integracoes add constraint escritorio_integracoes_tipo_check ' || v_def;
end $$;

-- 2) minhas_integracoes: módulo sem segredo conta como "configurada" quando a
--    linha existe. Resto idêntico ao original (legado só-interno do padrão_sistema).
create or replace function public.minhas_integracoes()
 returns table(tipo text, ativo boolean, configurada boolean, legado boolean)
 language sql stable security definer set search_path to 'public', 'private', 'pg_temp'
as $function$
  with esc as (select private.escritorio_ativo() as id),
  proprias as (
    select i.tipo,
           i.ativo,
           (i.segredo_definido_em is not null or i.tipo = 'portal_cliente') as configurada,
           false as legado
      from public.escritorio_integracoes i, esc
     where i.escritorio_id = esc.id
  ),
  legado as (
    select t.tipo, true as ativo, true as configurada, true as legado
      from (values ('legalmail'), ('ti')) as t(tipo), esc
      join public.escritorios e on e.id = esc.id
     where e.padrao_sistema
       and not exists (select 1 from proprias p where p.tipo = t.tipo)
  )
  select * from proprias
  union all
  select * from legado
$function$;

grant execute on function public.minhas_integracoes() to authenticated;
