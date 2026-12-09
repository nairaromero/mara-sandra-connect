-- Portal do cliente (fase 2) — COLETA de documentos: o escritório pede ao
-- cliente, o cliente envia pelo portal, a equipe CONFERE antes de atender.
--
-- Decisões da Naira: pedir por pedido (visivel_cliente na solicitação); o
-- cliente também pode enviar espontâneo (p_solicitacao_id nulo); e o que ele
-- envia entra "a conferir" — não fecha o pedido sozinho (a equipe confere e aí
-- atende). Reaproveita solicitacoes_documento + documentos + caso_do_cliente.

-- 1) Marca do pedido ao cliente. O "recebido, a conferir" NÃO fica na
--    solicitação (um gatilho, trg_solicitacao_parceiro_guard, barra update de
--    não-interno) — é derivado do DOCUMENTO enviado (documentos.solicitacao_id +
--    conferido_em null). Só a equipe (interno), ao conferir, atende a solicitação.
alter table public.solicitacoes_documento
  add column if not exists visivel_cliente boolean not null default false;

-- 2) Conferência do documento (conferido_em null = a conferir)
alter table public.documentos
  add column if not exists conferido_em  timestamptz,
  add column if not exists conferido_por uuid references public.usuarios (id) on delete set null;

-- 3) O cliente vê os pedidos feitos A ELE (visivel_cliente) do próprio caso.
alter policy solicitacoes_select on public.solicitacoes_documento
  using (
    (select public.is_interno())
    or public.caso_do_parceiro(caso_id)
    or (public.caso_do_cliente(caso_id) and visivel_cliente)
  );

-- 3b) O cliente também vê os DOCUMENTOS que ELE MESMO enviou (pra mostrar
--     "enviado — em conferência" no portal), além dos compartilhados com ele.
alter policy documentos_select on public.documentos
  using (
    (select public.is_interno())
    or (public.caso_do_parceiro(caso_id) and visivel_parceiro)
    or (public.caso_do_cliente(caso_id) and visivel_cliente)
    or (public.caso_do_cliente(caso_id) and uploaded_by = (select auth.uid()))
  );

-- 4) Storage: o cliente pode SUBIR arquivo no próprio caso (espelha a do
--    parceiro). O caminho é '<caso_id>/<arquivo>'.
drop policy if exists documentos_insert_cliente on storage.objects;
create policy documentos_insert_cliente on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documentos'
    and public.caso_do_cliente((split_part(name, '/', 1))::uuid)
  );

-- 5) RPC: o cliente envia um documento (atende um pedido OU espontâneo). Cria a
--    linha em documentos (a conferir); se houver pedido, marca 'recebido' SEM
--    atender. O arquivo já subiu ao Storage pela policy acima; aqui só a metadata.
create or replace function public.cliente_enviar_documento(
  p_caso_id uuid, p_storage_path text, p_nome text,
  p_tipo text default 'outro', p_solicitacao_id uuid default null
) returns uuid
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_esc uuid; v_doc uuid; v_tipo public.tipo_documento; v_sol uuid;
begin
  if not public.is_cliente() then
    raise exception 'apenas o cliente envia pelo portal' using errcode = '42501';
  end if;
  if not public.caso_do_cliente(p_caso_id) then
    raise exception 'sem acesso a este caso' using errcode = '42501';
  end if;
  -- trava: o caminho tem que ser do PRÓPRIO caso (não subir no caso de outro)
  if split_part(p_storage_path, '/', 1) <> p_caso_id::text then
    raise exception 'caminho fora do caso' using errcode = '42501';
  end if;
  -- o pedido, se houver, tem que ser DESTE caso e ter sido feito ao cliente
  if p_solicitacao_id is not null then
    select id into v_sol from public.solicitacoes_documento
     where id = p_solicitacao_id and caso_id = p_caso_id and visivel_cliente = true;
    if v_sol is null then raise exception 'pedido inválido' using errcode = '42501'; end if;
  end if;
  begin v_tipo := p_tipo::public.tipo_documento; exception when others then v_tipo := 'outro'; end;
  select escritorio_id into v_esc from public.casos where id = p_caso_id;

  -- grava o doc "a conferir" (conferido_em null) com o vínculo ao pedido no
  -- PRÓPRIO documento — não toca na solicitação (gatilho do parceiro).
  insert into public.documentos
    (caso_id, escritorio_id, nome_arquivo, storage_path, tipo, uploaded_by, conferido_em, visivel_cliente, download_cliente, solicitacao_id)
  values (p_caso_id, v_esc, p_nome, p_storage_path, v_tipo, auth.uid(), null, false, false, v_sol)
  returning id into v_doc;
  return v_doc;
end;
$function$;

-- 6) RPC: a EQUIPE confere o que o cliente enviou e atende o pedido.
create or replace function public.conferir_envio_cliente(p_documento_id uuid, p_solicitacao_id uuid default null)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
begin
  if not public.tem_permissao('casos:editar') then
    raise exception 'sem permissão para conferir' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('public.documentos'::regclass, p_documento_id);
  update public.documentos set conferido_em = now(), conferido_por = auth.uid() where id = p_documento_id;
  if p_solicitacao_id is not null then
    perform private.exigir_no_escritorio('public.solicitacoes_documento'::regclass, p_solicitacao_id);
    update public.solicitacoes_documento
       set status = 'atendido', data_atendimento = coalesce(data_atendimento, now()),
           documento_id = coalesce(documento_id, p_documento_id)
     where id = p_solicitacao_id;
  end if;
end;
$function$;

revoke execute on function public.cliente_enviar_documento(uuid, text, text, text, uuid) from public;
revoke execute on function public.conferir_envio_cliente(uuid, uuid) from public;
grant execute on function public.cliente_enviar_documento(uuid, text, text, text, uuid) to authenticated;
grant execute on function public.conferir_envio_cliente(uuid, uuid) to authenticated;
