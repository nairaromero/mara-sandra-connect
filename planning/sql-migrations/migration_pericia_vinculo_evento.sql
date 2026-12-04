-- A tarefa da perícia age sobre A PERÍCIA A QUE ESTÁ LIGADA — e só sobre ela.
--
-- Depois da revisão do lote (30/11/2026), com a Naira:
--  "Quando a gente agenda uma perícia, duas tarefas nascem, e elas estão
--   linkadas à perícia."
-- O vínculo (`tarefas.metadata.evento_id`) existe desde o PR #560 para as
-- tarefas novas. Esta migration:
--
--  1. liga as tarefas ABERTAS antigas à perícia delas (mesmo caso, mesmo
--     processo, mesma data) e grava o offset que faltava;
--  2. troca as duas funções da migration_pericia_consequencias_escopo, que
--     alcançavam mais que o necessário (a revisão mostrou: aceitavam qualquer
--     compromisso, qualquer tarefa como "chave" e o prazo que a tela mandasse):
--       - `concluir_pericia_da_tarefa(tarefa, justificativa)`: só a tarefa de
--         confirmar comparecimento, só o evento a que ela está ligada. Sem
--         adivinhar "a única aberta". Perícia que AINDA NÃO ACONTECEU só é
--         encerrada com justificativa;
--       - `reancorar_tarefas_do_evento(evento)`: uma chamada, só perícia e
--         audiência, só as tarefas ligadas — e o prazo novo é calculado AQUI
--         (`private.prazo_ancorado`), não enviado pela tela;
--  3. excluir perícia ou audiência exige motivo, como excluir tarefa:
--     `excluir_evento_com_motivo` registra no caso, leva junto as tarefas
--     abertas ligadas (com o mesmo motivo, no log de exclusões) e um gatilho
--     recusa o DELETE direto de quem está logado.
--
-- Idempotente.

-- ---------------------------------------------------------------------------
-- Prazo de tarefa ancorada num compromisso — espelho de calcularDueAtRelativo
-- (src/lib/agenda/helpers.ts), que segue sendo quem calcula na CRIAÇÃO.
-- A prova de que os dois dão igual: e2e/tests/pericia-remarcada-tarefas.spec.ts.
-- ---------------------------------------------------------------------------
create or replace function private.prazo_ancorado(
  p_start timestamptz,
  p_ancora text,
  p_offset int
) returns timestamptz
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  v_local timestamp;
  v_dow   int;
begin
  if p_start is null or p_offset is null then return null; end if;
  if p_ancora = 'agenda' then
    -- data do compromisso + offset, mesmo horário; fim de semana vai para a
    -- segunda (nunca para antes do compromisso).
    v_local := (p_start at time zone 'America/Sao_Paulo') + make_interval(days => p_offset);
    v_dow := extract(isodow from v_local)::int;
    if v_dow = 6 then v_local := v_local + interval '2 days';
    elsif v_dow = 7 then v_local := v_local + interval '1 day';
    end if;
    return v_local at time zone 'America/Sao_Paulo';
  elsif p_ancora = 'sexta_antes_agenda' then
    -- sexta anterior ao compromisso (se ele é numa sexta, a da semana antes),
    -- 09:00 de Brasília, + offset.
    v_local := date_trunc('day', p_start at time zone 'America/Sao_Paulo') + interval '9 hours';
    v_dow := extract(isodow from v_local)::int;  -- 1=seg … 5=sex, 6=sáb, 7=dom
    v_local := v_local - make_interval(days =>
      case v_dow when 5 then 7 when 6 then 1 when 7 then 2 else v_dow + 2 end);
    return (v_local + make_interval(days => p_offset)) at time zone 'America/Sao_Paulo';
  end if;
  return null;
end;
$$;

revoke all on function private.prazo_ancorado(timestamptz, text, int) from public, anon, authenticated;
grant execute on function private.prazo_ancorado(timestamptz, text, int) to service_role;

