-- Portal do cliente (fase 1) — o gatilho reverso usuarios→membros conhece 'cliente'.
--
-- tg_usuarios_para_membros mapeia usuarios.tipo → papel para o código legado que
-- ainda escreve em usuarios. O case só conhecia parceiro/admin/advogado; tipo
-- 'cliente' caía no else 'advogado' e criava um membro INTERNO — o cliente via
-- tudo. Adiciona o ramo 'cliente'. (Reproduz o corpo vivo; muda só o case do papel.)
create or replace function private.tg_usuarios_para_membros()
 returns trigger
 language plpgsql security definer set search_path to ''
as $function$
declare
  v_esc   uuid;
  v_papel uuid;
  v_status text;
begin
  if current_setting('msc.sincronizando', true) = '1' then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and new.tipo is not distinct from old.tipo
     and coalesce(new.eh_admin, false) is not distinct from coalesce(old.eh_admin, false)
     and coalesce(new.ativo, true) is not distinct from coalesce(old.ativo, true)
     and new.desligado_em is not distinct from old.desligado_em
     and coalesce(new.eh_parceiro, false) is not distinct from coalesce(old.eh_parceiro, false)
     and new.percentual_parceiro is not distinct from old.percentual_parceiro
     and new.termos_versao is not distinct from old.termos_versao then
    return new;
  end if;

  perform set_config('msc.sincronizando', '1', true);

  v_esc := coalesce(
    private.escritorio_ativo(),
    new.escritorio_origem_id,
    (select case when count(*) = 1 then (array_agg(m.escritorio_id))[1] end
       from public.membros m where m.usuario_id = new.id),
    private.escritorio_padrao());

  v_status := case when coalesce(new.ativo, true) and new.desligado_em is null then 'ativo' else 'desativado' end;

  select p.id into v_papel
    from public.papeis p
   where p.escritorio_id is null
     and p.chave = case when new.tipo = 'parceiro' then 'parceiro'
                        when new.tipo = 'cliente' then 'cliente'
                        when coalesce(new.eh_admin, false) then 'admin'
                        else 'advogado' end;

  insert into public.membros as m
    (escritorio_id, usuario_id, papel_id, status, recebe_repasse, percentual_parceiro,
     termos_versao, desativado_em, desativado_por)
  values
    (v_esc, new.id, v_papel, v_status, coalesce(new.eh_parceiro, false), new.percentual_parceiro,
     new.termos_versao,
     case when v_status = 'desativado' then coalesce(new.desligado_em, now()) end,
     case when v_status = 'desativado' then new.desligado_por end)
  on conflict (escritorio_id, usuario_id) do update
     set papel_id = case
           when tg_op = 'UPDATE'
                and new.tipo is not distinct from old.tipo
                and coalesce(new.eh_admin, false) is not distinct from coalesce(old.eh_admin, false)
           then m.papel_id else excluded.papel_id end,
         status = case when m.status = 'convidado' and excluded.status = 'ativo' then m.status
                       else excluded.status end,
         recebe_repasse = excluded.recebe_repasse,
         percentual_parceiro = excluded.percentual_parceiro,
         termos_versao = excluded.termos_versao,
         desativado_em = excluded.desativado_em,
         desativado_por = excluded.desativado_por,
         updated_at = now();

  perform set_config('msc.sincronizando', '', true);
  return new;
end;
$function$;
