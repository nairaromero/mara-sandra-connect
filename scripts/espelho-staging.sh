#!/usr/bin/env bash
# Espelha PRODUÇÃO -> STAGING com anonimização (ver planning/AMBIENTES.md).
#
# Uso:  bash scripts/espelho-staging.sh
# Credenciais lidas do .env.local (ou do ambiente, em CI):
#   ESPELHO_LEITURA_PASSWORD senha do role espelho_leitura em PRODUÇÃO — só
#                            SELECT (migration_espelho_role_leitura). A senha
#                            do Postgres de produção NÃO é usada aqui.
#   STAGING_DB_PASSWORD      senha do Postgres de STAGING
#   STAGING_SYNTH_PASSWORD   senha única dos usuários sintéticos do staging
#
# Travas: aborta se a conexão de produção não for espelho_leitura, se alguma
# tabela com RLS em produção cujos dados SAEM de lá estiver sem a policy do
# espelho, se o banco de destino não tiver o marcador
# `comment on schema public is 'ambiente=staging'`, ou se o dump trouxer dado
# de tabela PRESERVAR (checado ANTES de limpar o staging).
#
# Passos: dump (produção, só dados, JÁ excluindo EXCLUIR e PRESERVAR) ->
# truncate staging (menos PRESERVAR) -> restore -> anonimizar-staging.sql.
#
# Duas listas de tabelas cujos dados NÃO saem de produção:
#   EXCLUIR    sensíveis (minimização): no staging ficam VAZIAS.
#   PRESERVAR  configuração DO AMBIENTE: no staging ficam INTACTAS, com os
#              valores do próprio staging. Ex.: app_config.edge_base_url é o
#              endereço que os triggers usam pra chamar edge functions — o da
#              produção no staging faria o staging chamar PRODUÇÃO.
# Documentos do Storage NÃO são copiados (linhas de `documentos` ficam, o
# download falha graciosamente no staging).
set -euo pipefail
export PATH="/opt/homebrew/opt/libpq/bin:$PATH"

PROD_REF="llugytkdsfsrciavhrfw"
STG_REF="alhqbpbekmxpoibrrnbi"
POOLER_PROD="aws-1-sa-east-1.pooler.supabase.com"
POOLER_STG="aws-0-sa-east-1.pooler.supabase.com"

env_local() { grep "^$1=" .env.local 2>/dev/null | head -1 | cut -d= -f2-; }
# Produção: role SÓ DE LEITURA (migration_espelho_role_leitura). Não é a senha
# do Postgres de produção — esta credencial não consegue escrever nada lá.
PROD_PW="${ESPELHO_LEITURA_PASSWORD:-$(env_local ESPELHO_LEITURA_PASSWORD)}"
STG_PW="${STAGING_DB_PASSWORD:-$(env_local STAGING_DB_PASSWORD)}"
SYNTH_PW="${STAGING_SYNTH_PASSWORD:-$(env_local STAGING_SYNTH_PASSWORD)}"
[ -n "$PROD_PW" ] || { echo "ESPELHO_LEITURA_PASSWORD ausente"; exit 1; }
[ -n "$STG_PW" ] || { echo "STAGING_DB_PASSWORD ausente"; exit 1; }
[ -n "$SYNTH_PW" ] || { echo "STAGING_SYNTH_PASSWORD ausente"; exit 1; }

enc() { python3 -c "import urllib.parse,sys; print(urllib.parse.quote(sys.argv[1], safe=''))" "$1"; }
PROD_URL="postgresql://espelho_leitura.${PROD_REF}:$(enc "$PROD_PW")@${POOLER_PROD}:5432/postgres"
STG_URL="postgresql://postgres.${STG_REF}:$(enc "$STG_PW")@${POOLER_STG}:5432/postgres"

