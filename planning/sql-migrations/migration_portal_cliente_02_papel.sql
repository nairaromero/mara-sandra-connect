-- Portal do cliente (fase 0) — parte 2/6: papel de sistema "cliente".
--
-- Papel de sistema (escritorio_id null), tipo_acesso 'cliente'. NÃO recebe
-- nenhuma das 26 permissões do catálogo (D3): o acesso do cliente é 100% por
-- titularidade (ver parte 3) + flags de visibilidade (parte 4), nunca por
-- permissão. A escrita fica barrada pelas policies RESTRITIVAS perm_* que exigem
-- casos:editar / documentos:enviar, que o cliente não tem.
--
-- tipo_acesso é text com CHECK; precisa aceitar 'cliente' antes do insert.
alter table public.papeis
  drop constraint if exists papeis_tipo_acesso_check;
alter table public.papeis
  add constraint papeis_tipo_acesso_check
  check (tipo_acesso = any (array['interno'::text, 'parceiro'::text, 'cliente'::text]));

-- Idempotente: só insere se ainda não existe o papel de sistema 'cliente'.
-- (papeis_chave_uk é único em COALESCE(escritorio_id, zero-uuid)+chave.)
insert into public.papeis (id, escritorio_id, chave, nome, descricao, tipo_acesso, ordem)
select gen_random_uuid(), null, 'cliente', 'Cliente',
       'Titular do caso: acessa somente o próprio caso pelo portal do cliente.',
       'cliente', 6
where not exists (
  select 1 from public.papeis where escritorio_id is null and chave = 'cliente'
);
