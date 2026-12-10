-- Portal do cliente (fase 1) — NATUREZA do caso (previdenciário × cível).
--
-- Pedido da Naira: o portal agrupa os casos do cliente por setor e só mostra a
-- "caixa" de um setor se houver caso registrado nele. Para isso o caso precisa
-- saber a própria natureza. Não dá para inferir com segurança pelo
-- tipo_beneficio (texto livre) — é um dado que o escritório marca.
--
-- text + CHECK (não enum): extensível por splice aditivo se um dia entrar
-- trabalhista/família, sem ALTER TYPE. Default 'previdenciario' — a área
-- principal do escritório; os casos cíveis o escritório marca na criação.
alter table public.casos
  add column if not exists natureza text not null default 'previdenciario';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.casos'::regclass and conname = 'casos_natureza_check'
  ) then
    alter table public.casos
      add constraint casos_natureza_check check (natureza = any (array['previdenciario','civel']::text[]));
  end if;
end $$;

comment on column public.casos.natureza is 'Setor do caso: previdenciario | civel. Agrupa o acompanhamento do cliente no portal.';
