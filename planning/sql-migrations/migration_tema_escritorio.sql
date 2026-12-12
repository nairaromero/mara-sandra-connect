-- migration_tema_escritorio: RPC dedicada para o TEMA do escritório, guardado em
-- escritorio_config.marca.tema (jsonb). Aditiva e idempotente; NÃO altera a
-- escritorio_definir_marca (assinatura/grants preservados). O id do preset é
-- validado no servidor (padrao|ambar|marinho|bordo), a tela espelha a lista em
-- src/lib/tema/temas.ts. Audita como escritorio.marca (quem muda a marca audita).

create or replace function public.escritorio_definir_tema(p_tema text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_esc uuid := private.escritorio_ativo();
  v_marca jsonb;
begin
  if v_esc is null or not private.tem_permissao('escritorio:configurar', null) then
    raise exception 'só quem configura o escritório altera a marca' using errcode = '42501';
  end if;
  if p_tema is not null and p_tema <> '' and p_tema not in ('padrao', 'ambar', 'marinho', 'bordo') then
    raise exception 'tema inválido';
  end if;

  insert into public.escritorio_config (escritorio_id) values (v_esc) on conflict (escritorio_id) do nothing;
  select coalesce(c.marca, '{}'::jsonb) into v_marca from public.escritorio_config c where c.escritorio_id = v_esc;

  -- padrao / vazio = sem override (herda a paleta do produto): remove a chave.
  if p_tema is null or p_tema = '' or p_tema = 'padrao' then
    v_marca := v_marca - 'tema';
  else
    v_marca := v_marca || jsonb_build_object('tema', p_tema);
  end if;
  v_marca := jsonb_strip_nulls(v_marca);

  update public.escritorio_config set marca = v_marca, updated_at = now() where escritorio_id = v_esc;
  perform private.auditar(v_esc, 'membro', 'escritorio.marca', 'escritorio_config', v_esc::text,
                          jsonb_build_object('campos', to_jsonb(array['tema'])));
  return v_marca;
end;
$function$;

revoke all on function public.escritorio_definir_tema(text) from public;
grant execute on function public.escritorio_definir_tema(text) to authenticated;