-- ---------------------------------------------------------------------------
-- 1. Tarefas abertas antigas: ligar à perícia e gravar o offset
-- ---------------------------------------------------------------------------
-- Só quando há UMA perícia/audiência que casa: mesmo caso, mesmos processos e
-- o mesmo instante que a tarefa guardou. O que não casar fica sem vínculo — e
-- sem vínculo ninguém encerra nem remarca nada por ela.
with candidatos as (
  select t.id as tarefa_id, min(e.id::text)::uuid as evento_id, count(*) as n
    from public.tarefas t
    join public.agenda_eventos e
      on e.caso_id = t.caso_id
     and e.tipo in ('pericia', 'audiencia')
     and e.processo_admin_id is not distinct from t.processo_admin_id
     and e.processo_judicial_id is not distinct from t.processo_judicial_id
     and e.start_at = (t.metadata->>'pericia_em')::timestamptz
   where t.status in ('a_fazer', 'fazendo')
     and t.metadata ? 'pericia_em'
     and not (t.metadata ? 'evento_id')
   group by t.id
)
update public.tarefas t
   set metadata = t.metadata || jsonb_build_object('evento_id', c.evento_id)
  from candidatos c
 where c.tarefa_id = t.id and c.n = 1;

-- O offset vem do item do template de onde a tarefa saiu: pelo índice, ou pelo
-- item que tem a mesma marca (tarefa criada pela agenda não gravava o índice).
update public.tarefas t
   set metadata = t.metadata || jsonb_build_object('ancora_offset_dias', o.offset_dias)
  from (
    select a.id,
           (select (i.item->>'offset_dias')::int
              from jsonb_array_elements(tpl.itens) with ordinality as i(item, ord)
             where coalesce(i.item->>'destino', 'tarefa') = 'tarefa'
               and i.item ? 'offset_dias'
               and (
                 (a.metadata ? 'template_item_index'
                    and i.ord - 1 = (a.metadata->>'template_item_index')::int)
                 or (not (a.metadata ? 'template_item_index')
                    and exists (
                      select 1 from jsonb_each(coalesce(i.item->'meta', '{}'::jsonb)) m
                       where m.value = 'true'::jsonb and a.metadata->m.key = 'true'::jsonb))
               )
             order by i.ord
             limit 1) as offset_dias
      from public.tarefas a
      join public.tarefa_templates tpl
        on tpl.escritorio_id = a.escritorio_id
       and tpl.nome = a.metadata->>'template_aplicado'
     where a.status in ('a_fazer', 'fazendo')
       and a.metadata->>'ancora_prazo' in ('agenda', 'sexta_antes_agenda')
       and not (a.metadata ? 'ancora_offset_dias')
  ) o
 where o.id = t.id and o.offset_dias is not null;

-- ---------------------------------------------------------------------------
-- 2a. Respondeu o comparecimento -> a perícia DAQUELA tarefa está encerrada
-- ---------------------------------------------------------------------------
drop function if exists public.concluir_pericia_da_tarefa(uuid, uuid);

