-- Portal do cliente (fase 0) — parte 4/6: flags de visibilidade (LGPD).
--
-- Default false = conservador: nada aparece pro cliente até ser marcado. A equipe
-- marca "compartilhar com o cliente"; as rotinas de sistema (INSS/DJEN/DataJud/
-- Legalmail) marcarão visivel_cliente=true nos andamentos oficiais ao criá-los
-- (fase 1). Espelha visivel_parceiro/download_parceiro.
alter table public.andamentos
  add column if not exists visivel_cliente boolean not null default false;

alter table public.documentos
  add column if not exists visivel_cliente boolean not null default false;

-- download_cliente é o freio do DOWNLOAD do arquivo (parity com download_parceiro);
-- visivel_cliente é o que faz o documento APARECER na lista do cliente.
alter table public.documentos
  add column if not exists download_cliente boolean not null default false;