# ---- Tabelas cujos dados NÃO saem de produção ------------------------------
# Sensíveis (minimização na origem): no staging ficam VAZIAS — o passo 2 limpa
# e o restore não traz nada.
EXCLUIR=(escritorio_integracoes acessos_suporte ia_integracoes ia_tokens ia_acoes usuario_gmail_oauth aceites_termos
  acessos_documento acessos_senha_inss alertas_duplicidade mensagens
  webhook_eventos whatsapp_mensagens whatsapp_outbox whatsapp_sessoes
  whatsapp_lid_map whatsapp_ativacao_codigos
  # portal do cliente (migration_portal_cliente_15): log de envio e preferência
  # do cliente — dado pessoal, o espelho é anonimizado, então ficam VAZIAS.
  cliente_lembrete_preferencia cliente_lembrete_envios
  # #481 (27/10) — tabelas que nasceram depois de setembro sem decisão, e por
  # isso o espelho abortava desde 28/09:
  #   auditoria             trilha com dado pessoal (minimização);
  #   caso_pastas_externas  o link aponta para a pasta REAL do cliente;
  #   membros, plataforma_staff, membro_permissoes  do modelo de acesso: o
  #     truncate de usuarios as leva junto (não dá para PRESERVAR) e o passo
  #     6/6 as reconstrói (backfill das migrations do RBAC + seed do
  #     Canário/QG). Os ajustes de permissão por pessoa de produção não vêm.
  auditoria caso_pastas_externas membros plataforma_staff membro_permissoes
  # #249 — controle do "um aviso por dia" ao parceiro sem aceite: estado de
  # envio de produção não vale no staging (vazio = o staging avisa do zero).
  avisos_aceite_pendente
  # #517 — envios ao ZapSign: a linha guarda o link de assinatura REAL do
  # cliente; não sai de produção.
  assinaturas
  # resumo para parceiros: a escolha por parceiro e os envios apontam para
  # usuários (o truncate de usuarios as levaria); no staging começam vazias.
  resumo_parceiros_preferencia resumo_parceiros_envios)
# Tabela NOVA com RLS precisa de uma decisão aqui (EXCLUIR/PRESERVAR) ou da
# policy espelho_leitura_select em produção (aí ela é copiada). Sem isso o
# espelho aborta — e o `rbac-conferir-exigencias` (produção) acusa antes.
# Configuração DO AMBIENTE: não sai de produção E não é limpa no staging, que
# mantém os próprios valores. O app_config guarda o edge_base_url, endereço que
# os triggers usam pra chamar edge functions — o da produção no staging faria o
# staging chamar edge functions de PRODUÇÃO com dado de staging. O app_config
# NÃO pode sair desta lista (a trava (e) no fim confere). Tabela daqui não pode
# ter FK pra outra, senão o `truncate ... cascade` do passo 2 a levaria junto
# (app_config não tem, nos dois bancos — conferido em 2026-09-11).
# RBAC: o catálogo do modelo de acesso é configuração do ambiente (o staging
# tem o Canário e os papéis de teste). Preservar aqui evita o staging acordar
# sem escritórios/papéis na segunda. `membros` e `plataforma_staff` NÃO dá para
# preservar (o truncate de usuarios cascateia neles): ficam em EXCLUIR e o
# passo 6/6 reaplica as migrations (backfill de membros do escritório padrão)
# e o seed do Canário/QG.
# resumo_parceiros_config: ligar/desligar o resumo é do ambiente (o staging
# testa sem herdar a escolha de produção). Só tem FK para escritorios (PRESERVAR).
PRESERVAR=(app_config escritorios papeis permissoes papel_permissoes escritorio_config resumo_parceiros_config)

# Array SQL a partir dos nomes acima (fixos neste script, sem entrada externa).
sql_array() { local s="" t; for t in "$@"; do s+="${s:+, }'$t'"; done; echo "array[$s]::text[]"; }
SEM_DADOS_DE_PROD="$(sql_array "${EXCLUIR[@]}" "${PRESERVAR[@]}")"
NAO_LIMPAR_NO_STG="$(sql_array "${PRESERVAR[@]}")"

# ---- Travas antes de qualquer coisa ---------------------------------------
# (a) Em produção só entramos como espelho_leitura (SELECT, nada mais).
quem_prod="$(psql "$PROD_URL" -tAXc "select current_user")"
[ "$quem_prod" = "espelho_leitura" ] || { echo "ABORTANDO: conexão de produção não é espelho_leitura (é '$quem_prod')"; exit 1; }
# (b) Toda tabela com RLS em produção cujos dados SAEM de lá precisa da policy
#     do espelho; sem ela o pg_dump --enable-row-security traria a tabela VAZIA
#     em silêncio. Tabela de EXCLUIR/PRESERVAR não entra no dump, então não tem
#     o que sair vazio — e o espelho não precisa ganhar leitura sobre ela.
sem_policy="$(psql "$PROD_URL" -tAXc "
  select string_agg(c.relname, ', ')
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r','p') and c.relrowsecurity
     and c.relname::text <> all($SEM_DADOS_DE_PROD)
     and not exists (select 1 from pg_policies p where p.schemaname = 'public'
                       and p.tablename = c.relname and p.policyname = 'espelho_leitura_select')")"
