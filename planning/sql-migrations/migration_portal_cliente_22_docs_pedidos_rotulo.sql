-- Portal do cliente — fonte única do rótulo de tipo no texto do pedido
-- (revisão sênior, 2026-12-09). O caminho normal (array `tipos` com `label`
-- guardado) já concordava entre o gatilho (título da tarefa) e o
-- notify-coleta-cliente (e-mail). Só o fallback de `tipo` único divergia: o SQL
-- humanizava o slug (`initcap`), o edge mandava o slug cru. Agora as duas pontas
-- usam public.documento_tipo_label() — a mesma lista canônica dos outros
-- gatilhos —, então um pedido legado de `tipo` único diz o mesmo nos dois.
--
-- SUBSTITUI o corpo de _solicitacao_cliente_cria_tarefa da migration 17 (só a
-- linha do fallback muda). O gatilho já existente continua apontando para a
-- função; `create or replace` troca o corpo no lugar.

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
    -- Fonte única do rótulo (antes: initcap(replace(...)); o edge mandava o slug cru).
    v_docs := public.documento_tipo_label(NEW.tipo::text);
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
