-- Pedido de documento AO CLIENTE (portal, visivel_cliente) não pode abrir também
-- a tarefa de cobrança "Aguardando documentos do parceiro".
--
-- Bug (staging, after do #585 encontrar o #579/#323): a tela "Pedir documentos"
-- só mostra o switch "Pedir ao cliente" quando origem='externa' (parceiro OU
-- cliente envia). Logo, pedir ao cliente grava a linha com origem='externa' E
-- visivel_cliente=true, e DOIS gatilhos disparam na mesma solicitação:
--   · trg_solicitacao_cliente_tarefa  → "Acompanhar documento do cliente"  (certo)
--   · trg_solicitacao_externa_tarefa  → "Aguardando documentos do parceiro" (sobra)
-- O gatilho do #323 só olhava origem='externa' e não sabia que o pedido pode ser
-- AO CLIENTE (que tem a tarefa própria do portal).
--
-- Correção (fonte única: vive só no gatilho do #323):
--   1) _solicitacao_externa_cria_tarefa passa a ignorar o pedido ao cliente
--      (visivel_cliente=true) — ele não é cobrança de parceiro.
--   2) o gatilho passa a escutar visivel_cliente, e cancela a tarefa de parceiro
--      aberta quando o pedido VIRA um pedido ao cliente (e volta a criá-la se o
--      pedido deixar de ser ao cliente, continuando externo).
--   3) limpeza retroativa: cancela as "Aguardando documentos do parceiro" que já
--      nasceram sobrando em pedidos visivel_cliente=true ainda abertas.
--
-- Corpo parte do pg_get_functiondef vivo do staging (idêntico ao arquivo
-- migration_solicitacao_externa_cria_tarefa); muda SÓ o recorte "é cobrança ao
-- parceiro" (origem='externa' E tipo<>senha E NÃO visivel_cliente). Idempotente.

create or replace function public._solicitacao_externa_cria_tarefa()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_cliente text;
  v_docs    text;
  v_tarefa  uuid;
  v_status  text;
  v_resp    uuid;
