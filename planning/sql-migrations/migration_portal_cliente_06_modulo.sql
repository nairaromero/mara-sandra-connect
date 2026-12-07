-- Portal do cliente (fase 0) — parte 6/6: módulo do escritório (liga/desliga).
--
-- "Cada escritório opta por ter ou não" = módulo de escritorio_integracoes
-- (tipo portal_cliente, ativo), igual ZapSign/Legalmail. Sem credencial externa:
-- config guarda os ajustes. tem("portal_cliente") = linha existe E ativo (D7).

-- 1) CHECK: adiciona 'portal_cliente'.
alter table public.escritorio_integracoes
  drop constraint if exists escritorio_integracoes_tipo_check;
alter table public.escritorio_integracoes
  add constraint escritorio_integracoes_tipo_check
  check (tipo = any (array['zapsign','whatsapp','legalmail','ti','djen','ia','portal_cliente']::text[]));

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
