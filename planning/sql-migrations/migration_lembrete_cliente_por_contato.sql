-- Portal do cliente — lembrete por e-mail para cliente SÓ COM CONTATO (sem login).
-- Pedido da Naira (12/12): a opção de lembrete por e-mail deve valer sempre que
-- houver CONTATO do cliente (e-mail), não só quando o cliente tem login no portal.
--
-- Antes: toda a cadeia (preferência, dedup, pendentes) era chaveada pelo LOGIN
-- do portal (cliente_usuario_id) e o e-mail ia só para usuarios.email. Cliente
-- com e-mail de contato mas sem convite ao portal ficava de fora.
-- Agora: chaveada por cliente_id; destinatário = usuarios.email (login) OU
-- clientes.email (contato), nessa ordem (coalesce). Cliente só-com-contato passa
-- a receber os lembretes automáticos de perícia/audiência.
--
-- SUBSTITUI o keying de migration_portal_cliente_15 + migration_portal_cliente_18
-- (as duas ganham NOTA apontando pra cá). As duas tabelas já estão em EXCLUIR do
-- espelho-staging.sh (RLS, log/escolha); re-chavear não muda isso.
-- Idempotente: cada bloco de schema só roda se a coluna cliente_id ainda não existe.

-- ---------------------------------------------------------------------------
-- 1. Re-chavear cliente_lembrete_preferencia: cliente_usuario_id -> cliente_id
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'cliente_lembrete_preferencia'
       and column_name = 'cliente_id'
  ) then
    alter table public.cliente_lembrete_preferencia
      add column cliente_id uuid references public.clientes (id) on delete cascade;
    update public.cliente_lembrete_preferencia p
       set cliente_id = cl.id
      from public.clientes cl
     where cl.usuario_id = p.cliente_usuario_id and cl.escritorio_id = p.escritorio_id;
    delete from public.cliente_lembrete_preferencia where cliente_id is null; -- órfãs
    alter table public.cliente_lembrete_preferencia alter column cliente_id set not null;
    alter table public.cliente_lembrete_preferencia drop constraint cliente_lembrete_preferencia_pkey;
    alter table public.cliente_lembrete_preferencia add primary key (escritorio_id, cliente_id);
    alter table public.cliente_lembrete_preferencia drop column cliente_usuario_id;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Re-chavear cliente_lembrete_envios: cliente_usuario_id -> cliente_id
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'cliente_lembrete_envios'
       and column_name = 'cliente_id'
  ) then
    alter table public.cliente_lembrete_envios
      add column cliente_id uuid references public.clientes (id) on delete cascade;
    update public.cliente_lembrete_envios x
       set cliente_id = cl.id
      from public.clientes cl
     where cl.usuario_id = x.cliente_usuario_id and cl.escritorio_id = x.escritorio_id;
    delete from public.cliente_lembrete_envios where cliente_id is null; -- órfãs
    alter table public.cliente_lembrete_envios alter column cliente_id set not null;
    alter table public.cliente_lembrete_envios
      drop constraint cliente_lembrete_envios_evento_id_cliente_usuario_id_key;
    alter table public.cliente_lembrete_envios
      add constraint cliente_lembrete_envios_evento_cliente_key unique (evento_id, cliente_id);
    alter table public.cliente_lembrete_envios drop column cliente_usuario_id;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. get_lembrete_cliente_escritorio: "tem e-mail pra lembrar" (login OU contato)
