-- Portal do cliente (fase 2) — LEMBRETE automático de perícia/audiência ao CLIENTE.
--
-- NOTA: lembretes_cliente_pendentes() é SUBSTITUÍDA adiante no mesmo lote
-- (migration 18, que soma `and c.contato_cliente`). Reexecutar ESTA isolada
-- voltaria a lembrar clientes de casos com o contato desligado — partir da 18.
--
-- Igual ao parceiro (migration_comunicacao_eventos_direta): job diário envia
-- sozinho. Perícia = última sexta antes (pericia_data_lembrete); audiência =
-- véspera (audiencia_data_lembrete). Diferença: vai ao CLIENTE por E-MAIL
-- (edge lembrete-cliente → _shared/email.ts), opt-out (recebe por padrão), e só
-- se o escritório tem o Portal do cliente ligado e o cliente tem acesso+e-mail.
--
-- ESPELHO (pré-staging): as duas tabelas têm RLS; decidir no espelho-staging.sh
-- (EXCLUIR as duas — envios são log e preferência é escolha do cliente; o
-- espelho é anonimizado) antes de subir, senão o espelho semanal aborta.

-- ---------------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------------
-- Opt-out: ausência de linha (ou modo 'sempre') = recebe; 'nunca' = desligado.
create table if not exists public.cliente_lembrete_preferencia (
  escritorio_id uuid not null references public.escritorios (id) on delete cascade,
  cliente_usuario_id uuid not null references public.usuarios (id) on delete cascade,
  modo text not null check (modo in ('sempre', 'nunca')),
  atualizado_em timestamptz not null default now(),
  primary key (escritorio_id, cliente_usuario_id)
);

-- Dedup: um lembrete por evento + cliente.
create table if not exists public.cliente_lembrete_envios (
  id uuid primary key default gen_random_uuid(),
  escritorio_id uuid not null references public.escritorios (id) on delete cascade,
  evento_id uuid not null references public.agenda_eventos (id) on delete cascade,
  cliente_usuario_id uuid not null references public.usuarios (id) on delete cascade,
  status text not null default 'enviado' check (status in ('enviado', 'falhou')),
  detalhe text,
  criado_em timestamptz not null default now(),
  unique (evento_id, cliente_usuario_id)
);
create index if not exists cliente_lembrete_envios_esc_idx on public.cliente_lembrete_envios (escritorio_id);

