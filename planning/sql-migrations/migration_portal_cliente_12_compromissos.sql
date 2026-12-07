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
      and c.escritorio_id = (select private.escritorio_ativo())
      and (public.is_interno() or c.parceiro_id = auth.uid() or public.caso_do_cliente(c.id))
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