create or replace function public.concluir_pericia_da_tarefa(
  p_tarefa_id uuid,
  p_justificativa text default null
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tarefa public.tarefas%rowtype;
  v_evento public.agenda_eventos%rowtype;
  v_just   text := btrim(coalesce(p_justificativa, ''));
begin
  if not public.is_interno() then
    raise exception 'só a equipe interna encerra perícia' using errcode = 'insufficient_privilege';
  end if;
  perform private.exigir_no_escritorio('public.tarefas', p_tarefa_id);

  select * into v_tarefa from public.tarefas where id = p_tarefa_id;
  if v_tarefa.id is null then
    raise exception 'tarefa não encontrada' using errcode = 'no_data_found';
  end if;

  -- A mesma regra da policy de tarefas, sobre a tarefa de quem responde.
  if not (private.tem_permissao('tarefas:gerenciar', 'todos')
          or (private.tem_permissao('tarefas:gerenciar', 'atribuidos')
              and v_tarefa.responsavel_id = auth.uid())) then
    raise exception 'sem permissão para responder esta tarefa' using errcode = '42501';
  end if;
  -- Só a tarefa de confirmar comparecimento é chave para encerrar a perícia.
  if coalesce(v_tarefa.metadata->>'confirmar_comparecimento', '') <> 'true' then
    raise exception 'esta tarefa não é a de confirmar o comparecimento' using errcode = 'P0001';
  end if;

  -- Só o evento a que a tarefa está ligada. Sem vínculo, ou com a perícia já
  -- excluída, não encerra nenhuma outra no lugar.
  if nullif(v_tarefa.metadata->>'evento_id', '') is null then
    return 'sem_pericia';
  end if;
  select * into v_evento
    from public.agenda_eventos
   where id = (v_tarefa.metadata->>'evento_id')::uuid
     and caso_id = v_tarefa.caso_id
     and tipo in ('pericia', 'audiencia')
     for update;
  if v_evento.id is null then
    return 'sem_pericia';
  end if;
  if v_evento.concluido_em is not null then
    return 'ja_concluida';
  end if;

  -- Não tem como comparecer a uma perícia que ainda não aconteceu — a não ser
  -- que algo tenha mudado (antecipação), e aí a pessoa diz o quê.
  if v_evento.start_at > now() and v_just = '' then
    raise exception 'A perícia ainda não aconteceu: justifique para registrar o comparecimento.'
      using errcode = 'MSC05';
  end if;

  update public.agenda_eventos
     set concluido_em = now(),
         concluido_por = auth.uid(),
         metadata = coalesce(metadata, '{}'::jsonb)
           || case when v_evento.start_at > now()
                   then jsonb_build_object('encerrada_antes_da_data', jsonb_build_object(
                          'justificativa', v_just, 'por', auth.uid(), 'em', now()))
                   else '{}'::jsonb end
   where id = v_evento.id;
  return 'concluida';
end;
$$;

revoke all on function public.concluir_pericia_da_tarefa(uuid, text) from public, anon;
grant execute on function public.concluir_pericia_da_tarefa(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2b. Remarcou a perícia -> as tarefas ligadas vão junto
-- ---------------------------------------------------------------------------
drop function if exists public.reancorar_tarefa_do_evento(uuid, uuid, timestamptz);

create or replace function public.reancorar_tarefas_do_evento(p_evento_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_evento public.agenda_eventos%rowtype;
  r        record;
  v_novo   timestamptz;
  v_n      int := 0;
begin
  if not public.is_interno() then
    raise exception 'só a equipe interna remarca compromisso' using errcode = 'insufficient_privilege';
  end if;
  perform private.exigir_no_escritorio('public.agenda_eventos', p_evento_id);

  select * into v_evento from public.agenda_eventos where id = p_evento_id;
  if v_evento.id is null then
    raise exception 'compromisso não encontrado' using errcode = 'no_data_found';
  end if;

  -- A mesma regra das policies da agenda, sobre o compromisso de quem remarca.
  if not (private.tem_permissao('agenda:gerenciar', 'todos')
          or (private.tem_permissao('agenda:gerenciar', 'atribuidos')
              and v_evento.responsavel_id = auth.uid()))
     or (v_evento.restrito_a is not null and not (auth.uid() = any (v_evento.restrito_a))) then
    raise exception 'sem permissão para remarcar este compromisso' using errcode = '42501';
  end if;
  -- Só perícia e audiência têm tarefas ancoradas.
  if v_evento.tipo not in ('pericia', 'audiencia') or v_evento.caso_id is null then
    return 0;
  end if;

  for r in
    select t.id, t.due_at, t.metadata
      from public.tarefas t
     where t.caso_id = v_evento.caso_id
       and t.status in ('a_fazer', 'fazendo')
       and t.metadata->>'evento_id' = p_evento_id::text
       for update
  loop
    v_novo := null;
    -- Conferência que já entrou no ciclo de "ainda sem resultado" guarda o
    -- prazo da próxima conferência: não é mais ancorado na data da perícia.
    if r.due_at is not null
       and r.metadata->>'ancora_prazo' in ('agenda', 'sexta_antes_agenda')
       and jsonb_typeof(r.metadata->'ancora_offset_dias') = 'number'
       and coalesce(jsonb_array_length(
             case when jsonb_typeof(r.metadata->'checagens') = 'array'
                  then r.metadata->'checagens' else '[]'::jsonb end), 0) = 0 then
      v_novo := private.prazo_ancorado(
        v_evento.start_at, r.metadata->>'ancora_prazo', (r.metadata->>'ancora_offset_dias')::int);
    end if;

    update public.tarefas
       set due_at   = coalesce(v_novo, due_at),
           metadata = metadata || jsonb_build_object(
                        -- mesmo formato do toISOString() da tela
                        'pericia_em', to_char(v_evento.start_at at time zone 'UTC',
                                              'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
     where id = r.id;
    if v_novo is not null and v_novo is distinct from r.due_at then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

revoke all on function public.reancorar_tarefas_do_evento(uuid) from public, anon;
grant execute on function public.reancorar_tarefas_do_evento(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Excluir perícia ou audiência exige motivo
-- ---------------------------------------------------------------------------
create or replace function public.excluir_evento_com_motivo(
  p_evento_id uuid,
  p_motivo text
) returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_evento public.agenda_eventos%rowtype;
  v_motivo text := btrim(coalesce(p_motivo, ''));
  r        record;
  v_n      int := 0;
begin
  if not public.is_interno() then
    raise exception 'só a equipe interna exclui compromisso' using errcode = 'insufficient_privilege';
  end if;
  -- A tela valida, mas o servidor é quem garante: sem motivo não há exclusão.
  if v_motivo = '' then
    raise exception 'Motivo da exclusão é obrigatório.' using errcode = 'P0001';
  end if;
  perform private.exigir_no_escritorio('public.agenda_eventos', p_evento_id);

  select * into v_evento from public.agenda_eventos where id = p_evento_id for update;
  if v_evento.id is null then
    raise exception 'Compromisso não encontrado — talvez já excluído por outra pessoa.'
      using errcode = 'no_data_found';
  end if;
  if not (private.tem_permissao('agenda:gerenciar', 'todos')
          or (private.tem_permissao('agenda:gerenciar', 'atribuidos')
              and v_evento.responsavel_id = auth.uid()))
     or (v_evento.restrito_a is not null and not (auth.uid() = any (v_evento.restrito_a))) then
    raise exception 'sem permissão para excluir este compromisso' using errcode = '42501';
  end if;

  -- As tarefas abertas ligadas a este compromisso saem junto, pelo caminho
  -- normal de exclusão de tarefa (motivo, log em tarefas_excluidas, andamento).
  for r in
    select t.id from public.tarefas t
     where t.caso_id = v_evento.caso_id
       and t.status in ('a_fazer', 'fazendo')
       and t.metadata->>'evento_id' = p_evento_id::text
  loop
    perform public.excluir_tarefa_com_motivo(
      r.id,
      case v_evento.tipo when 'audiencia' then 'Audiência' else 'Perícia' end
        || ' excluída da agenda: ' || v_motivo);
    v_n := v_n + 1;
  end loop;

  -- Rastro no caso: o que foi excluído, quando era, por quem e por quê.
  if v_evento.caso_id is not null then
    insert into public.andamentos
      (caso_id, processo_admin_id, processo_judicial_id, origem, titulo, descricao,
       data_evento, visivel_parceiro, criado_por, metadata)
    values
      (v_evento.caso_id, v_evento.processo_admin_id, v_evento.processo_judicial_id, 'interno',
       case v_evento.tipo when 'audiencia' then 'Audiência' when 'pericia' then 'Perícia' else 'Compromisso' end
         || ' excluída da agenda: ' || coalesce(v_evento.titulo, '(sem título)'),
       'Estava marcada para '
         || to_char(v_evento.start_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI')
         || '. Motivo: ' || v_motivo,
       now(), false, auth.uid(),
       jsonb_build_object('motivo_exclusao_evento', true, 'evento_id', p_evento_id,
                          'tipo_evento', v_evento.tipo, 'tarefas_excluidas', v_n));
  end if;

  -- Libera o gatilho de guarda só para este DELETE.
  perform set_config('app.exclusao_evento_com_motivo', p_evento_id::text, true);
  delete from public.agenda_eventos where id = p_evento_id;
  perform set_config('app.exclusao_evento_com_motivo', '', true);
  return v_n;
end;
$$;

revoke all on function public.excluir_evento_com_motivo(uuid, text) from public, anon;
grant execute on function public.excluir_evento_com_motivo(uuid, text) to authenticated;

-- Perícia e audiência não se apagam por DELETE direto de quem está logado: só
-- pela função acima. Rotina do sistema (sem sessão) e cascata de outra
-- exclusão passam.
create or replace function public.tg_evento_exclusao_exige_motivo()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.tipo not in ('pericia', 'audiencia') then return old; end if;
  if auth.uid() is null or pg_trigger_depth() > 1 then return old; end if;
  if coalesce(current_setting('app.exclusao_evento_com_motivo', true), '') = old.id::text then
    return old;
  end if;
  raise exception 'Perícia e audiência só são excluídas com motivo.' using errcode = 'MSC06';
end;
$$;

revoke all on function public.tg_evento_exclusao_exige_motivo() from public, anon, authenticated;

drop trigger if exists trg_evento_exclusao_exige_motivo on public.agenda_eventos;
create trigger trg_evento_exclusao_exige_motivo
  before delete on public.agenda_eventos
  for each row execute function public.tg_evento_exclusao_exige_motivo();
