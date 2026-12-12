-- Portal do cliente — LIGA/DESLIGA do contato com o cliente, por caso.
--
-- Três caminhos (pedido da Naira/Yuri):
--  - cliente nosso (sem parceiro): nasce LIGADO (default true);
--  - parceiro que autoriza o contato (checkbox no cadastro): LIGADO;
--  - parceiro que não autoriza: DESLIGADO.
-- Desligado = o cliente não vê NADA deste caso no portal e não recebe pedidos
-- nem avisos. O portão é um só: public.caso_do_cliente (toda a RLS do cliente
-- passa por ele). A equipe liga/desliga na Visão geral (set_contato_cliente).

alter table public.casos
  add column if not exists contato_cliente boolean not null default true;

comment on column public.casos.contato_cliente is
  'Liga/desliga TODO o contato com o cliente neste caso (portal, pedidos, avisos). '
  'Cliente direto nasce true; caso de parceiro nasce com o que o parceiro autorizou.';

-- Portão único: o cliente só enxerga o caso quando o contato está ligado.
create or replace function public.caso_do_cliente(p_caso_id uuid)
returns boolean
language sql
stable security definer
set search_path to ''
as $function$
  select (select public.portal_cliente_ativo())
     and exists (
       select 1
         from public.casos c
         join public.clientes cl on cl.id = c.cliente_id
        where c.id = p_caso_id
          and c.escritorio_id = (select private.escritorio_ativo())
          and cl.usuario_id = (select auth.uid())
          and c.contato_cliente
     )
$function$;

-- A tabela `casos` não passa por caso_do_cliente (usa sou_este_cliente na policy):
-- o cliente só vê a LINHA do caso quando o contato está ligado.
alter policy casos_select on public.casos
  using (
    ((parceiro_id = (select auth.uid())) and (select public.parceiro_ativo()))
    or (select public.is_interno())
    or (public.sou_este_cliente(cliente_id) and contato_cliente)
  );

-- Lembrete por e-mail também respeita o liga/desliga.
-- NOTA: SUBSTITUÍDA por migration_lembrete_cliente_por_contato.sql (12/12) — a
-- versão vigente é chaveada por cliente_id e envia para login OU contato. Não
-- reexecutar esta isolada (voltaria a exigir login e keying por cliente_usuario_id).
create or replace function public.lembretes_cliente_pendentes()
returns table(evento_id uuid, escritorio_id uuid, cliente_usuario_id uuid, email text, nome_cliente text, tipo text, quando text, local text, natureza text, tipo_beneficio text)
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select e.id, c.escritorio_id, cl.usuario_id, u.email, cl.nome, e.tipo::text,
         public.compromisso_quando_br(e.start_at), e.local, c.natureza, c.tipo_beneficio
    from public.agenda_eventos e
    join public.casos c     on c.id = e.caso_id
    join public.clientes cl on cl.id = c.cliente_id
    join public.usuarios u  on u.id = cl.usuario_id
   where e.tipo in ('pericia', 'audiencia')
     and e.restrito_a is null
     and e.start_at > now()
     and cl.usuario_id is not null
     and coalesce(u.email, '') <> ''
     and c.contato_cliente
     and exists (select 1 from public.escritorio_integracoes i
                  where i.escritorio_id = c.escritorio_id and i.tipo = 'portal_cliente' and i.ativo)
     and case when e.tipo = 'pericia' then public.pericia_data_lembrete(e.start_at)
              else public.audiencia_data_lembrete(e.start_at) end
           <= (now() at time zone 'America/Sao_Paulo')::date
     and not exists (select 1 from public.cliente_lembrete_preferencia p
                      where p.cliente_usuario_id = cl.usuario_id
                        and p.escritorio_id = c.escritorio_id and p.modo = 'nunca')
     and not exists (select 1 from public.cliente_lembrete_envios x
                      where x.evento_id = e.id and x.cliente_usuario_id = cl.usuario_id
                        and x.status = 'enviado')
$function$;

-- Liga/desliga pela equipe (Visão geral). Mudar contato = mudar acesso → audita.
create or replace function public.set_contato_cliente(p_caso_id uuid, p_ativo boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_esc uuid;
  v_antes boolean;
begin
  if not public.is_interno() or not public.tem_permissao('casos:editar') then
    raise exception 'Sem permissão para mudar o contato com o cliente.' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('public.casos'::regclass, p_caso_id);

  select escritorio_id, contato_cliente into v_esc, v_antes
    from public.casos where id = p_caso_id;

  update public.casos set contato_cliente = coalesce(p_ativo, true) where id = p_caso_id;

  perform private.auditar(
    v_esc, 'membro', 'caso.contato_cliente', 'casos', p_caso_id::text,
    jsonb_build_object('antes', v_antes, 'depois', coalesce(p_ativo, true))
  );
end;
$$;

revoke execute on function public.set_contato_cliente(uuid, boolean) from public;
grant execute on function public.set_contato_cliente(uuid, boolean) to authenticated;
