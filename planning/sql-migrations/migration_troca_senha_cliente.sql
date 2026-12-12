-- =============================================================================
-- Troca da senha do Meu INSS pedida DIRETO AO CLIENTE (sem o parceiro).
-- Pedido da Naira (12/12): quando há contato com o cliente, a equipe pede a
-- troca direto a ele; o cliente digita a nova senha LOGADO no portal (write-only),
-- sem intermediário. Cliente só-com-contato é convidado ao portal antes (front).
--
-- Espelha o fluxo do parceiro (migration_senha_meu_inss_pedido_parceiro), mas:
--   - o pedido é visível ao cliente (visivel_cliente=true, origem='interna'),
--     não ao parceiro;
--   - quem cumpre é o PRÓPRIO cliente, por uma RPC autenticada (não página
--     pública): cliente_definir_senha_meu_inss → set_senha_meu_inss (ramo novo
--     'cliente', fechado por sou_este_cliente) → cumpre o pedido e audita.
--
-- Dedup COMPARTILHADO com o pedido ao parceiro: um pedido de senha aberto por
-- cliente (pede-se a UM dos dois, não aos dois).
--
-- set_senha_meu_inss reescrita a partir da def VIVA de produção; única mudança é
-- o ramo 'cliente' e o cumprimento também quando quem grava é o cliente.
-- Idempotente.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. O gatilho de tarefa do cliente PULA o pedido de senha (igual o do parceiro):
--    senha tem fluxo próprio, não é documento a enviar pelo portal.
--    Reescrita a partir da def VIVA; única mudança é o early-return de senha.
-- ---------------------------------------------------------------------------
create or replace function public._solicitacao_cliente_cria_tarefa()
returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  v_cliente text;
  v_docs text;
  v_resp uuid;
begin
  if coalesce(NEW.visivel_cliente, false) is not true then return NEW; end if;
  if NEW.status is distinct from 'pendente' then return NEW; end if;
  if NEW.caso_id is null then return NEW; end if;
  -- Pedido de troca de senha tem fluxo próprio (não é documento a enviar).
  if NEW.tipo::text = 'senha_meu_inss' then return NEW; end if;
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
    v_docs := public.documento_tipo_label(NEW.tipo::text);
  end if;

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
$function$;

-- ---------------------------------------------------------------------------
-- 2. set_senha_meu_inss: + ramo 'cliente' (o próprio cliente grava a sua senha).
--    Base: def VIVA de PRODUÇÃO (pg_get_functiondef — mantém a régua senha_inss:ler
--    do interno, o parceiro_pode_senha_meu_inss com aceite e o exigir_no_escritorio).
--    Única mudança: ramo 'cliente' (sou_este_cliente) e o cumprimento também
--    quando quem grava é o cliente.
-- ---------------------------------------------------------------------------
create or replace function public.set_senha_meu_inss(p_cliente_id uuid, p_senha text)
returns void language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
declare
  v_key text; v_tipo text; v_pode boolean;
begin
  perform private.exigir_no_escritorio('public.clientes', p_cliente_id);
  v_tipo := private.meu_tipo();

  if v_tipo = 'interno' then
    -- ver a senha e trocar a senha são a mesma régua (senha_inss:ler)
    v_pode := private.tem_permissao('senha_inss:ler');
  elsif v_tipo = 'parceiro' then
    v_pode := private.parceiro_pode_senha_meu_inss(p_cliente_id);
  elsif v_tipo = 'cliente' then
    -- O PRÓPRIO cliente define a sua senha (fluxo do portal). sou_este_cliente
    -- confere portal ativo + ser este cliente no escritório ativo.
    v_pode := public.sou_este_cliente(p_cliente_id);
  else
    v_pode := false;
  end if;

  if not coalesce(v_pode, false) then
    raise exception 'Sem permissao para definir senha MEU INSS deste cliente';
  end if;

  if p_senha is null or length(trim(p_senha)) = 0 then
    update public.clientes set senha_meu_inss = null where id = p_cliente_id;
    insert into public.acessos_senha_inss (cliente_id, usuario_id, acao)
      values (p_cliente_id, auth.uid(), 'escrita_remocao');
    return;
  end if;

  v_key := public._inss_get_key();
  update public.clientes
     set senha_meu_inss = pgp_sym_encrypt(p_senha, v_key)
   where id = p_cliente_id;

  insert into public.acessos_senha_inss (cliente_id, usuario_id, acao)
    values (p_cliente_id, auth.uid(), 'escrita');

  -- Pedido de troca aberto pela equipe: o parceiro OU o próprio cliente trocar a
  -- senha já é o cumprimento (marca atendido, tarefa p/ quem pediu, andamento).
  if v_tipo in ('parceiro', 'cliente') then
    perform public._cumprir_pedidos_senha_meu_inss(p_cliente_id, auth.uid());
  end if;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Equipe pede a troca DIRETO AO CLIENTE (precisa do contato ligado).
