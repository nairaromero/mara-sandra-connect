-- Publicação do laudo, depois da revisão do lote (30/11/2026).
--
-- O que muda em relação à migration_publicacao_laudo_avisa_conferencia:
--  1. Cada publicação gera a SUA tarefa de prazo. Antes, com uma análise de
--     laudo aberta no processo, a publicação seguinte (laudo social depois do
--     médico, laudo complementar) só acrescentava texto na análise antiga e o
--     prazo novo ficava sem lembrete.
--  2. Com MAIS DE UMA perícia aguardando laudo no processo, a publicação não
--     marca nenhuma conferência: abre "Analisar publicação do laudo" e quem lê
--     decide de qual é (decisão da Naira). Com uma só, avisa a dela, como antes.
--  3. O reconhecimento do texto (`private.publicacao_fala_do_laudo`) aceita as
--     redações comuns que escapavam — "(art. 477, §1º, do CPC)" no meio da
--     frase, "vista às partes do laudo", "quanto ao laudo", "o(s) laudo(s)" — e
--     deixa de fora laudo que não é de perícia (laudo técnico, LTCAT, PPP).
--  4. Mandar manifestar sobre o laudo vale mais que "sentença" ou "acordo"
--     citados no resto do texto.
--
-- Na dúvida, não avisa: a tarefa de prazo da publicação nasce de qualquer forma.
-- Os exemplos reais ficam em e2e/publicacoes-laudo.ts e rodam contra o banco
-- em e2e/tests/publicacao-laudo-redacoes.spec.ts.
--
-- A função do gatilho partiu do pg_get_functiondef do STAGING em 30/11/2026
-- (md5 igual em staging e local). Idempotente.

create or replace function private.publicacao_fala_do_laudo(p_texto text)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  t text;
begin
  if p_texto is null then return false; end if;
  -- Laudo que não é de perícia: técnico de empresa, LTCAT, PPP.
  if p_texto ~* 'ltcat|laudos?\s+t[ée]cnic|perfil\s+profissiogr'
     and p_texto !~* 'laudos?\s+(pericia|m[ée]dic|social|complementar|do\s+perit)' then
    return false;
  end if;

  -- Limpa o que quebra a frase sem ser fim de frase: parênteses inteiros
  -- ("(art. 477, §1º, do CPC)", "o(s) laudo(s)") e ponto de abreviatura.
  t := regexp_replace(p_texto, '\([^)]{0,120}\)', '', 'g');
  t := regexp_replace(t, '\m(arts?|fls?|inc|n|nº|par|c/c)\.', '\1', 'gi');

  return
    -- "manifestem-se ... sobre / acerca do / quanto ao / a respeito do laudo"
    t ~* 'manifest[^.]{0,160}(sobre|acerca\s+d[oe]s?|quanto\s+a[os]{1,2}|a\s+respeito\s+d[oe]s?)\s+(os?\s+)?laudos?'
    -- "vista / ciência às partes do laudo"
    or t ~* '(vista|ci[êe]ncia)[^.]{0,80}\s(d[oe]s?|sobre\s+os?|acerca\s+d[oe]s?)\s+laudos?';
end;
$$;

comment on function private.publicacao_fala_do_laudo(text) is
  'A publicacao manda as partes verem/manifestarem sobre o laudo da pericia? Unica decisao desse texto; usada pelo gatilho da publicacao.';

revoke all on function private.publicacao_fala_do_laudo(text) from public, anon, authenticated;
grant execute on function private.publicacao_fala_do_laudo(text) to service_role;

CREATE OR REPLACE FUNCTION public.tg_publicacao_acionavel_cria_tarefa()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_texto    text;
  v_cliente  text;
  v_gatilho  text;
  v_titulo   text;
  v_uteis    int;
  v_due      timestamptz;
  v_laudo    boolean := false;
  v_conf     int := 0;
  v_extra    text := '';
