-- #323 (decisão da Naira, 08/12): encerrar uma solicitação externa SEM o
-- documento passa a exigir justificativa. O "Dispensar" de hoje vira "Revogar":
-- um caminho só, com motivo obrigatório, registrado no caso (andamento) e na
-- trilha (auditoria). O freio é no banco, não só na tela — mesmo idioma da
-- perícia (RPC seta um GUC local; a guarda recusa o status 'dispensado' direto
-- de quem está logado sem passar pela RPC).

alter table public.solicitacoes_documento
  add column if not exists motivo_dispensa text;

-- RPC: revoga (dispensa com motivo) uma solicitação pendente.
create or replace function public.revogar_solicitacao(p_id uuid, p_motivo text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_caso   uuid;
  v_escr   uuid;
  v_status text;
  v_autor  text;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if not public.tem_permissao('casos:editar') then
    raise exception 'Sem permissão para revogar a solicitação.' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('solicitacoes_documento'::regclass, p_id);

  select caso_id, escritorio_id, status
    into v_caso, v_escr, v_status
    from public.solicitacoes_documento
   where id = p_id;
  if not found then
    raise exception 'Solicitação não encontrada.' using errcode = 'no_data_found';
  end if;
  if v_status <> 'pendente' then
    raise exception 'Só dá para revogar uma solicitação pendente.' using errcode = 'P0001';
  end if;
  if v_motivo = '' then
    raise exception 'Informe o motivo da revogação.' using errcode = 'MSC07';
  end if;

  -- Libera a guarda só para este UPDATE (GUC local à transação).
  perform set_config('app.revogar_solicitacao', p_id::text, true);
  update public.solicitacoes_documento
     set status           = 'dispensado',
         motivo_dispensa  = v_motivo,
         data_atendimento = now()
   where id = p_id;
  perform set_config('app.revogar_solicitacao', '', true);

  select nullif(btrim(u.nome), '') into v_autor
    from public.usuarios u where u.id = auth.uid();

  insert into public.andamentos
    (caso_id, origem, titulo, descricao, data_evento, criado_por, visivel_parceiro, metadata)
  values
    (v_caso, 'interno',
     'Solicitação de documento revogada',
     'Revogada por ' || coalesce(v_autor, 'equipe') || '. Motivo: ' || v_motivo,
     now(), auth.uid(), false,
     jsonb_build_object('origem_solicitacao_documento_id', p_id, 'solicitacao_revogada', true));

  perform private.auditar(
    v_escr, 'membro', 'solicitacao.revogada', 'solicitacoes_documento', p_id::text,
    jsonb_build_object('motivo', v_motivo, 'caso_id', v_caso));
end;
$function$;

revoke all on function public.revogar_solicitacao(uuid, text) from public, anon;
grant execute on function public.revogar_solicitacao(uuid, text) to authenticated;

-- Guarda: status 'dispensado' escrito direto por quem está logado (fora da RPC)
-- é recusado. Sistema (auth.uid() nulo), cascata (pg_trigger_depth>1) e a RPC
-- (que seta o GUC) passam.
create or replace function public.tg_solicitacao_dispensa_exige_motivo()
 returns trigger
 language plpgsql
as $function$
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return new; end if;
  if new.status <> 'dispensado' or old.status is not distinct from new.status then
    return new;
  end if;
  if coalesce(current_setting('app.revogar_solicitacao', true), '') = new.id::text then
    return new;
  end if;
  raise exception 'Solicitação só é dispensada com motivo — use Revogar.' using errcode = 'MSC07';
end;
$function$;

revoke all on function public.tg_solicitacao_dispensa_exige_motivo() from public, anon, authenticated;

drop trigger if exists zz_dispensa_exige_motivo on public.solicitacoes_documento;
create trigger zz_dispensa_exige_motivo
  before update of status on public.solicitacoes_documento
  for each row execute function public.tg_solicitacao_dispensa_exige_motivo();
