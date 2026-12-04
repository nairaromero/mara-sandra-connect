-- Contagem de prazo: vale para TODO prazo "tantos dias a partir de hoje".
--
-- Depois da revisão do lote (30/11/2026), com a Naira:
--  - a contagem começa no próximo dia útil para QUALQUER prazo que o sistema
--    calcula em dias a partir de hoje, não só para os três prazos legais da
--    migration_prazo_conta_do_dia_util. Publicação/andamento na sexta com prazo
--    de 1 dia = segunda; de 2 dias = terça;
--  - por isso a tarefa de janela ("vence amanhã") criada na sexta vence na
--    segunda;
--  - a regra do fim de semana passa a comparar o DIA, não o instante: a sexta
--    só vale se for depois de hoje. Comparando o instante, um prazo de "agora +
--    1 dia" criado na sexta recuava para "sexta, agora" e nascia vencendo no
--    momento da criação — e pela tela o resultado dependia de milissegundos
--    entre o relógio do navegador e o do banco.
--
-- As três funções partiram do pg_get_functiondef do STAGING em 30/11/2026
-- (md5 iguais em staging e local; `aplicar_template` igual também em produção).
-- Idempotente.

create or replace function private.prazo_fora_do_fim_de_semana(
  p_prazo timestamptz,
  p_agora timestamptz,
  p_nunca_adia boolean
) returns timestamptz
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  v_local timestamp;
  v_dia   date;
  v_sexta date;
begin
  if p_prazo is null then return null; end if;
  v_local := p_prazo at time zone 'America/Sao_Paulo';
  v_dia   := v_local::date;
  v_sexta := private.recua_fim_de_semana(v_dia);
  if v_sexta = v_dia then return p_prazo; end if;

  -- A sexta só vale se ainda for um dia DEPOIS de hoje. Sexta que é hoje, ou
  -- que já passou, é prazo nascido no fim de semana: vai para a segunda.
  if coalesce(p_nunca_adia, false)
     or v_sexta > (p_agora at time zone 'America/Sao_Paulo')::date then
    return (v_sexta + v_local::time) at time zone 'America/Sao_Paulo';
  end if;
  return ((v_sexta + 3) + v_local::time) at time zone 'America/Sao_Paulo';
end;
$$;

CREATE OR REPLACE FUNCTION private.tg_tarefa_relogio_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_meta   jsonb := coalesce(new.metadata, '{}'::jsonb);
  v_etapa  text;
  v_rel    public.relogios_prazo%rowtype;
  v_origem date;
  v_est    boolean := false;
  v_hoje   date := private.dia_brt(now());
  v_teto   date;
