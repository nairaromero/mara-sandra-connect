-- Documento enviado pelo cliente para ATENDER UM PEDIDO é salvo com o nome do
-- DOCUMENTO SOLICITADO (ex.: "Comprovante de residência.pdf"), não com o nome
-- cru do arquivo enviado (ex.: "CamScanner 04-12-2026 10.37.pdf"). A extensão do
-- arquivo é mantida. Envio ESPONTÂNEO (sem pedido) guarda o nome original.
--
-- Rótulo = documento_tipo_label(tipo do documento), a mesma fonte do título da
-- tarefa e do e-mail. Tipo 'outro' (sem rótulo canônico) mantém o nome original.
--
-- Corpo parte do pg_get_functiondef vivo do staging; muda SÓ o nome_arquivo.
-- Idempotente.

create or replace function public.cliente_enviar_documento(
  p_caso_id uuid, p_storage_path text, p_nome text,
  p_tipo text default 'outro', p_solicitacao_id uuid default null
) returns uuid
language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare
  v_esc uuid; v_doc uuid; v_tipo public.tipo_documento; v_sol uuid;
  v_nome text; v_rotulo text; v_ext text;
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

  -- Nome: atendendo um pedido, usa o rótulo do que foi SOLICITADO (mesmo caminho
  -- do título da tarefa), mantendo a extensão. Sem pedido ou tipo 'outro': nome original.
  v_nome := p_nome;
  if v_sol is not null and v_tipo is distinct from 'outro'::public.tipo_documento then
    v_rotulo := nullif(btrim(coalesce(public.documento_tipo_label(v_tipo::text), '')), '');
    if v_rotulo is not null then
      v_ext := coalesce((regexp_match(p_nome, '(\.[^.]+)$'))[1], '');
      v_nome := v_rotulo || v_ext;
    end if;
  end if;

  -- grava o doc "a conferir" (conferido_em null) com o vínculo ao pedido no
  -- PRÓPRIO documento — não toca na solicitação (gatilho do parceiro).
  insert into public.documentos
    (caso_id, escritorio_id, nome_arquivo, storage_path, tipo, uploaded_by, conferido_em, visivel_cliente, download_cliente, solicitacao_id)
  values (p_caso_id, v_esc, v_nome, p_storage_path, v_tipo, auth.uid(), null, false, false, v_sol)
  returning id into v_doc;
  return v_doc;
end;
$function$;
