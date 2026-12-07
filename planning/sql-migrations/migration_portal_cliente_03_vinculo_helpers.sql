-- Portal do cliente (fase 0) — parte 3/6: ponte cliente↔login + funções-túnel.
--
-- Uma fonte de verdade para "o cliente logado alcança isto": caso_do_cliente /
-- sou_este_cliente. Toda policy do cliente passa por elas, e elas passam por
-- portal_cliente_ativo() — então DESLIGAR o módulo corta o acesso na hora.

-- Ponte registro-do-cliente -> identidade de login. Uma pessoa pode ser cliente
-- de vários escritórios (uma linha clientes por escritório), igual parceiro.
alter table public.clientes
  add column if not exists usuario_id uuid references public.usuarios(id) on delete set null;

create index if not exists clientes_usuario_id_idx
  on public.clientes (usuario_id);

create unique index if not exists clientes_esc_usuario_key
  on public.clientes (escritorio_id, usuario_id)
  where usuario_id is not null;

-- O escritório ativo tem o módulo do portal ligado?
create or replace function public.portal_cliente_ativo()
returns boolean
language sql stable security definer set search_path to ''
as $$
  select exists (
    select 1 from public.escritorio_integracoes i
     where i.escritorio_id = (select private.escritorio_ativo())
       and i.tipo = 'portal_cliente'
       and i.ativo
  )
$$;

-- O vínculo ativo da pessoa é de cliente? (espelha parceiro_ativo())
create or replace function public.is_cliente()
returns boolean
language sql stable security definer set search_path to ''
as $$
  select coalesce((select v.tipo_acesso = 'cliente' from private.meu_vinculo() v), false)
$$;

-- ESTE caso é do cliente logado (ownership + módulo ligado). Espelha caso_do_parceiro().
create or replace function public.caso_do_cliente(p_caso_id uuid)
returns boolean
language sql stable security definer set search_path to ''
as $$
  select (select public.portal_cliente_ativo())
     and exists (
       select 1
         from public.casos c
         join public.clientes cl on cl.id = c.cliente_id
        where c.id = p_caso_id
          and c.escritorio_id = (select private.escritorio_ativo())
          and cl.usuario_id = (select auth.uid())
     )
$$;

-- Sou dono DESTE registro de cliente (ownership + módulo ligado).
create or replace function public.sou_este_cliente(p_cliente_id uuid)
returns boolean
language sql stable security definer set search_path to ''
as $$
  select (select public.portal_cliente_ativo())
     and exists (
       select 1 from public.clientes cl
        where cl.id = p_cliente_id
          and cl.escritorio_id = (select private.escritorio_ativo())
          and cl.usuario_id = (select auth.uid())
     )
$$;

-- Chamadas por policies rodam como o papel que consulta (authenticated): precisa EXECUTE.
grant execute on function public.portal_cliente_ativo()      to authenticated;
grant execute on function public.is_cliente()                to authenticated;
grant execute on function public.caso_do_cliente(uuid)       to authenticated;
grant execute on function public.sou_este_cliente(uuid)      to authenticated;