[ -z "$sem_policy" ] || { echo "ABORTANDO: tabela(s) com RLS sem policy espelho_leitura_select em produção: $sem_policy — rode migration_espelho_role_leitura.sql de novo (ou, se for config do ambiente, ponha em PRESERVAR)"; exit 1; }
# (c) O alvo DESTRUTIVO (truncate/restore) tem que se declarar staging. O
#     marcador é o comentário do schema public, que nem dump --data-only nem
#     truncate tocam: `comment on schema public is 'ambiente=staging'`.
marcador_stg="$(psql "$STG_URL" -tAXc "select coalesce(obj_description('public'::regnamespace, 'pg_namespace'), '')")"
[ "$marcador_stg" = "ambiente=staging" ] || { echo "ABORTANDO: o banco de destino não está marcado como staging (marcador='$marcador_stg')"; exit 1; }
echo "==> travas ok: produção como '$quem_prod' (só leitura), destino marcado '$marcador_stg'"

DUMP="$(mktemp -d)/espelho.dump"
trap 'rm -rf "$(dirname "$DUMP")"' EXIT

EXCL_ARGS=()
for t in "${EXCLUIR[@]}" "${PRESERVAR[@]}"; do EXCL_ARGS+=(--exclude-table-data "public.$t"); done

echo "==> 1/4 dump de produção (só dados, public, sem EXCLUIR nem PRESERVAR)…"
# --enable-row-security: o role não tem BYPASSRLS (Supabase não deixa); ele
# enxerga tudo pelas policies espelho_leitura_select (conferidas acima).
pg_dump "$PROD_URL" -n public --data-only --enable-row-security "${EXCL_ARGS[@]}" -f "$DUMP"
echo "    $(du -h "$DUMP" | cut -f1)"

# (d) Nenhuma tabela PRESERVAR pode vir no dump. Conferido AQUI, antes de o
#     passo 2 tocar no staging: se a exclusão falhar por qualquer motivo, o
#     espelho para sem estrago. (Com RLS e sem policy, o pg_dump escreve o COPY
#     mesmo com 0 linhas — então a linha do COPY basta como sinal.)
for t in "${PRESERVAR[@]}"; do
  if grep -q "^COPY public\.$t " "$DUMP"; then
    echo "ABORTANDO: o dump trouxe public.$t — o staging passaria a usar a configuração da produção. Nada foi alterado no staging."
    exit 1
  fi
done

# (g) A chave de IA do STAGING sobrevive ao espelho (#486, decisão da Naira em
#     27/10). escritorio_integracoes está em EXCLUIR — a chave de produção
#     nunca vem — e não dá para PRESERVAR (FK para usuarios, que o passo 2
#     limpa em cascade). Então: guardar as linhas tipo 'ia' do staging em
#     ops.espelho_guarda_ia (o espelho não toca no schema ops) e o passo 6 as
#     devolve. A guarda só é trocada quando o staging TEM chave: um espelho que
#     abortou no meio (staging sem chave) não apaga o que estava guardado.
echo "==> 1b/4 guardando a chave de IA do staging…"
psql "$STG_URL" -q -v ON_ERROR_STOP=1 -c "
create table if not exists ops.espelho_guarda_ia (linha jsonb not null, guardado_em timestamptz not null default now());
do \$\$ begin
  if exists (select 1 from public.escritorio_integracoes where tipo = 'ia') then
    delete from ops.espelho_guarda_ia;
    insert into ops.espelho_guarda_ia (linha)
    select to_jsonb(i) from public.escritorio_integracoes i where i.tipo = 'ia';
  end if;
end \$\$;"
echo "    guardadas: $(psql "$STG_URL" -tAXc "select count(*) from ops.espelho_guarda_ia")"

echo "==> 2/4 limpando staging (menos PRESERVAR: ${PRESERVAR[*]})…"
# Ordem importa: public primeiro (esvazia as referências), depois auth —
# o delete de auth.users cascateia em public.usuarios já vazio.
psql "$STG_URL" -q -v ON_ERROR_STOP=1 -c "
do \$\$ declare r record; begin
  for r in select tablename from pg_tables
            where schemaname='public' and tablename::text <> all($NAO_LIMPAR_NO_STG) loop
    execute format('truncate table public.%I cascade', r.tablename);
  end loop;
  delete from auth.identities;
  delete from auth.users;
end \$\$;"

