-- E-mail SECUNDÁRIO do cliente: só contato/exibição, NÃO é o login do portal.
-- O login é usuarios.email (pra onde vão as notificações). clientes.email é o
-- e-mail principal (= login, para quem já tem acesso; vira o login no convite).
-- Trocar o login do portal passa pela edge trocar-login-cliente (com re-envio de
-- acesso + auditoria); o secundário é um campo simples editado na tela.
-- Idempotente.

alter table public.clientes
  add column if not exists email_secundario text;

comment on column public.clientes.email_secundario is
  'E-mail secundário de contato (só exibição). NÃO é o login do portal (usuarios.email). As notificações seguem o login.';
