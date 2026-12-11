-- Portal do cliente (fase 1) — perícias do cliente.
--
-- pericias_do_caso é SECURITY DEFINER e autoriza o CHAMADOR no CTE `acesso`
-- (interno ou parceiro do caso). Adiciona o cliente dono do caso — por
-- caso_do_cliente(), que já confere escritório, titularidade e o módulo ligado.
-- Reproduz o corpo vivo (pg_get_functiondef); muda só a linha do `acesso`.
-- (Ao promover ao staging, partir do pg_get_functiondef de lá, como manda o CLAUDE.md.)
-- NOTA: este corpo é SUBSTITUÍDO adiante no mesmo lote (migration 12), onde
-- pericias_do_caso passa a DELEGAR para compromissos_do_caso (fonte única).
-- Mantido aqui só para a função existir antes da 12; o acesso já usa o helper.
create or replace function public.pericias_do_caso(p_caso_id uuid)
 returns table(fonte text, id uuid, caso_id uuid, titulo text, start_at timestamp with time zone, end_at timestamp with time zone, local text, natureza text)
 language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with acesso as (
    select c.id
    from public.casos c
    where c.id = p_caso_id
      and private.caso_acessivel_por_mim(c.id)
  )
  select
    'evento'::text as fonte,
    e.id, e.caso_id, e.titulo, e.start_at, e.end_at, e.local,
    case
      when e.processo_judicial_id is not null then 'judicial'
      when e.processo_admin_id is not null then 'admin'
      when e.titulo ~* 'judicial' then 'judicial'
      when e.titulo ~* 'inss' then 'admin'
      else null
    end as natureza
  from public.agenda_eventos e
  join acesso a on a.id = e.caso_id
  where e.tipo = 'pericia'
    and e.restrito_a is null
  union all
  select
    'tarefa'::text as fonte,
    t.id, t.caso_id, t.titulo,
    t.due_at as start_at,
    t.due_at as end_at,     -- tarefa não tem hora de fim; front trata por dia
    null::text as local,
    case
      when t.processo_judicial_id is not null then 'judicial'
      when t.processo_admin_id is not null then 'admin'
      when t.titulo ~* 'judicial' then 'judicial'
      when t.titulo ~* 'inss' then 'admin'
      else null
    end as natureza
  from public.tarefas t
  join acesso a on a.id = t.caso_id
  where t.tipo = 'pericia'
    and t.status in ('a_fazer', 'fazendo')
    and t.due_at is not null
    and (
      (t.metadata->>'pericia_evento')::boolean is true
      or (
        t.metadata->>'pericia_evento' is null
        and t.titulo !~* '(acompanh|contatar|resultado|ligar|compareceu|agendamento de)'
      )
    )
  order by 5
$function$;