echo "==> 3/4 restore no staging…"
# session_replication_role=replica desliga triggers (inclusive FK) na sessão —
# postgres gerenciado não permite DISABLE TRIGGER ALL de pg_restore.
{ echo "set session_replication_role = replica;"; cat "$DUMP"; } |
  psql "$STG_URL" -q -v ON_ERROR_STOP=1 -o /dev/null

# (h) Pós-restore: toda tabela de EXCLUIR tem de estar VAZIA no staging (#546).
#     É a asserção POSITIVA que fecha o buraco do opt-out. A trava (b) só cobre
#     tabela COM RLS (exige a policy do espelho ou classificação); uma tabela
#     sensível NOVA que nasça SEM RLS, ou que ganhe a policy espelho_leitura_select,
#     e que ninguém lembre de pôr em EXCLUIR, entraria no dump e seria restaurada
#     aqui — vazamento silencioso. A checagem é guiada pelo PRÓPRIO array EXCLUIR:
#     tirar uma tabela da checagem é tirá-la de EXCLUIR (logo, da exclusão do
#     dump — mudança barulhenta). A régua e2e/unit/espelho-excluir-vazias.test.ts
#     prova isso lendo este script como texto.
#     Roda AGORA, logo após o restore e ANTES de qualquer repopulação legítima:
#     a chave de IA só volta para escritorio_integracoes no passo 6
#     (espelho-reconstruir-acesso.sql) e os seeds reescrevem usuarios/membros/
#     aceites_termos nos passos 5 e 6 — conferir depois deles daria falso-ok.
#     Abortar faz o run falhar e o passo "Avisa que o espelho falhou" do workflow
#     abre o card (a mesma rotina das outras abortagens, sem reinventar nada).
echo "==> 3c/6 conferindo que as tabelas de EXCLUIR ficaram VAZIAS no staging…"
# A contagem roda TODA dentro de UM bloco DO e aborta por `raise exception` — o
# bash decide pelo CÓDIGO DE SAÍDA do psql, não por texto capturado. O jeito
# antigo criava uma temp table `on commit drop` DENTRO do DO e a lia num SELECT
# SEGUINTE: a temp table era descartada no commit do DO (antes do SELECT) e o
# que sobrava no stdout era o tag "DO" do psql — a variável virava "DO"
# (não-vazia) e o espelho abortava SEMPRE (#516: quebrou de 30/11 a 03/12,
# apagou o auth e deixou PII de produção crua no staging).
if ! psql "$STG_URL" -q -v ON_ERROR_STOP=1 -c "
  do \$\$
  declare tbl text; cnt bigint; bad text := '';
  begin
    foreach tbl in array $(sql_array "${EXCLUIR[@]}") loop
      if to_regclass('public.' || tbl) is null then continue; end if;
      execute format('select count(*) from public.%I', tbl) into cnt;
      if cnt > 0 then
        bad := bad || case when bad = '' then '' else ', ' end || tbl || ' (' || cnt || ' linha(s))';
      end if;
    end loop;
    if bad <> '' then
      raise exception 'tabela(s) de EXCLUIR com dados no staging após o restore: %', bad;
    end if;
  end \$\$;"; then
  # O restore (3/4) trouxe os dados CRUS de produção e a anonimização (4/4) ainda
  # NÃO rodou — abortar SEM limpar deixaria PII de produção sem máscara no staging
  # (foi o incidente do #516). Limpa igual ao caminho de abort do 3b.
  echo "ABORTANDO: tabela(s) de EXCLUIR com dados no staging após o restore (ver o erro acima). É dado sensível de produção vazando para o staging — alguém deu a policy espelho_leitura_select (ou tirou a RLS) de uma tabela sensível sem pô-la em EXCLUIR, ou uma repopulação entrou antes desta checagem. Limpando o staging para não deixar dado de produção SEM máscara."
  psql "$STG_URL" -q -c "do \$\$ declare r record; begin
    for r in select tablename from pg_tables where schemaname='public' and tablename::text <> all($NAO_LIMPAR_NO_STG) loop
      execute format('truncate table public.%I cascade', r.tablename);
    end loop; end \$\$;"
  exit 1
fi

# (f) Escritório: os dados de produção apontam para o id do escritório de
#     PRODUÇÃO; o staging preserva os seus. Sem a troca, a anonimização falha
#     e desfaz tudo (27/10, #481). A regra está em scripts/espelho-escritorios.sql.
echo "==> 3b/4 apontando os dados para os escritórios do staging…"
if ! psql "$STG_URL" -q -v ON_ERROR_STOP=1 -v nao_limpar="$(IFS=,; echo "${PRESERVAR[*]}")" \
     -f "$(dirname "$0")/espelho-escritorios.sql"; then
  echo "ABORTANDO: não consegui apontar os dados para os escritórios do staging. Limpando o staging para não deixar dado de produção SEM máscara."
  psql "$STG_URL" -q -c "do \$\$ declare r record; begin
    for r in select tablename from pg_tables where schemaname='public' and tablename::text <> all($NAO_LIMPAR_NO_STG) loop
      execute format('truncate table public.%I cascade', r.tablename);
    end loop; end \$\$;"
  exit 1
