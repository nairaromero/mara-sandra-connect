-- Portal do cliente (fase 1.2) — a linha do tempo do cliente enche SOZINHA.
--
-- Andamento de FONTE EXTERNA oficial (INSS por e-mail, DJEN, DataJud, Legalmail,
-- Tramitação Inteligente) é "o andamento do caso" que o cliente acompanha — então
-- nasce visível ao cliente. 'interno' (nota do escritório) e 'sistema' (mecânica
-- interna) ficam escondidos; o escritório libera um específico depois, se quiser.
--
-- Fonte ÚNICA da regra: private.andamento_visivel_ao_cliente(origem). O gatilho
-- cobre TODA inserção (tela, rotinas, functions, pg_cron), então não há N cópias
-- espalhadas pelas rotinas — é um lugar só.
--
-- O gatilho só FORÇA visível=true para as origens externas; NUNCA força false.
-- Assim uma nota interna que o escritório escolheu compartilhar
-- (visivel_cliente=true já no insert) é preservada, e esconder um andamento
-- externo específico é um UPDATE depois (o gatilho é só BEFORE INSERT).
--
-- NÃO faz backfill: vale para andamentos novos. Expor histórico que o escritório
-- nunca revisou seria o tipo de "matching amplo demais" que a régua de regressão
-- caça — fica a cargo do escritório liberar o que já existe.

create or replace function private.andamento_visivel_ao_cliente(p_origem public.origem_andamento)
returns boolean
language sql
immutable
set search_path to 'public', 'pg_temp'
as $function$
  select p_origem = any (array['inss_email','djen','datajud','legalmail','tramitacao']::public.origem_andamento[]);
$function$;

create or replace function private.tg_andamento_visivel_cliente()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
begin
  if private.andamento_visivel_ao_cliente(new.origem) then
    new.visivel_cliente := true;
  end if;
  return new;
end;
$function$;

drop trigger if exists ac_visivel_cliente_por_origem on public.andamentos;
create trigger ac_visivel_cliente_por_origem
  before insert on public.andamentos
  for each row execute function private.tg_andamento_visivel_cliente();

-- O gatilho é INVOKER: quem insere (authenticated pela tela, service_role nas
-- functions/pg_cron) precisa de EXECUTE nas funções, senão o insert estoura
-- "permission denied for function" no meio da escrita.
grant execute on function private.andamento_visivel_ao_cliente(public.origem_andamento) to authenticated, service_role;
grant execute on function private.tg_andamento_visivel_cliente() to authenticated, service_role;