begin
  if NEW.caso_id is null then return NEW; end if;
  -- Só o que chega automaticamente dos tribunais.
  if NEW.origem not in ('djen', 'datajud') then return NEW; end if;
  -- Andamento nascido dos próprios fluxos de aviso: não morder o rabo.
  if NEW.metadata ? 'tipo_aviso' then return NEW; end if;
  if NEW.data_evento is not null and NEW.data_evento < (now() - interval '30 days') then
    return NEW;
  end if;

  v_texto := coalesce(NEW.titulo, '') || ' ' || coalesce(NEW.descricao, '');

  -- Perícia/audiência marcada: o gatilho irmão (tg_rascunho_pericia_andamento)
  -- já cria a tarefa de aviso — aqui não duplica.
  if (v_texto ~* 'per[ií]cia' and v_texto ~* '(marcad|agendad|reagendad|remarcad|designad)')
     or (v_texto ~* 'audi[eê]nci' and v_texto ~* '(marcad|agendad|designad|redesignad|pautad)') then
    return NEW;
  end if;

  -- Um gatilho por publicação; o mais específico vence.
  -- Mandar manifestar sobre o laudo vale mais que "sentença" ou "acordo"
  -- citados no resto do texto ("...sobre o laudo. Após, conclusos para sentença").
  v_laudo := NEW.processo_judicial_id is not null
             and private.publicacao_fala_do_laudo(v_texto);

  if v_laudo then
    v_gatilho := 'laudo';
    v_titulo  := 'Analisar laudo pericial';
    v_uteis   := 3;
  elsif v_texto ~* 'proposta de acordo' then
    v_gatilho := 'acordo';
    v_titulo  := 'Manifestar sobre proposta de acordo';
    v_uteis   := 2;
  elsif v_texto ~* 'senten[çc]a' then
    v_gatilho := 'sentenca';
    v_titulo  := 'Analisar sentença - decidir recurso';
    v_uteis   := 2;
  elsif v_texto ~* 'laudo' then
    v_gatilho := 'laudo';
    v_titulo  := 'Analisar laudo pericial';
    v_uteis   := 3;
  elsif v_texto ~* 'rpv|precat[óo]rio|requisi[çc][ãa]o de pequeno valor' then
    v_gatilho := 'rpv';
    v_titulo  := 'Verificar pagamento (RPV/precatório)';
    v_uteis   := 5;
  elsif v_texto ~* 'manifest' then
    v_gatilho := 'manifestacao';
    v_titulo  := 'Manifestar nos autos';
    v_uteis   := 2;
  else
    return NEW;
  end if;

  select cl.nome into v_cliente
    from public.casos c join public.clientes cl on cl.id = c.cliente_id
   where c.id = NEW.caso_id;

  v_due := (public._dia_util_apos((now() at time zone 'America/Sao_Paulo')::date, v_uteis)::timestamp
            + interval '9 hours') at time zone 'America/Sao_Paulo';

  -- >>> laudo da perícia judicial (migration_publicacao_laudo_v2)
  -- Bloco próprio: se falhar, a tarefa da publicação nasce do mesmo jeito.
  -- Cada publicação gera a SUA tarefa de prazo (laudo médico e depois o social
  -- são dois prazos). O que este bloco decide é só o aviso na conferência.
  if v_laudo then
    begin
      select count(*) into v_conf
        from public.tarefas t
       where t.caso_id = NEW.caso_id
         and t.processo_judicial_id = NEW.processo_judicial_id
         and t.status in ('a_fazer', 'fazendo')
         and coalesce(t.metadata->>'acompanhamento_pericia', '') = 'true'
         and private.eh_pericia_judicial(t.metadata, t.processo_judicial_id);

      if v_conf = 1 then
        -- Uma perícia aguardando laudo: avisa a conferência dela e traz o
        -- prazo para hoje. NÃO conclui — favorável ou não é leitura de gente,
        -- e a publicação não diz.
        update public.tarefas t
           set due_at   = least(coalesce(t.due_at, now()), now()),
               metadata = coalesce(t.metadata, '{}'::jsonb) || jsonb_build_object(
                            'laudo_publicado_em', now(),
                            'laudo_publicacao_andamento_id', NEW.id)
         where t.caso_id = NEW.caso_id
           and t.processo_judicial_id = NEW.processo_judicial_id
           and t.status in ('a_fazer', 'fazendo')
           and coalesce(t.metadata->>'acompanhamento_pericia', '') = 'true'
           and private.eh_pericia_judicial(t.metadata, t.processo_judicial_id);
      elsif v_conf > 1 then
        -- Mais de uma perícia aguardando laudo: a publicação não diz de qual
        -- é. Não marca nenhuma; a tarefa pede para alguém olhar (Naira, 30/11).
        v_titulo := 'Analisar publicação do laudo';
        v_extra  := ' Há ' || v_conf || ' perícias aguardando laudo neste processo: '
                    || 'veja de qual é este laudo e registre na conferência certa.';
      end if;
    exception when others then
      raise warning 'aviso do laudo falhou (andamento %): % / %', NEW.id, SQLSTATE, SQLERRM;
    end;
  end if;
  -- <<< laudo da perícia judicial

  insert into public.tarefas
    (caso_id, tipo, status, prioridade, titulo, descricao,
     due_at, origem, origem_ref, processo_admin_id, processo_judicial_id, metadata)
  select
    NEW.caso_id, 'prazo', 'a_fazer', 1,
    v_titulo || ' - ' || coalesce(v_cliente, 'cliente'),
    'Publicação detectada (' || v_gatilho || '): "'
      || left(coalesce(NEW.titulo, ''), 120) || '". Leia a publicação no caso, '
      || 'confira o prazo REAL nela e aja. O prazo desta tarefa ('
      || v_uteis || ' dias úteis) é só o lembrete de segurança.' || v_extra,
    v_due,
    'sync_djen',
    'andamento:' || NEW.id::text || ':acionavel',
    NEW.processo_admin_id,
    NEW.processo_judicial_id,
    jsonb_build_object(
      'publicacao_acionavel', v_gatilho,
      'origem_andamento_id', NEW.id
    ) || case when v_laudo then jsonb_build_object('analise_laudo_pericia', true)
              else '{}'::jsonb end
  where not exists (
    select 1 from public.tarefas t
     where t.origem = 'sync_djen'  -- casa com o índice parcial uq_tarefas_origem_ref
       and t.origem_ref = 'andamento:' || NEW.id::text || ':acionavel'
  );

  return NEW;
exception when others then
  raise warning 'tg_publicacao_acionavel_cria_tarefa falhou (andamento %): % / %',
    NEW.id, SQLSTATE, SQLERRM;
  return NEW;
end;
$function$;

-- As análises que a publicação já abriu e seguem abertas ganham a mesma marca,
-- para o botão do laudo enxergá-las e não abrir outra.
update public.tarefas t
   set metadata = t.metadata || jsonb_build_object('analise_laudo_pericia', true)
  from public.andamentos a
 where a.id::text = t.metadata->>'origem_andamento_id'
   and t.metadata->>'publicacao_acionavel' = 'laudo'
   and t.status in ('a_fazer', 'fazendo')
   and t.processo_judicial_id is not null
   and coalesce(t.metadata->>'analise_laudo_pericia', '') <> 'true'
   and private.publicacao_fala_do_laudo(coalesce(a.titulo, '') || ' ' || coalesce(a.descricao, ''));