fi

echo "==> 4/4 anonimizando…"
psql "$STG_URL" -q -v ON_ERROR_STOP=1 -v senha_sintetica="$SYNTH_PW" \
  -f "$(dirname "$0")/anonimizar-staging.sql"

# O passo 2 apagou auth.users e o 4 recriou só quem existe em produção. As
# contas sintéticas de papel (e2e+admin/interno/parceiro) não existem lá —
# recria aqui. Precisa de STAGING_SERVICE_ROLE_KEY e STAGING_PUBLISHABLE_KEY
# (no .env.local ou como secret do workflow); sem elas, avisa e segue.
echo "==> 5/6 contas sintéticas de papel…"
# Falha de seed não aborta (os dados já estão no staging), mas o run termina
# com erro no fim: sem isso o Actions ficava verde, o card de falha não abria e
# o staging passou de 02/11 a 05/11 sem as contas do Canário.
AVISOS=()
avisar() { echo "AVISO: $1"; AVISOS+=("$1"); }
if command -v node >/dev/null 2>&1; then
  node "$(dirname "$0")/seed-staging-contas.mjs" || avisar "seed de contas falhou — rode \`node scripts/seed-staging-contas.mjs\` à mão."
else
  avisar "node ausente — rode \`node scripts/seed-staging-contas.mjs\` à mão."
fi

# RBAC: os usuários restaurados de produção precisam voltar a ser membros do
# escritório padrão, e o Canário/QG de teste precisam existir de novo. As
# migrations são idempotentes (backfill com on conflict); só rodam se a
# branch tiver os arquivos (antes do lote, este passo não faz nada).
echo "==> 6/6 RBAC: vínculos de quem veio de produção e seed do Canário/QG…"
# Era "reaplicar as migrations do RBAC" pelo msc-sql — que no Actions não tem a
# credencial e, de qualquer forma, já não reaplica a rbac_01 (#481). Agora é
# um SQL próprio pelo psql (tem a senha do staging aqui) + o seed.
psql "$STG_URL" -q -v ON_ERROR_STOP=1 -f "$(dirname "$0")/espelho-reconstruir-acesso.sql" ||
  avisar "vínculos não reconstruídos — rode: psql \"\$STG_URL\" -f scripts/espelho-reconstruir-acesso.sql"
node "$(dirname "$0")/seed-local-rbac.mjs" --staging || avisar "seed do RBAC no staging falhou — rode \`node scripts/seed-local-rbac.mjs --staging\` à mão."

# (e) Pós-condição: o staging continua chamando as PRÓPRIAS edge functions.
#     A trava (d) cobre a exclusão; esta cobre o resto — alguém tirar o
#     app_config de PRESERVAR, uma FK nova levando-o no cascade, a anonimização
#     passando a mexer nele. Não imprime o valor (log público): só o veredito.
edge_stg="$(psql "$STG_URL" -tAXc "select coalesce((select valor from public.app_config where chave = 'edge_base_url'), '')")"
case "$edge_stg" in
  *"$STG_REF"*) echo "==> app_config do staging preservado: edge_base_url aponta pro staging" ;;
  *"$PROD_REF"*)
    echo "ABORTANDO: o edge_base_url do STAGING aponta pra PRODUÇÃO — os triggers do staging estão chamando edge functions de produção. Corrigir já:"
    echo "  node scripts/msc-sql.mjs --staging \"update app_config set valor = 'https://${STG_REF}.supabase.co/functions/v1' where chave = 'edge_base_url'\""
    exit 1 ;;
  *) echo "ABORTANDO: o edge_base_url do staging sumiu ou é inesperado — os triggers do staging não vão alcançar as edge functions."; exit 1 ;;
esac

if [ "${#AVISOS[@]}" -gt 0 ]; then
  echo "==> Espelho concluído COM ${#AVISOS[@]} aviso(s) — os dados estão no staging, mas falta:"
  printf '  - %s\n' "${AVISOS[@]}"
  exit 1
fi
echo "==> Espelho concluído: $(date '+%Y-%m-%d %H:%M')"