--    O retorno mudou (tem_acesso -> tem_email) => drop antes do create.
-- ---------------------------------------------------------------------------
drop function if exists public.get_lembrete_cliente_escritorio(uuid);
create or replace function public.get_lembrete_cliente_escritorio(p_cliente_id uuid)
returns table(tem_email boolean, recebe boolean)
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_esc uuid; v_email text; v_modulo boolean;
begin
  if not public.is_interno() then
    raise exception 'apenas a equipe' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('public.clientes'::regclass, p_cliente_id);
  v_esc := (select private.escritorio_ativo());
  -- Destinatário: login do portal (usuarios.email) OU e-mail de contato (clientes.email).
  select nullif(btrim(coalesce(u.email, cl.email, '')), '')
    into v_email
    from public.clientes cl
    left join public.usuarios u on u.id = cl.usuario_id
   where cl.id = p_cliente_id and cl.escritorio_id = v_esc;
  -- Só vale com o módulo do portal ligado (é o mesmo gate do cron de envio).
  v_modulo := exists (
    select 1 from public.escritorio_integracoes i
     where i.escritorio_id = v_esc and i.tipo = 'portal_cliente' and i.ativo
  );
  if v_email is null or not v_modulo then
    return query select false, false;
    return;
  end if;
  return query select true,
    not exists (select 1 from public.cliente_lembrete_preferencia p
                 where p.cliente_id = p_cliente_id and p.escritorio_id = v_esc and p.modo = 'nunca');
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. set_lembrete_cliente_escritorio: preferência por cliente_id (não exige login)
-- ---------------------------------------------------------------------------
create or replace function public.set_lembrete_cliente_escritorio(p_cliente_id uuid, p_receber boolean)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_esc uuid;
begin
  if not public.tem_permissao('casos:editar') then
    raise exception 'sem permissão para alterar o cliente' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('public.clientes'::regclass, p_cliente_id);
  v_esc := (select private.escritorio_ativo());
  if p_receber then
    delete from public.cliente_lembrete_preferencia
     where cliente_id = p_cliente_id and escritorio_id = v_esc;
  else
    insert into public.cliente_lembrete_preferencia (escritorio_id, cliente_id, modo)
    values (v_esc, p_cliente_id, 'nunca')
    on conflict (escritorio_id, cliente_id) do update set modo = 'nunca', atualizado_em = now();
  end if;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. lembretes_cliente_pendentes: destinatário = login OU contato; por cliente_id
--    Retorno mudou (cliente_usuario_id -> cliente_id) => drop antes do create.
-- ---------------------------------------------------------------------------
drop function if exists public.lembretes_cliente_pendentes();
create or replace function public.lembretes_cliente_pendentes()
returns table(evento_id uuid, escritorio_id uuid, cliente_id uuid, email text,
              nome_cliente text, tipo text, quando text, local text,
              natureza text, tipo_beneficio text)
language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select e.id, c.escritorio_id, cl.id,
         nullif(btrim(coalesce(u.email, cl.email, '')), ''),
         cl.nome, e.tipo::text,
         public.compromisso_quando_br(e.start_at), e.local, c.natureza, c.tipo_beneficio
    from public.agenda_eventos e
    join public.casos c     on c.id = e.caso_id
    join public.clientes cl on cl.id = c.cliente_id
    left join public.usuarios u on u.id = cl.usuario_id
   where e.tipo in ('pericia', 'audiencia')
     and e.restrito_a is null
     and e.start_at > now()
     -- destinatário: login (usuarios.email) OU contato (clientes.email)
     and nullif(btrim(coalesce(u.email, cl.email, '')), '') is not null
     and c.contato_cliente
     and exists (select 1 from public.escritorio_integracoes i
                  where i.escritorio_id = c.escritorio_id and i.tipo = 'portal_cliente' and i.ativo)
     and case when e.tipo = 'pericia' then public.pericia_data_lembrete(e.start_at)
              else public.audiencia_data_lembrete(e.start_at) end
           <= (now() at time zone 'America/Sao_Paulo')::date
     and not exists (select 1 from public.cliente_lembrete_preferencia p
                      where p.cliente_id = cl.id
                        and p.escritorio_id = c.escritorio_id and p.modo = 'nunca')
     and not exists (select 1 from public.cliente_lembrete_envios x
                      where x.evento_id = e.id and x.cliente_id = cl.id
                        and x.status = 'enviado')
$function$;

-- ---------------------------------------------------------------------------
-- 6. Grants (iguais aos de antes)
-- ---------------------------------------------------------------------------
revoke execute on function public.get_lembrete_cliente_escritorio(uuid) from public;
revoke execute on function public.set_lembrete_cliente_escritorio(uuid, boolean) from public;
grant execute on function public.get_lembrete_cliente_escritorio(uuid) to authenticated;
grant execute on function public.set_lembrete_cliente_escritorio(uuid, boolean) to authenticated;
revoke execute on function public.lembretes_cliente_pendentes() from public;
grant execute on function public.lembretes_cliente_pendentes() to service_role;