begin
  -- Pedido que deixou de ser cobrança AO PARCEIRO perde a cobrança: virou interno,
  -- virou pedido de senha (tarefa própria, #305) OU passou a ser pedido AO CLIENTE
  -- (visivel_cliente — que tem a sua tarefa de acompanhamento). Cancela a aberta.
  if TG_OP = 'UPDATE'
     and (OLD.origem is not distinct from 'externa'
          and OLD.tipo::text <> 'senha_meu_inss'
          and coalesce(OLD.visivel_cliente, false) is not true)
     and (NEW.origem is distinct from 'externa'
          or NEW.tipo::text = 'senha_meu_inss'
          or coalesce(NEW.visivel_cliente, false) is true) then
    update public.tarefas t
       set status = 'cancelado'
     where t.origem_ref = 'solicitacao:' || NEW.id::text
       and (t.metadata->>'aguardando_parceiro')::boolean is true
       and t.status = 'a_fazer';
    return NEW;
  end if;

  if NEW.origem is distinct from 'externa' then return NEW; end if;
  if NEW.tipo::text = 'senha_meu_inss' then return NEW; end if;   -- #305 tem tarefa própria
  -- Pedido AO CLIENTE (portal) não é cobrança de parceiro: a tarefa
  -- "Acompanhar documento do cliente" é criada pelo trg_solicitacao_cliente_tarefa.
  if coalesce(NEW.visivel_cliente, false) is true then return NEW; end if;
  if NEW.caso_id is null then return NEW; end if;
  if coalesce(NEW.status, 'pendente') <> 'pendente' then return NEW; end if;

  -- Responsável: quem pediu; se não servir, o responsável do caso (escada única).
  v_resp := public.responsavel_tarefa_caso(NEW.caso_id, NEW.solicitado_por);

  -- Já existe a tarefa? Na edição, só reatribui e acompanha prazo/processo.
  -- Tarefa concluída fica como está (o pedido já foi tratado).
  select t.id, t.status into v_tarefa, v_status
    from public.tarefas t
   where t.origem_ref = 'solicitacao:' || NEW.id::text
     and (t.metadata->>'aguardando_parceiro')::boolean is true
   order by (t.status = 'a_fazer') desc, t.created_at desc
   limit 1;

  if v_tarefa is not null then
    if v_status = 'feito' then return NEW; end if;
    update public.tarefas
       set responsavel_id       = v_resp,
           due_at               = coalesce(NEW.prazo_at, now() + interval '1 day'),
           processo_admin_id    = NEW.processo_admin_id,
           processo_judicial_id = NEW.processo_judicial_id,
           status               = 'a_fazer'
     where id = v_tarefa;
    return NEW;
  end if;

  select cl.nome into v_cliente
    from public.casos c
    join public.clientes cl on cl.id = c.cliente_id
   where c.id = NEW.caso_id;

  -- Lista dos documentos pedidos (multi-tipos) ou o tipo único legado.
  if NEW.tipos is not null and jsonb_typeof(NEW.tipos) = 'array'
     and jsonb_array_length(NEW.tipos) > 0 then
    select string_agg(coalesce(x->>'label', x->>'tipo'), ', ')
      into v_docs
      from jsonb_array_elements(NEW.tipos) x;
  else
    v_docs := initcap(replace(coalesce(NEW.tipo::text, 'documento'), '_', ' '));
  end if;

  insert into public.tarefas (
    caso_id, responsavel_id, tipo, prioridade, status,
    titulo, descricao, due_at, origem, origem_ref, metadata,
    processo_admin_id, processo_judicial_id
  )
  select
    NEW.caso_id, v_resp, 'interna', 2, 'a_fazer',
    'Aguardando documentos do parceiro - ' || coalesce(v_cliente, 'cliente'),
    'Solicitação ao parceiro: ' || v_docs || '.'
      || coalesce(chr(10) || 'Observação: ' || nullif(NEW.descricao, ''), '')
      || chr(10) || 'Cobre o envio. Ao atender, cumprir ou revogar a solicitação, esta tarefa se conclui sozinha.',
    coalesce(NEW.prazo_at, now() + interval '1 day'),
    'manual',
    'solicitacao:' || NEW.id::text,
    jsonb_build_object(
      'origem_solicitacao_documento_id', NEW.id,
      'aguardando_parceiro', true
    ),
    NEW.processo_admin_id, NEW.processo_judicial_id
  where not exists (
    select 1 from public.tarefas t
     where t.origem_ref = 'solicitacao:' || NEW.id::text
       and (t.metadata->>'aguardando_parceiro')::boolean is true
  );

  return NEW;
exception when others then
  raise warning '_solicitacao_externa_cria_tarefa falhou (solic %): % / %',
    NEW.id, SQLSTATE, SQLERRM;
  return NEW;
end;
$function$;

-- Recria o gatilho incluindo visivel_cliente nas colunas vigiadas, para que
-- ligar/desligar "Pedir ao cliente" na edição reavalie a tarefa de parceiro.
drop trigger if exists trg_solicitacao_externa_tarefa on public.solicitacoes_documento;
create trigger trg_solicitacao_externa_tarefa
  after insert or update of origem, tipo, status, solicitado_por, prazo_at,
                            visivel_cliente, processo_admin_id, processo_judicial_id
  on public.solicitacoes_documento
  for each row execute function public._solicitacao_externa_cria_tarefa();

-- Limpeza retroativa: cancela as "Aguardando documentos do parceiro" que nasceram
-- sobrando em pedidos dirigidos ao cliente (visivel_cliente), ainda abertas.
-- Idempotente: reexecutar não acha mais nada (já canceladas).
update public.tarefas t
   set status = 'cancelado', updated_at = now()
  from public.solicitacoes_documento s
 where t.origem_ref = 'solicitacao:' || s.id::text
   and (t.metadata->>'aguardando_parceiro')::boolean is true
   and t.status in ('a_fazer', 'fazendo')
   and coalesce(s.visivel_cliente, false) is true;