-- ---------------------------------------------------------------------------
-- 2. Domínio: herança + isolamento (molde da migration_rbac_02 / resumo_parceiros)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['cliente_lembrete_preferencia', 'cliente_lembrete_envios'] loop
    execute format('drop trigger if exists aa_herdar_escritorio on public.%I', t);
    execute format('create trigger aa_herdar_escritorio before insert or update of escritorio_id on public.%I
         for each row execute function private.tg_herdar_escritorio()', t);
    execute format('drop trigger if exists ab_suporte_nao_escreve on public.%I', t);
    execute format('create trigger ab_suporte_nao_escreve before insert or update or delete on public.%I
         for each statement execute function private.tg_suporte_nao_escreve()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists isolamento_escritorio on public.%I', t);
    execute format('create policy isolamento_escritorio on public.%I as restrictive for all to authenticated
         using (escritorio_id = (select private.escritorio_ativo()))
         with check (escritorio_id = (select private.escritorio_ativo()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Controle pela EQUIPE (não pelo cliente): a equipe liga/desliga os lembretes
--    no perfil do cliente, na tela do caso. O cliente pede; a equipe decide
--    (quer conversar/mostrar a importância antes de desligar). Decisão da Naira.
-- ---------------------------------------------------------------------------
-- (RPCs antigas, auto-serviço do cliente, foram descartadas — o cliente não
-- controla mais isso.)
drop function if exists public.get_lembrete_cliente();
drop function if exists public.set_lembrete_cliente(boolean);

create or replace function public.get_lembrete_cliente_escritorio(p_cliente_id uuid)
returns table(tem_acesso boolean, recebe boolean)
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_uid uuid; v_esc uuid;
begin
  if not public.is_interno() then
    raise exception 'apenas a equipe' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('public.clientes'::regclass, p_cliente_id);
  v_esc := (select private.escritorio_ativo());
  select cl.usuario_id into v_uid from public.clientes cl
   where cl.id = p_cliente_id and cl.escritorio_id = v_esc;
  if v_uid is null then
    return query select false, false; -- cliente sem acesso ao portal
    return;
  end if;
  return query select true,
    not exists (select 1 from public.cliente_lembrete_preferencia p
                 where p.cliente_usuario_id = v_uid and p.escritorio_id = v_esc and p.modo = 'nunca');
end;
$function$;

create or replace function public.set_lembrete_cliente_escritorio(p_cliente_id uuid, p_receber boolean)
returns void language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare v_uid uuid; v_esc uuid;
begin
  if not public.tem_permissao('casos:editar') then
    raise exception 'sem permissão para alterar o cliente' using errcode = '42501';
  end if;
  perform private.exigir_no_escritorio('public.clientes'::regclass, p_cliente_id);
  v_esc := (select private.escritorio_ativo());
  select cl.usuario_id into v_uid from public.clientes cl
   where cl.id = p_cliente_id and cl.escritorio_id = v_esc;
  if v_uid is null then
    raise exception 'cliente sem acesso ao portal' using errcode = '42501';
  end if;
  if p_receber then
    delete from public.cliente_lembrete_preferencia where cliente_usuario_id = v_uid and escritorio_id = v_esc;
  else
    insert into public.cliente_lembrete_preferencia (escritorio_id, cliente_usuario_id, modo)
    values (v_esc, v_uid, 'nunca')
    on conflict (escritorio_id, cliente_usuario_id) do update set modo = 'nunca', atualizado_em = now();
  end if;
end;
$function$;

revoke execute on function public.get_lembrete_cliente_escritorio(uuid) from public;
revoke execute on function public.set_lembrete_cliente_escritorio(uuid, boolean) from public;
grant execute on function public.get_lembrete_cliente_escritorio(uuid) to authenticated;
grant execute on function public.set_lembrete_cliente_escritorio(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Pendentes: compromissos cujo lembrete venceu e o cliente deve receber.
--    Reusa as MESMAS datas do parceiro (sexta antes / véspera). Chamada só pela
--    edge lembrete-cliente (service_role) — não pelo navegador.
-- ---------------------------------------------------------------------------
-- Data/hora do compromisso já formatada no fuso de Brasília (fonte única desse
-- formato; o módulo TS do e-mail NÃO pode importar src/lib/fuso — é Deno — então
-- recebe a string pronta, igual ao texto do parceiro que é montado no SQL).
create or replace function public.compromisso_quando_br(p_quando timestamptz)
returns text language plpgsql immutable set search_path to 'public', 'pg_temp'
as $function$
declare v_dow int; v_dia text;
begin
  if p_quando is null then return 'a confirmar'; end if;
  v_dow := extract(dow from (p_quando at time zone 'America/Sao_Paulo'))::int;
  v_dia := case v_dow
    when 0 then 'domingo'      when 1 then 'segunda-feira' when 2 then 'terça-feira'
    when 3 then 'quarta-feira' when 4 then 'quinta-feira'  when 5 then 'sexta-feira'
    when 6 then 'sábado' end;
  return to_char(p_quando at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')
    || ' (' || v_dia || ') às '
    || to_char(p_quando at time zone 'America/Sao_Paulo', 'HH24:MI');
end;
$function$;

-- drop antes do create: o tipo de retorno mudou (start_at → quando) e o
-- CREATE OR REPLACE não troca tipo de retorno.
drop function if exists public.lembretes_cliente_pendentes();
create or replace function public.lembretes_cliente_pendentes()
returns table(evento_id uuid, escritorio_id uuid, cliente_usuario_id uuid, email text,
              nome_cliente text, tipo text, quando text, local text,
              natureza text, tipo_beneficio text)
language sql stable security definer set search_path to 'public', 'pg_temp'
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
     -- módulo do portal ligado no escritório
     and exists (select 1 from public.escritorio_integracoes i
                  where i.escritorio_id = c.escritorio_id and i.tipo = 'portal_cliente' and i.ativo)
     -- a data do lembrete chegou (perícia: sexta antes; audiência: véspera)
     and case when e.tipo = 'pericia' then public.pericia_data_lembrete(e.start_at)
              else public.audiencia_data_lembrete(e.start_at) end
           <= (now() at time zone 'America/Sao_Paulo')::date
     -- o cliente não desligou os lembretes (ausência = recebe)
     and not exists (select 1 from public.cliente_lembrete_preferencia p
                      where p.cliente_usuario_id = cl.usuario_id
                        and p.escritorio_id = c.escritorio_id and p.modo = 'nunca')
     -- ainda não enviado com sucesso (status 'falhou' permite nova tentativa no dia seguinte)
     and not exists (select 1 from public.cliente_lembrete_envios x
                      where x.evento_id = e.id and x.cliente_usuario_id = cl.usuario_id
                        and x.status = 'enviado')
$function$;

revoke execute on function public.lembretes_cliente_pendentes() from public;
grant execute on function public.lembretes_cliente_pendentes() to service_role;
-- helper de formato: só o pendentes (definer, como postgres) chama; sem PUBLIC.
revoke execute on function public.compromisso_quando_br(timestamptz) from public;

-- ---------------------------------------------------------------------------
-- 5. Cron (só em produção): chama a edge assinada, todo dia 08:10 Brasília.
--    Fora da produção a edge existe e pode ser chamada à mão (harness/teste).
-- ---------------------------------------------------------------------------
do $cron$
declare v_url text;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    raise notice 'pg_cron ausente — job msc-lembrete-cliente não agendado neste ambiente.';
    return;
  end if;
  if to_regprocedure('ops.headers_sistema(text)') is null then
    raise notice 'ops.headers_sistema ausente — job msc-lembrete-cliente não agendado.';
    return;
  end if;
  select valor into v_url from public.app_config where chave = 'edge_base_url';
  if v_url is null then
    raise notice 'app_config.edge_base_url ausente — job msc-lembrete-cliente não agendado.';
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'msc-lembrete-cliente') then
    perform cron.unschedule('msc-lembrete-cliente');
  end if;
  perform cron.schedule('msc-lembrete-cliente', '10 11 * * *', format(
    $job$ select net.http_post(
      url := %L,
      headers := ops.headers_sistema('cron:lembrete-cliente'),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    ); $job$, v_url || '/lembrete-cliente'));
end
$cron$;
