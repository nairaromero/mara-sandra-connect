-- Portal do cliente — fatia da COLETA: o pedido ao cliente abre uma TAREFA de
-- acompanhamento (como no parceiro). As ações (conferido / requerer novo /
-- cancelar) vivem nessa tarefa, não soltas no documento.
--
-- NOTA: o corpo de _solicitacao_cliente_cria_tarefa é SUBSTITUÍDO adiante no
-- mesmo lote (migration 22), que troca o fallback de rótulo por
-- documento_tipo_label() — fonte única com o e-mail do notify-coleta. Partir da 22.
--
-- Espelha migration_solicitacao_interna_responsavel (a tarefa "Providenciar
-- documentos"): mesma convenção de origem_ref 'solicitacao:<id>', e a tarefa se
-- fecha sozinha quando a solicitação sai de 'pendente' (atendido/cancelado).

-- ---------------------------------------------------------------------------
-- 1) Pedido COM "pedir ao cliente" (visivel_cliente) → abre a tarefa de
--    acompanhamento. Vale no INSERT e quando a tela liga visivel_cliente depois.
-- ---------------------------------------------------------------------------
create or replace function public._solicitacao_cliente_cria_tarefa()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cliente text;
  v_docs text;
  v_resp uuid;
begin
  if coalesce(NEW.visivel_cliente, false) is not true then return NEW; end if;
  if NEW.status is distinct from 'pendente' then return NEW; end if;
  if NEW.caso_id is null then return NEW; end if;
  -- No UPDATE, só quando visivel_cliente ACABOU de ligar (evita recriar a cada toque).
  if TG_OP = 'UPDATE' and coalesce(OLD.visivel_cliente, false) is true then
    return NEW;
  end if;

  select cl.nome into v_cliente
    from public.casos c
    join public.clientes cl on cl.id = c.cliente_id
   where c.id = NEW.caso_id;

  if NEW.tipos is not null and jsonb_typeof(NEW.tipos) = 'array'
     and jsonb_array_length(NEW.tipos) > 0 then
    select string_agg(coalesce(x->>'label', x->>'tipo'), ', ')
      into v_docs
      from jsonb_array_elements(NEW.tipos) x;
  else
    v_docs := initcap(replace(coalesce(NEW.tipo::text, 'documento'), '_', ' '));
  end if;

  -- Quem acompanha: o responsável do pedido, senão quem solicitou.
  v_resp := coalesce(NEW.responsavel_id, NEW.solicitado_por);

  insert into public.tarefas (
    caso_id, responsavel_id, tipo, prioridade, status,
    titulo, descricao, due_at, origem, origem_ref, metadata
  )
  select
    NEW.caso_id, v_resp, 'interna', 2, 'a_fazer',
    'Acompanhar documento do cliente - ' || coalesce(v_cliente, 'cliente'),
    'Pedido ao cliente: ' || v_docs || '.'
      || coalesce(chr(10) || 'Observação: ' || nullif(NEW.descricao, ''), '')
      || chr(10) || 'O cliente envia pelo portal. Confira, requeira um novo ou cancele por aqui.',
    now() + interval '2 days',
    'manual',
    'solicitacao:' || NEW.id::text,
    jsonb_build_object(
      'acompanhamento_cliente_doc', true,
      'origem_solicitacao_documento_id', NEW.id
    )
  where not exists (
    select 1 from public.tarefas t
     where t.origem_ref = 'solicitacao:' || NEW.id::text
       and (t.metadata->>'acompanhamento_cliente_doc')::boolean is true
  );

  return NEW;
exception when others then
  raise warning '_solicitacao_cliente_cria_tarefa falhou (solic %): % / %',
    NEW.id, SQLSTATE, SQLERRM;
  return NEW;
end;
$$;

drop trigger if exists trg_solicitacao_cliente_tarefa on public.solicitacoes_documento;
create trigger trg_solicitacao_cliente_tarefa
  after insert or update of visivel_cliente, status on public.solicitacoes_documento
  for each row execute function public._solicitacao_cliente_cria_tarefa();