begin
  if new.caso_id is null then
    return new;
  end if;

  -- Janelas: vence amanhã, pode ir até o teto.
  if v_meta->>'aguardando_exigencia' = 'true' or v_meta->>'analise_deferimento' = 'true' then
    if v_meta->>'analise_deferimento' = 'true' then
      v_teto := private.recua_fim_de_semana(private.base_da_contagem(v_hoje) + 10);
      new.metadata := v_meta || jsonb_build_object('teto_em', v_teto);
    else
      -- O fatal fica gravado: é dele que a decisão da dilação tira a data.
      v_origem := coalesce(nullif(v_meta->>'prazo_fatal_em', '')::date, private.base_da_contagem(v_hoje) + 30);
      v_teto := private.recua_fim_de_semana(v_origem - 3);
      new.metadata := v_meta || jsonb_build_object('teto_em', v_teto, 'prazo_fatal_em', v_origem);
    end if;
    -- "Vence amanhã" = o primeiro dia da contagem, que é o próximo dia útil.
    new.due_at := private.fim_do_dia_brt(least(private.base_da_contagem(v_hoje) + 1, v_teto));
    return new;
  end if;

  v_etapa := case
    when v_meta->>'analise_indeferimento' = 'true' then 'analise'
    when v_meta->>'recurso_administrativo' = 'true' then 'recurso'
    when v_meta->>'montagem_inicial' = 'true'
         and coalesce(v_meta->>'montagem_requerimento', 'false') <> 'true'
         and coalesce(v_meta->>'etapa', 'montagem') in ('montagem', 'revisao', 'protocolo')
      then coalesce(v_meta->>'etapa', 'montagem')
  end;
  if v_etapa is null then
    return new;
  end if;

  -- O relógio da corrente: o que veio no metadata (a etapa anterior e os
  -- botões da análise passam o dela adiante); senão o aberto do MESMO
  -- processo (administrativo/judicial, ou nenhum = relógio do caso).
  if v_meta ? 'relogio_id' then
    select * into v_rel from public.relogios_prazo
     where id = (v_meta->>'relogio_id')::uuid and caso_id = new.caso_id and status = 'aberto';
  end if;
  if v_rel.id is null then
    select * into v_rel from public.relogios_prazo r
     where r.caso_id = new.caso_id and r.status = 'aberto'
       and r.processo_admin_id is not distinct from new.processo_admin_id
       and r.processo_judicial_id is not distinct from new.processo_judicial_id;
  end if;
  -- Etapa seguinte criada à mão sem processo (montagem aplicada pelo template):
  -- vale o relógio do caso só quando não há dúvida — um único aberto.
  if v_rel.id is null and v_etapa <> 'analise'
     and new.processo_admin_id is null and new.processo_judicial_id is null
     and (select count(*) from public.relogios_prazo r
           where r.caso_id = new.caso_id and r.status = 'aberto') = 1 then
    select * into v_rel from public.relogios_prazo r
     where r.caso_id = new.caso_id and r.status = 'aberto';
  end if;

  if v_etapa = 'analise' then
    v_origem := nullif(v_meta->>'data_indeferimento', '')::date;
    if v_origem is null and new.processo_admin_id is not null then
      select pa.data_decisao into v_origem from public.processos_admin pa
       where pa.id = new.processo_admin_id;
    end if;
    if v_origem is null then
      v_origem := private.dia_brt(now());
      v_est := true;
    end if;
    -- Relógio aberto de OUTRO indeferimento (corrente abandonada, protocolo
    -- nunca marcado) não pode capturar a análise nova com datas vencidas:
    -- encerra o antigo e abre um novo. Mesmo indeferimento (template
    -- reaplicado, e-mail repetido) continua no mesmo relógio. Sem data
    -- informada, só reaproveita se o antigo ainda tiver tarefa aberta.
    if v_rel.id is not null
       and ((not v_est and v_rel.origem_em <> v_origem)
            or (v_est and not exists (
                  select 1 from public.tarefas t
                   where t.status = 'a_fazer' and t.metadata->>'relogio_id' = v_rel.id::text))) then
      update public.relogios_prazo
         set status = 'encerrado', concluido_em = now(), updated_at = now()
       where id = v_rel.id;
      v_rel := null;
    end if;
  end if;

  if v_rel.id is null then
    -- Só a análise do indeferimento abre relógio. Montagem aplicada à mão sem
    -- análise (ou recurso sem relógio) segue a regra antiga.
    if v_etapa <> 'analise' then
      return new;
    end if;
    insert into public.relogios_prazo
      (caso_id, processo_admin_id, processo_judicial_id, tipo, origem_em, origem_estimada, etapas, planejado_em, limite_em, created_by)
    values
      (new.caso_id, new.processo_admin_id, new.processo_judicial_id, 'judicial', v_origem, v_est,
       public.relogio_etapas('judicial', v_origem),
       private.relogio_planejado('judicial', v_origem),
       private.relogio_limite('judicial', v_origem),
       auth.uid())
    returning * into v_rel;

    -- A data vira dado do processo (painel do caso), sem sobrescrever o que
    -- alguém já digitou lá.
    if not v_est and new.processo_admin_id is not null then
      update public.processos_admin
         set data_decisao = coalesce(data_decisao, v_origem),
             decisao      = coalesce(nullif(btrim(decisao), ''), 'Indeferido')
       where id = new.processo_admin_id;
    end if;
  elsif v_etapa = 'recurso' and v_rel.tipo <> 'recurso' then
    -- A análise decidiu recurso ordinário: o relógio passa a contar o fatal da lei.
    update public.relogios_prazo
       set tipo = 'recurso',
           etapas = public.relogio_etapas('recurso', origem_em),
           planejado_em = private.relogio_planejado('recurso', origem_em),
           limite_em = private.relogio_limite('recurso', origem_em),
           updated_at = now()
     where id = v_rel.id
    returning * into v_rel;
  end if;

  if not (v_rel.etapas ? v_etapa) then
    -- Etapa que não existe neste tipo de relógio (ex.: montagem judicial num
    -- caso que foi para recurso): não trava.
    return new;
  end if;

  new.due_at := private.fim_do_dia_brt((v_rel.etapas->>v_etapa)::date);
  new.metadata := v_meta || jsonb_build_object(
    'relogio_id', v_rel.id,
    'relogio_etapa', v_etapa,
    'prazo_fatal', true);
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.aplicar_template(p_caso_id uuid, p_template text, p_origem text DEFAULT 'template'::text, p_origem_ref text DEFAULT NULL::text, p_responsavel uuid DEFAULT NULL::uuid)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tpl    public.tarefa_templates%rowtype;
  v_item   jsonb;
  v_id     uuid;
begin
  perform private.exigir_no_escritorio('public.casos', p_caso_id);
  if auth.uid() is not null and not ((public.is_interno() and private.tem_permissao('tarefas:gerenciar')) or public.caso_do_parceiro(p_caso_id)) then
    raise exception 'Sem permissão para aplicar template neste caso' using errcode = '42501';
  end if;
  select * into v_tpl from public.tarefa_templates where nome = p_template and ativo = true
     and escritorio_id = (select c.escritorio_id from public.casos c where c.id = p_caso_id);
  if not found then
    raise exception 'Template % não encontrado ou inativo', p_template;
  end if;

  for v_item in select * from jsonb_array_elements(v_tpl.itens) loop
    -- Itens com destino próprio (andamento, agenda, solicitação de documento)
    -- são tratados pela edge function do INSS, que tem o contexto do e-mail.
    -- Aqui eles são pulados em vez de virar tarefa.
    continue when coalesce(v_item->>'destino', 'tarefa') <> 'tarefa';

    insert into public.tarefas (
      caso_id, responsavel_id, tipo, prioridade, titulo, descricao,
      due_at, origem, origem_ref, created_by, metadata
    ) values (
      p_caso_id,
      coalesce(p_responsavel, (v_item->>'responsavel_id')::uuid),
      coalesce(v_item->>'tipo', 'interna'),
      coalesce((v_item->>'prioridade')::smallint, 2),
      v_item->>'titulo',
      v_item->>'descricao',
      case
        -- Offset 0 é "hoje"; de 1 em diante é prazo, e prazo conta do próximo
        -- dia útil (private.base_da_contagem). Mantém o horário.
        when v_item ? 'offset_dias' then
          now() + make_interval(days =>
            (v_item->>'offset_dias')::int
            + case when (v_item->>'offset_dias')::int >= 1
                   then private.base_da_contagem(private.dia_brt(now())) - private.dia_brt(now())
                   else 0 end)
        else null
      end,
      p_origem,
      p_origem_ref,
      auth.uid(),
      coalesce(v_item->'meta', '{}'::jsonb)
    )
    returning id into v_id;
    return next v_id;
  end loop;
end;
$function$;
