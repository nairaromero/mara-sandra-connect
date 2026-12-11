-- NOTA: o corpo de _solicitacao_externa_cria_tarefa (e o gatilho) foi SUBSTITUÍDO
-- por migration_tarefa_parceiro_nao_no_pedido_cliente — pedido AO CLIENTE
-- (visivel_cliente) deixou de abrir esta tarefa de parceiro. Partir daquela.
--
-- #323: pedido EXTERNO de documento ao parceiro passa a abrir a tarefa de
-- cobrança "Aguardando documentos do parceiro", igual ao pedido interno já faz.
-- Decisões (Naira, 08/12): responsável = quem pediu (fallback: responsável do
-- caso); vencimento = "Enviar até" do parceiro (fallback: próximo dia útil, que
-- o gatilho zz_prazo_fora_do_fds em tarefas.due_at já garante); senha do Meu
-- INSS (#305) fica de fora (tem tarefa própria); retroativo nas pendentes.
--
-- Molde: _solicitacao_interna_cria_tarefa (pg_get_functiondef de produção).
-- Flag própria no metadata ('aguardando_parceiro'), para não se misturar com a
-- lógica de origem-mudou do gatilho interno ('providenciar_documento').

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
  -- Pedido que deixou de ser externo (ou virou pedido de senha, que tem tarefa
  -- própria) perde a cobrança: cancela a tarefa aberta em vez de deixá-la órfã.
  if TG_OP = 'UPDATE'
     and (OLD.origem is not distinct from 'externa' and OLD.tipo::text <> 'senha_meu_inss')
     and (NEW.origem is distinct from 'externa' or NEW.tipo::text = 'senha_meu_inss') then
    update public.tarefas t
       set status = 'cancelado'
     where t.origem_ref = 'solicitacao:' || NEW.id::text
       and (t.metadata->>'aguardando_parceiro')::boolean is true
       and t.status = 'a_fazer';
    return NEW;
  end if;

  if NEW.origem is distinct from 'externa' then return NEW; end if;
  if NEW.tipo::text = 'senha_meu_inss' then return NEW; end if;   -- #305 tem tarefa própria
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

drop trigger if exists trg_solicitacao_externa_tarefa on public.solicitacoes_documento;
create trigger trg_solicitacao_externa_tarefa
  after insert or update of origem, tipo, status, solicitado_por, prazo_at,
                            processo_admin_id, processo_judicial_id
  on public.solicitacoes_documento
  for each row execute function public._solicitacao_externa_cria_tarefa();

-- Fecho (túnel único): a mesma função que já fecha a "Providenciar documentos"
-- do pedido interno passa a fechar também a "Aguardando documentos" do externo.
-- Corpo idêntico ao de produção, só o WHERE casa as duas flags.
create or replace function public._solicitacao_resolvida_fecha_providenciar()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if NEW.status in ('atendido', 'dispensado')
     and OLD.status is distinct from NEW.status then
    update public.tarefas
       set status = 'feito',
           updated_at = now(),
           completed_at = coalesce(completed_at, now())
     where origem_ref = 'solicitacao:' || NEW.id::text
       and ((metadata->>'providenciar_documento')::boolean is true
            or (metadata->>'aguardando_parceiro')::boolean is true)
       and status in ('a_fazer', 'fazendo');
  end if;
  return NEW;
exception when others then
  raise warning '_solicitacao_resolvida_fecha_providenciar falhou (solic %): % / %',
    NEW.id, SQLSTATE, SQLERRM;
  return NEW;
end;
$function$;

-- Retroativo: cria a tarefa para as solicitações externas que já estão
-- pendentes (menos senha do Meu INSS). Idempotente pelo not exists.
do $$
begin
  insert into public.tarefas (
    caso_id, responsavel_id, tipo, prioridade, status,
    titulo, descricao, due_at, origem, origem_ref, metadata,
    processo_admin_id, processo_judicial_id
  )
  select
    s.caso_id,
    public.responsavel_tarefa_caso(s.caso_id, s.solicitado_por),
    'interna', 2, 'a_fazer',
    'Aguardando documentos do parceiro - ' || coalesce(cl.nome, 'cliente'),
    'Solicitação ao parceiro: ' || coalesce(
       (select string_agg(coalesce(x->>'label', x->>'tipo'), ', ')
          from jsonb_array_elements(s.tipos) x),
       initcap(replace(coalesce(s.tipo::text, 'documento'), '_', ' '))
     ) || '.'
      || coalesce(chr(10) || 'Observação: ' || nullif(s.descricao, ''), '')
      || chr(10) || 'Cobre o envio. Ao atender, cumprir ou revogar a solicitação, esta tarefa se conclui sozinha.',
    coalesce(s.prazo_at, now() + interval '1 day'),
    'manual',
    'solicitacao:' || s.id::text,
    jsonb_build_object('origem_solicitacao_documento_id', s.id, 'aguardando_parceiro', true),
    s.processo_admin_id, s.processo_judicial_id
  from public.solicitacoes_documento s
  join public.casos c on c.id = s.caso_id
  join public.clientes cl on cl.id = c.cliente_id
  where s.origem = 'externa'
    and s.status = 'pendente'
    and s.tipo::text <> 'senha_meu_inss'
    and not exists (
      select 1 from public.tarefas t
       where t.origem_ref = 'solicitacao:' || s.id::text
         and (t.metadata->>'aguardando_parceiro')::boolean is true
    );
end $$;
