-- Portal do cliente (fase 1.2) — aceite leve (ciência) do cliente.
--
-- O cliente final não assina DPA (é o titular dos dados, não um prestador). No
-- primeiro acesso ele dá uma CIÊNCIA leve; esta RPC grava o aceite do PRÓPRIO
-- usuário logado. Mesma mecânica do parceiro (onboarded_em + termos_versao),
-- mas sem assinatura/hash de documento.
--
-- A VERSÃO vigente vive só na constante TS (_shared/termos.ts:TERMOS_CLIENTE_VERSAO)
-- e chega por parâmetro — o SQL não fixa a versão (mesma regra do aceite do
-- parceiro e da senha do Meu INSS).
--
-- SECURITY DEFINER: grava em usuarios do próprio auth.uid(); só cliente chama.
create or replace function public.registrar_aceite_cliente(p_versao text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if coalesce(trim(p_versao), '') = '' then
    raise exception 'versão dos termos ausente' using errcode = '22023';
  end if;
  if not public.is_cliente() then
    raise exception 'apenas o cliente registra a própria ciência' using errcode = '42501';
  end if;
  update public.usuarios
     set onboarded_em = coalesce(onboarded_em, now()),
         aceitou_termos_em = now(),
         termos_versao = p_versao
   where id = auth.uid();
end;
$function$;

revoke execute on function public.registrar_aceite_cliente(text) from public;
grant execute on function public.registrar_aceite_cliente(text) to authenticated;
