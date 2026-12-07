-- Portal do cliente (fase 1.2) — próximos COMPROMISSOS do cliente (perícia E
-- audiência), não só perícia.
--
-- O portal mostrava só perícia (pericias_do_caso filtra tipo='pericia'). Mas o
-- cliente também é intimado para AUDIÊNCIA. Este RPC é o do PORTAL: perícia +
-- audiência da agenda (e as tarefas de perícia, como pericias_do_caso faz),
-- com um `tipo_evento` para a tela rotular. Não altero pericias_do_caso (usado
-- internamente só para perícia) — um lugar novo, específico do cliente.
--
-- SECURITY DEFINER: autoriza o CHAMADOR (interno, parceiro do caso, ou o cliente
-- dono via caso_do_cliente, que já confere escritório, titularidade e o módulo).
create or replace function public.compromissos_do_caso(p_caso_id uuid)
 returns table(fonte text, id uuid, caso_id uuid, titulo text, start_at timestamptz, end_at timestamptz, local text, tipo_evento text, natureza text)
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
    e.tipo::text as tipo_evento,
    case
      when e.processo_judicial_id is not null then 'judicial'
      when e.processo_admin_id is not null then 'admin'
      when e.titulo ~* 'judicial' then 'judicial'
      when e.titulo ~* 'inss' then 'admin'
      else null
    end as natureza
  from public.agenda_eventos e
  join acesso a on a.id = e.caso_id
  where e.tipo in ('pericia', 'audiencia')
    and e.restrito_a is null
  union all
  select
    'tarefa'::text as fonte,
    t.id, t.caso_id, t.titulo,
    t.due_at as start_at,
    t.due_at as end_at,
    null::text as local,
    'pericia'::text as tipo_evento,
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

revoke execute on function public.compromissos_do_caso(uuid) from public;
grant execute on function public.compromissos_do_caso(uuid) to authenticated;

-- FONTE ÚNICA: pericias_do_caso (migration 07) deixa de ter corpo próprio e
-- DELEGA para compromissos_do_caso (perícia é subconjunto de perícia+audiência).
-- Antes havia dois corpos quase idênticos (o filtro frágil de título e o CASE de
-- natureza em dois lugares) — conserto num lugar valia para os dois. Mantém a
-- assinatura original (sem tipo_evento) para os chamadores internos
-- (bloco-pericia-caso.tsx, specs de RBAC). SUBSTITUI o corpo definido na 07.
create or replace function public.pericias_do_caso(p_caso_id uuid)
 returns table(fonte text, id uuid, caso_id uuid, titulo text, start_at timestamp with time zone, end_at timestamp with time zone, local text, natureza text)
 language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select fonte, id, caso_id, titulo, start_at, end_at, local, natureza
  from public.compromissos_do_caso(p_caso_id)
  where tipo_evento = 'pericia'
  order by start_at
$function$;
