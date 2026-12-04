-- O aviso de perícia só nasce de AGENDAMENTO — não do que o sistema escreve
-- sobre uma perícia que já está na agenda.
--
-- Achado da Naira validando o PR #566 no staging (30/11/2026): depois de
-- confirmar o comparecimento e de registrar o laudo com justificativa, nasceu
-- uma tarefa "Avisar o cliente da perícia" a cada clique.
--
-- Causa: `tg_rascunho_pericia_andamento` trata como perícia marcada todo
-- andamento cujo texto tenha "perícia" e "marcad|agendad|remarcad|designad".
-- O #566 passou a escrever, no andamento do comparecimento e do laudo,
-- "Registrado antes da data marcada para a perícia. Justificativa: …" — e a
-- própria justificativa digitada pode dizer "perícia remarcada". O andamento
-- de exclusão ("Perícia excluída da agenda … Estava marcada para …") caía no
-- mesmo lugar.
--
-- Trocar a frase não bastaria: o texto livre da pessoa continuaria casando. O
-- gatilho passa a pular os andamentos que o próprio sistema grava nesses
-- fluxos, pela marca que eles já levam no metadata — o mesmo que ele já fazia
-- com `tipo_aviso`.
--
-- Partiu do pg_get_functiondef da PRODUÇÃO em 30/11/2026 (md5 igual em
-- produção, staging e local); a única diferença é o bloco novo. Idempotente.

CREATE OR REPLACE FUNCTION public.tg_rascunho_pericia_andamento()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_texto_busca text;
  v_parceiro    uuid;
  v_cliente     text;
  v_servico     text;
  v_natureza    text;
  v_processo    text;
  v_texto       text;
  v_rotulo      text;
  v_aviso       text;
begin
  if new.caso_id is null then return new; end if;
  if new.metadata->>'etapa' = 'pericia_agendada' then return new; end if;
  -- Andamento nascido do próprio fluxo de aviso: não morder o rabo.
  if new.metadata ? 'tipo_aviso' then return new; end if;
  -- Idem para os andamentos que o próprio sistema escreve SOBRE uma perícia que
  -- já está na agenda: comparecimento, resultado/laudo, exclusão. O texto deles
  -- fala em "perícia" e pode trazer "marcada"/"agendada" (a data que estava
  -- marcada, a justificativa digitada) — e isso não é um agendamento novo.
  if new.metadata ?| array['comparecimento_pericia', 'acompanhamento_pericia',
                           'motivo_exclusao_evento', 'motivo_exclusao_tarefa'] then
    return new;
  end if;
  if new.data_evento is not null and new.data_evento < (now() - interval '30 days') then
    return new;
  end if;

  v_texto_busca := coalesce(new.titulo, '') || ' ' || coalesce(new.descricao, '');

  if v_texto_busca ~* 'per[ií]cia'
     and v_texto_busca ~* '(marcad|agendad|reagendad|remarcad|designad)' then
    v_rotulo := 'perícia';
    v_aviso  := 'pericia_aviso';
  elsif v_texto_busca ~* 'audi[eê]nci'
     and v_texto_busca ~* '(marcad|agendad|designad|redesignad|pautad)' then
    v_rotulo := 'audiência';
    v_aviso  := 'audiencia_aviso';
  else
    return new;
  end if;

  select c.parceiro_id, cl.nome, c.tipo_beneficio
    into v_parceiro, v_cliente, v_servico
    from public.casos c
    join public.clientes cl on cl.id = c.cliente_id
   where c.id = new.caso_id;

  -- Dedup APENAS por andamento (origem_ref, no insert abaixo). O anti-spam
  -- por caso inteiro engolia uma SEGUNDA perícia publicada com a primeira
  -- tarefa ainda aberta (review #6) — tarefa a mais é chateação; perícia
  -- engolida é prejuízo.

  if new.processo_judicial_id is not null then
    select numero_processo into v_processo
      from public.processos_judiciais where id = new.processo_judicial_id;
  end if;

  if v_aviso = 'pericia_aviso' then
    v_natureza := case
      when new.processo_judicial_id is not null then 'judicial'
      when new.processo_admin_id is not null then 'admin'
      when v_texto_busca ~* 'judicial' then 'judicial'
      else 'admin' end;
    -- Publicação não traz data/local estruturados: o texto sai com lacunas
    -- (_____) e quem envia completa lendo a publicação.
    v_texto := public.pericia_draft_texto(
      v_natureza, v_cliente, v_servico, v_processo, null, null, null);
  else
    v_texto := public.audiencia_draft_texto(v_cliente, null, null);
  end if;

  -- Sem parceiro: avisa o cliente direto (antes não nascia tarefa nenhuma).
  if v_parceiro is null then
    insert into public.tarefas
      (caso_id, responsavel_id, tipo, status, prioridade, titulo, descricao,
       due_at, origem, origem_ref, processo_admin_id, processo_judicial_id, metadata)
    select
      new.caso_id,
      public.responsavel_tarefa_caso(new.caso_id),
      'contato_cliente', 'a_fazer', 1,
      'Avisar o cliente da ' || v_rotulo || ' - ' || coalesce(v_cliente, 'cliente'),
      'Detectado no andamento: "' || left(coalesce(new.titulo, ''), 120) || '". ' ||
      'Caso sem parceiro indicador (cliente interno do escritório): confirme a ' ||
      'data/local na publicação e fale com o cliente. Texto de referência:' ||
      E'\n\n' || regexp_replace(v_texto, E'\n*✅[^\n]*', '', 'g'),
      now(),
      'manual',
      'andamento:' || new.id::text,
      new.processo_admin_id,
      new.processo_judicial_id,
      jsonb_build_object(
        'avisar_cliente', jsonb_build_object(
          'tipo_aviso', v_aviso,
          'origem_andamento_id', new.id
        )
      )
    where not exists (
      select 1 from public.tarefas t
       where t.origem_ref = 'andamento:' || new.id::text
    );
    return new;
  end if;

  insert into public.tarefas
    (caso_id, responsavel_id, tipo, status, prioridade, titulo, descricao,
     due_at, origem, origem_ref, processo_admin_id, processo_judicial_id, metadata)
  select
    new.caso_id,
    public.responsavel_tarefa_caso(new.caso_id),
    'contato_cliente', 'a_fazer', 1,
    'Enviar aviso da ' || v_rotulo || ' ao parceiro - ' || coalesce(v_cliente, 'cliente'),
    'Detectado no andamento: "' || left(coalesce(new.titulo, ''), 120) || '". ' ||
    'Complete as lacunas do texto com a data/local da publicação e envie pelo botão aqui na tarefa.',
    now(),
    'enviar_aviso',
    'andamento:' || new.id::text,
    new.processo_admin_id,
    new.processo_judicial_id,
    jsonb_build_object(
      'enviar_aviso', jsonb_build_object(
        'tipo_aviso', v_aviso,
        'evento_id', null,
        'texto', v_texto,
        'origem_andamento_id', new.id
      )
    )
  where not exists (
    select 1 from public.tarefas t
     where t.origem = 'enviar_aviso' and t.origem_ref = 'andamento:' || new.id::text
  );

  return new;
exception when others then
  raise warning 'tg_rascunho_pericia_andamento falhou (andamento %): % / %',
    new.id, SQLSTATE, SQLERRM;
  return new;
end;
$function$;
