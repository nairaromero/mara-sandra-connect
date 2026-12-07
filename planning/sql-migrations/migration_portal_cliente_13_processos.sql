-- Portal do cliente (fase 1.2) — números de processo/requerimento do caso.
--
-- Cliente com vários casos (ex.: auxílio-doença no INSS + ação cível na Justiça)
-- precisa distinguir um do outro. Além da esfera (vem de casos.fase, já na tela),
-- mostramos o IDENTIFICADOR: nº do processo (judicial) e nº do requerimento (admin).
-- O cliente não lê processos_* direto (RLS). RPC do portal, autorizado como os
-- outros (interno/parceiro/caso_do_cliente). Um caso pode ter mais de um.
create or replace function public.processos_do_caso(p_caso_id uuid)
 returns table(esfera text, numero text)
 language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  with acesso as (
    select c.id
    from public.casos c
    where c.id = p_caso_id
      and c.escritorio_id = (select private.escritorio_ativo())
      and (public.is_interno() or c.parceiro_id = auth.uid() or public.caso_do_cliente(c.id))
  )
  select 'admin'::text, pa.numero_requerimento
  from public.processos_admin pa
  join acesso a on a.id = pa.caso_id
  where coalesce(pa.numero_requerimento, '') <> ''
  union all
  select 'judicial'::text, pj.numero_processo
  from public.processos_judiciais pj
  join acesso a on a.id = pj.caso_id
  where coalesce(pj.numero_processo, '') <> ''
$function$;

revoke execute on function public.processos_do_caso(uuid) from public;
grant execute on function public.processos_do_caso(uuid) to authenticated;
