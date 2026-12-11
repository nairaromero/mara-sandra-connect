-- "Cobrar" um documento pedido ao cliente (portal): registra a cobrança —
-- andamento VISÍVEL ao cliente + marca em lembretes_enviados (1 por dia) — e
-- devolve ok. O e-mail em si sai pelo front, pelo MESMO túnel do pedido
-- (notify-coleta-cliente com cobranca:true). Fonte única do envio: _shared/email.ts.
--
-- Permissão: casos:editar + escritório do pedido (nunca o cliente). Só vale para
-- pedido ainda pendente e visível ao cliente. Idempotente no dia: MSC08 se o
-- pedido não está ativo ou já foi cobrado hoje.
--
-- lembretes_enviados (jsonb, migration_tarefas_parceiro_prazo) é a mesma régua
-- anti-spam do cron de prazo: aqui a marca é 'cobranca:AAAA-MM-DD' (Brasília).

create or replace function public.cobrar_documento_cliente(p_solicitacao_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caso    uuid;
  v_status  text;
  v_visivel boolean;
  v_tipo    text;
  v_tipos   jsonb;
  v_uid     uuid := auth.uid();
  v_autor   text;
  v_docs    text;
  v_marca   text := to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD');
  v_chave   text := 'cobranca:' || v_marca;
begin
  if not public.tem_permissao('casos:editar') then
    raise exception 'sem permissão' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('public.solicitacoes_documento'::regclass, p_solicitacao_id);

  select caso_id, status, visivel_cliente, tipo, tipos
    into v_caso, v_status, v_visivel, v_tipo, v_tipos
    from public.solicitacoes_documento
   where id = p_solicitacao_id;
  if v_caso is null then raise exception 'solicitação não encontrada'; end if;

  if not coalesce(v_visivel, false) or v_status is distinct from 'pendente' then
    raise exception 'Este pedido não está mais ativo para o cliente.' using errcode = 'MSC08';
  end if;

  -- Uma cobrança por dia por pedido (anti-spam).
  if exists (
    select 1 from public.solicitacoes_documento
     where id = p_solicitacao_id and lembretes_enviados ? v_chave
  ) then
    raise exception 'Você já cobrou este documento hoje.' using errcode = 'MSC08';
  end if;

  -- Documentos pedidos (multi-tipos ou rótulo único) — mesma fonte do título.
  if v_tipos is not null and jsonb_typeof(v_tipos) = 'array' and jsonb_array_length(v_tipos) > 0 then
    select string_agg(coalesce(x->>'label', x->>'tipo'), ', ') into v_docs
      from jsonb_array_elements(v_tipos) x;
  else
    v_docs := public.documento_tipo_label(v_tipo);
  end if;

  select nullif(btrim(u.nome), '') into v_autor from public.usuarios u where u.id = v_uid;

  update public.solicitacoes_documento
     set lembretes_enviados = lembretes_enviados || to_jsonb(v_chave)
   where id = p_solicitacao_id;

  -- Andamento visível: o cliente vê que foi cobrado; a equipe tem o registro.
  insert into public.andamentos
    (caso_id, origem, titulo, descricao, data_evento, criado_por, visivel_cliente, metadata)
  values (
    v_caso, 'interno',
    'Cobrança de documento enviada ao cliente',
    'Lembrete enviado por ' || coalesce(v_autor, 'equipe') || ' sobre: ' || coalesce(v_docs, 'documento') || '.',
    now(), v_uid, true,
    jsonb_build_object('origem_solicitacao_documento_id', p_solicitacao_id, 'cobranca_documento', true)
  );
end;
$$;

revoke execute on function public.cobrar_documento_cliente(uuid) from public;
grant execute on function public.cobrar_documento_cliente(uuid) to authenticated;
