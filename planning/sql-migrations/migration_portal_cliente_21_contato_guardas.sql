-- Portal do cliente — fecha no SERVIDOR as invariantes do contato que, até aqui,
-- só a tela garantia (revisão sênior, 2026-12-09):
--
--  (1) set_contato_cliente NÃO liga caso COM parceiro. A autorização de um caso
--      de parceiro é do PARCEIRO (pedir_autorizacao_contato → responder_...).
--      A equipe pode DESLIGAR direto, mas não LIGAR por aqui. Antes, um interno
--      com casos:editar ligava o contato de um caso de parceiro por API/console
--      sem o parceiro autorizar (consentimento/LGPD). A tela já só chamava com
--      p_ativo=false em caso de parceiro — este guard apenas fecha o atalho.
--
--  (2) uma solicitação só pode ser "visível ao cliente" se o contato do caso
--      estiver ligado. Era imposto só no SolicitarDocBotao; pelo dialog de
--      edição dava para gravar visivel_cliente=true num caso com contato
--      desligado, abrindo uma tarefa de acompanhamento que o cliente nunca
--      poderia cumprir (a RLS esconde o caso dele). Fonte única no banco: as
--      duas telas e qualquer caminho de API passam por este gatilho.

-- (1) -----------------------------------------------------------------------
create or replace function public.set_contato_cliente(p_caso_id uuid, p_ativo boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_esc uuid;
  v_antes boolean;
  v_parceiro uuid;
begin
  if not public.is_interno() or not public.tem_permissao('casos:editar') then
    raise exception 'Sem permissão para mudar o contato com o cliente.' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('public.casos'::regclass, p_caso_id);

  select escritorio_id, contato_cliente, parceiro_id
    into v_esc, v_antes, v_parceiro
    from public.casos where id = p_caso_id;

  -- Caso com parceiro: ligar é só pela autorização do parceiro. Desligar, ok.
  if coalesce(p_ativo, true) and v_parceiro is not null then
    raise exception 'Caso com parceiro: a autorização do contato é do parceiro. Peça a autorização.'
      using errcode = 'P0001';
  end if;

  update public.casos set contato_cliente = coalesce(p_ativo, true) where id = p_caso_id;

  perform private.auditar(
    v_esc, 'membro', 'caso.contato_cliente', 'casos', p_caso_id::text,
    jsonb_build_object('antes', v_antes, 'depois', coalesce(p_ativo, true))
  );
end;
$$;

revoke execute on function public.set_contato_cliente(uuid, boolean) from public;
grant execute on function public.set_contato_cliente(uuid, boolean) to authenticated;

-- (2) -----------------------------------------------------------------------
-- BEFORE: zera visivel_cliente quando o caso está com o contato desligado.
-- Roda antes do trg_solicitacao_cliente_tarefa (AFTER), então a tarefa de
-- acompanhamento também não nasce. Não mexe quando o contato está ligado.
create or replace function public._solicitacao_respeita_contato()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(NEW.visivel_cliente, false)
     and NEW.caso_id is not null
     and not exists (
       select 1 from public.casos c
        where c.id = NEW.caso_id and c.contato_cliente
     ) then
    NEW.visivel_cliente := false;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_solicitacao_respeita_contato on public.solicitacoes_documento;
create trigger trg_solicitacao_respeita_contato
  before insert or update of visivel_cliente, caso_id on public.solicitacoes_documento
  for each row execute function public._solicitacao_respeita_contato();
