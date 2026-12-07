-- Portal do cliente (fase 1.2) — rastro do convite ao cliente.
--
-- Quem dá acesso ao portal é a edge function `convidar-cliente` (service role):
-- cria o auth user (admin.inviteUserByEmail, com magic link), insere em
-- public.usuarios (tipo 'cliente', onboarded_em NULL → passa pela ciência) com
-- escritorio_origem_id (o gatilho usuarios→membros cria o vínculo com papel
-- 'cliente', migration 08) e liga clientes.usuario_id. Estas colunas guardam o
-- RASTRO do convite na própria linha do cliente (quem convidou e quando) — a
-- trilha de auditoria fica em `auditoria` (acao 'cliente.convidado').
--
-- clientes.usuario_id já existe desde a migration 03.
alter table public.clientes
  add column if not exists portal_convidado_em  timestamptz,
  add column if not exists portal_convidado_por uuid references public.usuarios(id) on delete set null;

comment on column public.clientes.portal_convidado_em  is 'Quando o cliente foi convidado para o portal (NULL = nunca).';
comment on column public.clientes.portal_convidado_por is 'Quem (usuarios.id) convidou o cliente para o portal.';
