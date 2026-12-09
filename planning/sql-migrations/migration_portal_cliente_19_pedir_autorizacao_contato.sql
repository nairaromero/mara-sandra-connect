-- Portal do cliente — quando a equipe tenta LIGAR o contato num caso COM parceiro,
-- em vez de ligar direto, PEDE autorização ao parceiro. O parceiro autoriza ou
-- recusa; só com o "sim" o contato liga. (Cliente nosso, sem parceiro, liga direto
-- por set_contato_cliente, da migration 18.)

alter table public.casos
  add column if not exists contato_pedido_em  timestamptz,
  add column if not exists contato_pedido_por uuid references public.usuarios(id) on delete set null;

comment on column public.casos.contato_pedido_em is
  'Pedido de autorização de contato pendente (equipe → parceiro). Null = sem pedido.';

-- Equipe pede (ou cancela) a autorização ao parceiro. Só faz sentido com parceiro.
create or replace function public.pedir_autorizacao_contato(p_caso_id uuid, p_pedir boolean default true)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_esc uuid;
  v_parceiro uuid;
begin
  if not public.is_interno() or not public.tem_permissao('casos:editar') then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('public.casos'::regclass, p_caso_id);

  select escritorio_id, parceiro_id into v_esc, v_parceiro
    from public.casos where id = p_caso_id;
  if v_parceiro is null then
    raise exception 'Caso sem parceiro — ligue o contato direto.' using errcode = 'P0001';
  end if;

  if coalesce(p_pedir, true) then
    update public.casos
       set contato_pedido_em = now(), contato_pedido_por = auth.uid()
     where id = p_caso_id;
    perform private.auditar(v_esc, 'membro', 'caso.contato_pedido', 'casos', p_caso_id::text,
      jsonb_build_object('parceiro_id', v_parceiro));
  else
    update public.casos
       set contato_pedido_em = null, contato_pedido_por = null
     where id = p_caso_id;
    perform private.auditar(v_esc, 'membro', 'caso.contato_pedido_cancelado', 'casos', p_caso_id::text, '{}'::jsonb);
  end if;
end;
$$;

-- O PARCEIRO (dono do caso) responde: autoriza → liga o contato; recusa → fica
-- desligado. Nos dois casos o pedido some. Gate é a titularidade, não permissão.
create or replace function public.responder_autorizacao_contato(p_caso_id uuid, p_autoriza boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_esc uuid;
  v_dono boolean;
begin
  select escritorio_id, (parceiro_id = auth.uid())
    into v_esc, v_dono
    from public.casos where id = p_caso_id;
  if v_dono is not true or not public.parceiro_ativo() then
    raise exception 'Só o parceiro do caso responde a este pedido.' using errcode = '42501';
  end if;

  update public.casos
     set contato_cliente   = coalesce(p_autoriza, false),
         contato_pedido_em = null,
         contato_pedido_por = null
   where id = p_caso_id
     and contato_pedido_em is not null;   -- só responde a pedido aberto

  -- parceiro é membro (papel parceiro) do escritório → tipo_ator 'membro'.
  perform private.auditar(v_esc, 'membro', 'caso.contato_respondido', 'casos', p_caso_id::text,
    jsonb_build_object('autorizado', coalesce(p_autoriza, false), 'por', 'parceiro'));
end;
$$;

revoke execute on function public.pedir_autorizacao_contato(uuid, boolean) from public;
revoke execute on function public.responder_autorizacao_contato(uuid, boolean) from public;
grant execute on function public.pedir_autorizacao_contato(uuid, boolean) to authenticated;
grant execute on function public.responder_autorizacao_contato(uuid, boolean) to authenticated;