--    Dedup compartilhado com o pedido ao parceiro.
-- ---------------------------------------------------------------------------
create or replace function public.pedir_troca_senha_cliente(
  p_caso_id uuid, p_prazo_at timestamptz, p_motivo text
)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_cliente uuid; v_contato boolean; v_id uuid;
begin
  if not public.is_interno() then
    raise exception 'Só a equipe pode pedir a troca da senha do Meu INSS.';
  end if;
  if not public.tem_permissao('casos:editar') then
    raise exception 'sem permissão para pedir a troca' using errcode = '42501';
  end if;

  select c.cliente_id, c.contato_cliente into v_cliente, v_contato
    from public.casos c where c.id = p_caso_id;
  if not found then
    raise exception 'Caso não encontrado.';
  end if;
  if not coalesce(v_contato, false) then
    raise exception 'Ligue o contato com o cliente para pedir a troca direto a ele.';
  end if;

  perform 1 from public.clientes where id = v_cliente for update;

  -- Um pedido de senha aberto por cliente (vale p/ parceiro OU cliente).
  select s.id into v_id
    from public.solicitacoes_documento s
    join public.casos c on c.id = s.caso_id
   where c.cliente_id = v_cliente
     and s.tipo::text = 'senha_meu_inss'
     and s.status = 'pendente'
   order by s.data_solicitacao
   limit 1;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'ja_existia', true);
  end if;

  insert into public.solicitacoes_documento
    (caso_id, tipo, tipos, descricao, status, origem, visivel_cliente, solicitado_por, prazo_at)
  values
    (p_caso_id, 'senha_meu_inss'::text::public.tipo_documento,
     '[{"tipo": "senha_meu_inss", "label": "Troca da senha do Meu INSS"}]'::jsonb,
     nullif(btrim(p_motivo), ''), 'pendente', 'interna', true, auth.uid(), p_prazo_at)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'ja_existia', false);
end;
$function$;

revoke all on function public.pedir_troca_senha_cliente(uuid, timestamptz, text) from public, anon;
grant execute on function public.pedir_troca_senha_cliente(uuid, timestamptz, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. O cliente cumpre: informa a nova senha LOGADO no portal.
--    Fecha por caso_do_cliente (o cliente é dono do caso, contato ligado) e o
--    pedido tem de ser visível ao cliente + pendente + do tipo senha.
-- ---------------------------------------------------------------------------
create or replace function public.cliente_definir_senha_meu_inss(
  p_solicitacao_id uuid, p_senha text
)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_caso uuid; v_cliente uuid; v_status text; v_tipo text; v_vis boolean;
begin
  select s.caso_id, c.cliente_id, s.status::text, s.tipo::text, coalesce(s.visivel_cliente, false)
    into v_caso, v_cliente, v_status, v_tipo, v_vis
    from public.solicitacoes_documento s
    join public.casos c on c.id = s.caso_id
   where s.id = p_solicitacao_id
     for update of s;
  if not found or v_tipo <> 'senha_meu_inss' then
    raise exception 'Pedido de troca de senha não encontrado.';
  end if;
  if not v_vis or not public.caso_do_cliente(v_caso) then
    raise exception 'Você não tem acesso a este pedido.' using errcode = '42501';
  end if;
  if v_status <> 'pendente' then
    raise exception 'Este pedido já foi resolvido.';
  end if;
  if p_senha is null or length(btrim(p_senha)) = 0 then
    raise exception 'Informe a nova senha.';
  end if;

  -- Grava criptografada (ramo cliente) + cumpre o pedido + auditoria.
  perform public.set_senha_meu_inss(v_cliente, p_senha);

  select s.status::text into v_status
    from public.solicitacoes_documento s where s.id = p_solicitacao_id;
  if v_status <> 'atendido' then
    raise exception 'A senha foi gravada, mas o pedido não foi concluído.';
  end if;
  return jsonb_build_object('status', v_status);
end;
$function$;

revoke all on function public.cliente_definir_senha_meu_inss(uuid, text) from public, anon;
grant execute on function public.cliente_definir_senha_meu_inss(uuid, text) to authenticated;