-- ---------------------------------------------------------------------------
-- 2) Solicitação resolvida (atendido/cancelado/dispensado) → fecha a tarefa.
-- ---------------------------------------------------------------------------
create or replace function public._solicitacao_cliente_fecha_tarefa()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- status_solicitacao = {pendente, atendido, dispensado}. "cancelar (não precisa
  -- mais)" = dispensado. 'cancelado' aqui estouraria o enum (e o gatilho inteiro).
  if NEW.status in ('atendido', 'dispensado')
     and OLD.status is distinct from NEW.status then
    update public.tarefas
       set status = 'feito',
           updated_at = now(),
           completed_at = coalesce(completed_at, now())
     where origem_ref = 'solicitacao:' || NEW.id::text
       and (metadata->>'acompanhamento_cliente_doc')::boolean is true
       and status in ('a_fazer', 'fazendo');
  end if;
  return NEW;
exception when others then
  raise warning '_solicitacao_cliente_fecha_tarefa falhou (solic %): % / %',
    NEW.id, SQLSTATE, SQLERRM;
  return NEW;
end;
$$;

drop trigger if exists trg_solicitacao_cliente_fecha on public.solicitacoes_documento;
create trigger trg_solicitacao_cliente_fecha
  after update of status on public.solicitacoes_documento
  for each row execute function public._solicitacao_cliente_fecha_tarefa();

-- ---------------------------------------------------------------------------
-- 3) RPC "Requerer novo documento": o que o cliente mandou não serve. O envio
--    NÃO é excluído (fica como registro no caso) — só sai do "a conferir"; o
--    pedido continua pendente e visível e o cliente reenvia. O MOTIVO é
--    obrigatório e vira um andamento visível ao cliente (explica o que refazer).
-- ---------------------------------------------------------------------------
create or replace function public.requerer_novo_documento_cliente(
  p_solicitacao_id uuid,
  p_motivo text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caso uuid;
  v_uid uuid := auth.uid();
  v_autor text;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if not public.tem_permissao('casos:editar') then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('public.solicitacoes_documento'::regclass, p_solicitacao_id);
  if v_motivo = '' then
    raise exception 'Informe o motivo para pedir um novo documento.' using errcode = 'MSC07';
  end if;

  select caso_id into v_caso from public.solicitacoes_documento where id = p_solicitacao_id;
  if v_caso is null then raise exception 'solicitação sem caso'; end if;

  -- O documento que veio FICA (não é excluído): só deixa de estar "a conferir",
  -- como registro do que o cliente já mandou.
  update public.documentos
     set conferido_em = now(), conferido_por = v_uid
   where solicitacao_id = p_solicitacao_id
     and conferido_em is null;

  -- o pedido continua pendente e visível: o cliente verá de novo em "Documentos pedidos"
  update public.solicitacoes_documento
     set status = 'pendente', visivel_cliente = true
   where id = p_solicitacao_id;

  select nullif(btrim(u.nome), '') into v_autor from public.usuarios u where u.id = v_uid;

  -- andamento visível ao cliente, com o motivo marcado no sistema (timeline)
  insert into public.andamentos (caso_id, origem, titulo, descricao, data_evento, criado_por, visivel_cliente, metadata)
  values (
    v_caso, 'interno',
    'Novo documento solicitado ao cliente',
    'Pedido por ' || coalesce(v_autor, 'equipe') || '. Motivo: ' || v_motivo,
    now(), v_uid, true,
    jsonb_build_object('origem_solicitacao_documento_id', p_solicitacao_id, 'requerer_novo_documento', true)
  );
end;
$$;

-- "Cancelar pedido (não precisa mais)" reusa a RPC oficial de dispensa,
-- public.revogar_solicitacao(id, motivo): ela é a ÚNICA porta que o guard
-- `app.revogar_solicitacao` deixa dispensar (status pendente→dispensado), cobra
-- casos:editar + escritório, exige motivo e registra o andamento. A tarefa de
-- acompanhamento se fecha sozinha pelo gatilho acima (status→dispensado).

revoke execute on function public.requerer_novo_documento_cliente(uuid, text) from public;
grant execute on function public.requerer_novo_documento_cliente(uuid, text) to authenticated;
