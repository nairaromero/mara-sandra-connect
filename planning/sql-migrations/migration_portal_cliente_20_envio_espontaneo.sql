-- Portal do cliente — ENVIO ESPONTÂNEO: o cliente manda um documento SEM pedido
-- (cliente_enviar_documento com p_solicitacao_id null). Esse envio também precisa
-- chegar à equipe: abre a tarefa "Conferir documento enviado pelo cliente"
-- (mesma flag acompanhamento_cliente_doc, mas por DOCUMENTO, não por solicitação).

create or replace function public._doc_cliente_espontaneo_cria_tarefa()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_cliente text;
begin
  -- só envio do CLIENTE, espontâneo (sem pedido) e ainda a conferir
  if NEW.solicitacao_id is not null then return NEW; end if;
  if NEW.conferido_em is not null then return NEW; end if;
  if NEW.caso_id is null or NEW.uploaded_by is null then return NEW; end if;
  if not exists (select 1 from public.usuarios u where u.id = NEW.uploaded_by and u.tipo = 'cliente') then
    return NEW;
  end if;

  select cl.nome into v_cliente
    from public.casos c join public.clientes cl on cl.id = c.cliente_id
   where c.id = NEW.caso_id;

  insert into public.tarefas (
    caso_id, responsavel_id, tipo, prioridade, status,
    titulo, descricao, due_at, origem, origem_ref, metadata
  )
  select
    NEW.caso_id, c.responsavel_id, 'interna', 2, 'a_fazer',
    'Conferir documento enviado pelo cliente - ' || coalesce(v_cliente, 'cliente'),
    'O cliente enviou "' || coalesce(NEW.nome_arquivo, 'documento')
      || '" pelo portal, sem pedido. Confira por aqui.',
    now() + interval '2 days',
    'manual',
    'doc_cliente:' || NEW.id::text,
    jsonb_build_object('acompanhamento_cliente_doc', true, 'documento_espontaneo_id', NEW.id)
  from public.casos c
  where c.id = NEW.caso_id
    and not exists (
      select 1 from public.tarefas t
       where t.origem_ref = 'doc_cliente:' || NEW.id::text
         and (t.metadata->>'documento_espontaneo_id') = NEW.id::text
    );

  return NEW;
exception when others then
  raise warning '_doc_cliente_espontaneo_cria_tarefa falhou (doc %): % / %', NEW.id, SQLSTATE, SQLERRM;
  return NEW;
end;
$$;

drop trigger if exists trg_doc_cliente_espontaneo on public.documentos;
create trigger trg_doc_cliente_espontaneo
  after insert on public.documentos
  for each row execute function public._doc_cliente_espontaneo_cria_tarefa();

-- Conferido o envio espontâneo (conferido_em preenchido) → fecha a tarefa dele.
create or replace function public._doc_cliente_conferido_fecha_tarefa()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if NEW.conferido_em is not null and OLD.conferido_em is null then
    update public.tarefas
       set status = 'feito', updated_at = now(), completed_at = coalesce(completed_at, now())
     where origem_ref = 'doc_cliente:' || NEW.id::text
       and (metadata->>'documento_espontaneo_id') = NEW.id::text
       and status in ('a_fazer', 'fazendo');
  end if;
  return NEW;
exception when others then
  raise warning '_doc_cliente_conferido_fecha_tarefa falhou (doc %): % / %', NEW.id, SQLSTATE, SQLERRM;
  return NEW;
end;
$$;

drop trigger if exists trg_doc_cliente_conferido on public.documentos;
create trigger trg_doc_cliente_conferido
  after update of conferido_em on public.documentos
  for each row execute function public._doc_cliente_conferido_fecha_tarefa();
