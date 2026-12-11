# CLAUDE.md

Instruções específicas do projeto pro Claude Code.

## Workflow de branches

A partir de 2026-06-18, todo trabalho passa por `staging` antes de ir pra produção real.

```
feature branch  ──merge──▶  staging  ──merge (após validação)──▶  main
                            (pre-prod)                            (prod)
```

- **`main`** = produção. Deploy automático (Workers Builds, worker `mara-sandra-connect`) → marasandraconnect.com.
- **`staging`** = pre-prod. Deploy automático (projeto Workers Builds SEPARADO, worker `mara-sandra-connect-staging`, build com `CLOUDFLARE_ENV=staging`) → **staging.marasandraconnect.com**. É onde a Naira valida antes de ir pra `main`.
- Cada projeto builda SÓ a própria branch ("Builds for non-production branches" desligado nos dois). O de staging ainda tem trava no comando: só builda se `WORKERS_CI_BRANCH=staging` e só deploya se o config gerado tiver o nome `mara-sandra-connect-staging`. Não existe mais preview URL de PR — validar feature = merge na `staging` e conferir em staging.marasandraconnect.com. NUNCA rodar `wrangler deploy` pra staging a partir do projeto de produção (incidente 2026-08-22: sobrescreveu produção com o banco de staging).
- Merge `staging → main` é **merge commit** (botão "Create a merge commit", NÃO squash — desde 2026-08-23). Assim a `main` nunca diverge da `staging`, não há o que realinhar e o PR seguinte lista só o lote novo. Revert de um lote = `git revert -m 1 <sha-do-merge>`. Após o merge, só `git checkout staging && git pull`.
- **Sem comandos destrutivos no git**: nada de `reset --hard`, `push --force` ou `--force-with-lease`, nem em branch própria. Erro já pushado se corrige com commit por cima.
- **Feature branches** (`feat/*`, `fix/*`, `chore/*`) saem de `staging` e voltam pra `staging` via PR.

**Pra abrir PR:** sempre `base: staging ← compare: <minha-branch>`. NÃO abrir PR direto pra `main` — só Naira merge `staging → main` quando tudo estiver pronto pra produção.

**Bancos separados desde 2026-08-03 (ver planning/AMBIENTES.md):**
- Produção: projeto Supabase `llugytkdsfsrciavhrfw`. Staging/dev/E2E: projeto `alhqbpbekmxpoibrrnbi` (espelho anonimizado semanal).
- Migrations: rodar PRIMEIRO `node scripts/msc-sql.mjs --staging --file ...`, validar, depois sem a flag (produção).
- Edge functions: deploy no staging (`--project-ref alhqbpbekmxpoibrrnbi`) antes de produção.
- **Quem pode chamar edge function** (desde 2026-09-20): toda function começa com
  `exigirUsuario` (sessão de pessoa, já conferindo `ativo`) ou `exigirSistema`
  (cron/gatilho, por assinatura HMAC) do `supabase/functions/_shared/auth.ts`. Desde 2026-09-23
  nenhuma rotina do sistema passa pelo n8n (o DJEN roda no pg_cron, `migration_cron_djen`; webhooks
  está "Em breve" na tela e volta por function; a saída do WhatsApp já sai pela function
  `whatsapp-outbox-enviar` no pg_cron, com a chave do escritório da linha — `migration_rbac_14` —, fila
  pausada até retomar). O n8n fica instalado na máquina do Evolution para uso futuro — não criar rotina nova nele.
  `verify_jwt` fica declarado por function no `supabase/config.toml` — nunca na linha
  de comando. Lembrando que `verify_jwt=true` **não** fecha nada sozinho: a chave
  publicável do site é um JWT válido; quem fecha é a checagem dentro da função.
  Chamada de sistema precisa do segredo `msc_system_secret` (Vault) espelhado em
  `MSC_SYSTEM_SECRET` nos segredos das functions do mesmo projeto.
- Build de branch ≠ main no Cloudflare aponta pro banco de staging automaticamente (vite.config.ts).

**Contas de staging (uma por papel, senha = `STAGING_SYNTH_PASSWORD`):**
- `e2e+admin@marasandraconnect.com` (interno + `eh_admin`), `e2e+interno@…` (interno comum), `e2e+parceiro@…` (parceiro, já onboardado). Só existem no staging.
- Criadas/recriadas por `node scripts/seed-staging-contas.mjs` (idempotente; o `espelho-staging.sh` chama no fim, porque o espelho apaga `auth.users`). Se alguma conta não logar, rodar o seed.
- Pessoa valida em staging.marasandraconnect.com com a conta do papel que quer ver — NÃO compartilhar `e2e+interno` com a suíte E2E (duas sessões na mesma conta se derrubam pela rotação de refresh token).
- E2E: `e2e/auth.setup.ts` gera `e2e/.auth/{interno,parceiro,admin}.json`; spec de admin usa `STORAGE_ADMIN`. Parceiro nos testes é o `e2e+parceiro` (senha). Era a Isabella por magic link até 2026-08-23 — o e-mail dela em produção mudou e o espelho passou a mascará-lo.
- Spec que derruba sessão (ex.: `parceiro-desligar`) cria o próprio usuário descartável (`e2e+desligar@…`) e apaga no fim — nunca usa a conta do storageState.
- Se o staging ficar atrás do Cloudflare Access: `CF_ACCESS_CLIENT_ID`/`CF_ACCESS_CLIENT_SECRET` (service token) no `.env.local` — o `playwright.config.ts` manda os headers sozinho.

## Ambiente local isolado (início de TODA implementação ou conserto)

Pedido da Naira (2026-09-15): antes de mexer em código, recriar o banco local
como cópia do staging e trabalhar/testar nele, isolado. Detalhes em
planning/AMBIENTES.md ("Ambiente local isolado").

```bash
bun run local:copiar   # sobe o Supabase no Docker e copia o staging (~2,5 min)
bun run dev:local      # app em :8080 no banco local
bun run e2e:local      # suíte E2E no banco local (vite na :8095)
node scripts/msc-sql.mjs --local --file planning/sql-migrations/migration_x.sql
```

- Rodar `local:copiar` no começo de cada tarefa (e de novo sempre que quiser zerar o local). Precisa do Docker aberto.
- Login local: as contas do staging, senha `STAGING_SYNTH_PASSWORD`.
- O script só LÊ o staging (credencial temporária, sessão read-only). O local nunca chama o staging: edge functions, triggers e e-mail ficam na máquina.
- Edge function local roda sem chave de IA/Resend/WhatsApp. Integração de verdade: testar no staging depois do deploy de staging.

## Rotina deploy

1. Naira diz "implementar X".
2. Crio branch `feat/x` saindo de `staging` e rodo `bun run local:copiar`.
3. Commit, push, abro PR `feat/x → staging` com `Closes #N` (o card) no corpo.
4. Naira valida (em staging.marasandraconnect.com, com a conta do papel certo, ou local) e merge.
   Antes de chamar a Naira, a parte que a máquina responde: `bun run e2e:staging` (suíte contra
   o staging) e `node e2e/demo/roteiros/conferencia-lote-staging.cjs` (um item por card da coluna
   "Validar no staging", com still e veredito; escreve só no Canário e devolve tudo no fim).
   A conferência responde "funciona como está escrito" — se o comportamento é o certo continua
   sendo julgamento dela.
5. Quando um lote estiver validado: Naira merge `staging → main` → deploy prod.
   O PR de release abre **com o label `release`**
   (`gh pr create --base main --head staging --label release`) — assim ele fica fora do board.
   Antes de abrir o release: `node scripts/conferir-deriva-ambientes.mjs` (só lê) compara as
   permissões do staging e da produção. Tudo é testado no staging — o que difere dele em
   produção nenhum teste vê (item f44, 23/10: o registro de uso da IA falhou 5 dias em silêncio).

**Board ([Legal Connect](https://github.com/users/nairaromero/projects/1), desde 2026-09-10):** o trabalho aberto vive lá, não mais no `planning/TODO.md`. Colunas: Backlog · Lote atual · Em revisão · Validar no staging · Produção.
- **O card é a issue.** PR não vira card: o corpo do PR abre com `Closes #N` (**em inglês** — "Fecha #N" não liga) ou a issue é ligada no campo Development. Com essa ligação, o PR move a issue e o card dele (se entrar no board) é arquivado. PR sem issue ligada continua sendo o próprio card.
  - Em PR pra `staging` o GitHub **não** registra o `Closes` do corpo (só faz isso em PR pra `main`; conferido em 2026-09-15). Quem lê o corpo é o `board-sync` (`scripts/board-sync-ligacoes.mjs`, mesmas regras do GitHub), nos dois sentidos. Vale a partir do release que levar isso pra `main`; antes, mover a issue à mão.
  - A issue **fecha sozinha** quando um commit com `Closes #N` **na mensagem** chega na `main` (foi assim que a #299 fechou). O corpo do PR não fecha nada: sem o `Closes` num commit, fechar à mão depois da Produção.
- Automático: issue nova → Backlog (nativo); PR aberto pra staging → issue ligada em Em revisão; PR mergeado na staging → issue ligada em Validar no staging (a que ainda tem outro PR aberto fica em Em revisão); PR fechado sem merge → a issue que estava em Em revisão só por ele volta pra Lote atual (ou vai pra Validar no staging, se outro PR dela já foi mergeado; issue movida à mão para outra coluna fica onde está); release → Produção (`.github/workflows/board.yml` + `scripts/board-sync.mjs`). PR sem issue: nativo "Pull request merged" → Validar no staging. Em vigor desde o release de 2026-09-15 (#324).
- Um card só vai pra Produção quando o commit está na `main` **e** as migrations do PR estão no registro de produção (ver DB). Card segurado anda sozinho na rodada diária depois que a migration é aplicada.
- O `board.yml` roda **inteiro a partir da `main`** — inclusive o gatilho de PR (`pull_request_target` sempre usa a branch padrão). Mudança nele só vale depois do release que a leva pra `main`.
- Workflows nativos ligados: Auto-add (filtro `is:issue is:open -label:release` desde 2026-09-15 — PR não entra sozinho; se algum entrar, o script arquiva o card do PR ligado), Item added → Backlog, Pull request merged → Validar no staging, Auto-add sub-issues. "Item closed" fica **desligado**: fechar a issue no release não pode passar por cima da trava de migration.
- Teste local sem mexer em nada: `node scripts/board-sync.mjs release --dry-run`; `em-revisao <pr> --dry-run` e `fechado <pr> --dry-run` mostram quais issues o PR move (esses dois nem leem o board).

## DB

- Toda alteração via migration em `planning/sql-migrations/migration_*.sql`.
- Apply: `node scripts/msc-sql.mjs --local --file <arq>` (cópia local primeiro), depois `--staging`, depois sem a flag (produção).
- Migrations devem ser idempotentes quando possível.
- **Nome do cliente é sempre CAIXA ALTA** (desde 23/11, `migration_clientes_nome_caixa_alta`): quem grava é o gatilho `trg_clientes_nome_caixa_alta` em `clientes` (vale para todo caminho — tela, parceiro, importação, ZapSign, functions); a tela só mostra o campo com `uppercase`. Spec que cria cliente e depois procura pelo nome compara com o nome em caixa alta. Prova: `e2e/tests/clientes-nome-caixa-alta.spec.ts`.
- **Registro de migrations (desde 2026-09-11):** o `--file` grava toda `migration_*.sql` que roda sem erro em `ops.migrations_aplicadas` do banco-alvo. É esse registro — não inferência pelo `pg_proc` — que responde "já rodou em produção?", e o workflow do board depende dele. O que foi aplicado antes de 2026-09-11 não está lá.
  - Aplicou por outro caminho (SQL editor, antes do registro)? `node scripts/msc-sql.mjs [--staging] --registrar <arq>` — grava sem executar.
  - Saída **3** = a migration rodou mas não registrou; a mensagem traz o comando exato pra consertar.
  - O `ops` fica fora do `public` de propósito: o espelho semanal só toca o `public` (senão sobrescreveria o registro do staging com o da produção) e a API REST não expõe `ops`.

## Papéis (interno / admin / parceiro)

- `usuarios.tipo` = modo de acesso (`interno` x `parceiro`). `usuarios.eh_parceiro` = papel comercial.
- `usuarios.eh_admin` (desde 2026-08-19) = admin do escritório. **Só Naira e Mara.** No front: `const { isAdmin } = useAuth()`. No SQL: `public.is_admin()`.
- Só admin vê: Equipe interna (`/equipe`), Auditoria, e em Configurações as abas **Integrações** (Integração de IA / Conectar Claude / Integração Google) e **Webhooks**. Convidar interno (edge `convidar-usuario`) exige admin. RLS de webhooks usa `is_admin()`; a de **auditoria não** — desde a `migration_rbac_24` as duas leituras da tela (`auditoria_plataforma` e `acessos_senha_inss`) cobram `tem_permissao('auditoria:ler')`, que é do admin por padrão e pode ser concedida a uma pessoa.
- **Senha do Meu INSS / parceiro** (`migration_senha_inss_parceiro_aceite`, 23/11): as três RPCs (`get`/`tem`/`set_senha_meu_inss`) decidem o parceiro por `private.parceiro_pode_senha_meu_inss` — dono de um caso do cliente E `usuarios.ativo` E aceite (onboarded + `termos_versao`). Interno segue por `senha_inss:ler`. Antes era só "dono do caso": parceiro desligado (sessão viva) ou sem aceite lia a credencial do governo; a trava de aceite só valia no e-mail/WhatsApp e num redirect de tela. Limite: o SQL não fixa a VERSÃO exata dos termos (ela só vive na constante TS `_shared/termos.ts`) — parceiro uma versão atrás ainda passa; paridade exata pede uma fonte SQL da versão. Prova: `e2e/tests/senha-meu-inss-aceite.spec.ts` (local).
- Configurações (desde 2026-09-14) segue o layout de `/parceiros`: centralizada, abas com a ativa na URL (`?tab=seguranca|beneficios|integracoes|webhooks`; sem `tab` = Perfil). A aba Integrações é um catálogo (`src/components/integracoes/aba-integracoes.tsx` + `catalogo-integracoes.tsx`): uma linha por integração, em grupos, com o estado do escritório ativo; a configuração abre na linha e fica na URL (`&abrir=zapsign`; `&abrir=todas` abre tudo — é o que as specs e os roteiros usam). Integração nova = uma linha em `GRUPOS`. O estado vem de `useIntegracoesEscritorio` (uma leitura por página, compartilhada). Aba fora do papel da pessoa cai em Perfil sem reescrever a URL. Webhooks saiu da sidebar; `/webhooks` só redireciona pra `?tab=webhooks`.
- **Convite (desde 2026-09-18, #362):** quem é convidado cria senha antes de usar o sistema. Quem decide é `usuarios.senha_definida_em` (nulo = ainda não criou), marcado pelo gatilho `trg_senha_definida` em `auth.users` — nunca pelo front. Não voltar a inferir por `auth.users.encrypted_password`: o Supabase preenche esse campo sozinho quando a pessoa abre o link do convite.
- Gestão da equipe pela UI (`/equipe`, RPCs em migration_equipe_admin_desligar): `definir_admin`, `desligar_interno` (não apaga: `ativo=false` + ban no auth + tarefas abertas/agenda futura migram pra outra pessoa; histórico fica no nome), `reativar_interno`.
- Autoria em tarefas (migration_tarefas_autoria): `created_by`, `status_alterado_por/_em` via trigger; exclusões vão pra `tarefas_excluidas`.

## Portal do cliente (em produção desde 2026-12-11, dormente)

Acesso de leitura do cliente final ao próprio caso, **opcional por escritório**
(módulo `escritorio_integracoes` tipo `portal_cliente`). Desenho em
planning/PORTAL_CLIENTE.md. **Em produção desde o release de 2026-12-11 (#596),
porém DORMENTE: o módulo é opt-in por escritório e nenhum está ligado — nada muda
pro usuário até ligar.** Os **túneis** do portal (fonte única) são:
- **Acesso a um caso nas RPCs de leitura**: `private.caso_acessivel_por_mim(caso)`
  (interno, `caso_do_parceiro` — desligado-safe — ou `caso_do_cliente`). Nunca
  `casos.parceiro_id = auth.uid()` cru num CTE de RPC (ignora o desligamento).
- **Compromissos do caso**: `public.compromissos_do_caso` é a fonte (perícia +
  audiência); `pericias_do_caso` **delega** a ela (não tem corpo próprio).
- **Origem que entra visível ao cliente**: `private.andamento_visivel_ao_cliente(origem)`
  + gatilho `ac_visivel_cliente_por_origem` (migration 11). A lista de origens
  externas mora só aí (régua `e2e/unit/portal-origem-fonte-unica.test.ts`).
- **Acesso do cliente e módulo**: `caso_do_cliente`/`sou_este_cliente`/`is_cliente`
  passam por `portal_cliente_ativo()` — desligar o módulo corta num lugar só.
- **Ciência leve** (o cliente é titular, não assina DPA): `TERMOS_CLIENTE`/
  `TERMOS_CLIENTE_VERSAO`/`clienteSemAceite` em `_shared/termos.ts`; RPC
  `registrar_aceite_cliente`. Gate de aceite é de experiência, não de servidor.
- **Convite**: edge `convidar-cliente` (em `exigencias.ts`, `casos:editar`); no
  "e-mail já existe" NUNCA converte conta de outro papel em cliente.
- `visivel_cliente`/`download_cliente` valem no banco (RLS + policy de storage),
  não só na tela. Glossário: termos `portal-cliente` e `visivel-cliente`.

## RBAC multi-tenant (em produção)

Desenho em planning/MULTI_TENANT_RBAC.md (§0 = estado real), decisões D23–D25, teste em
planning/RBAC_TESTE_LOCAL.md. **Já está em produção** — a branch `feat/rbac-multi-tenant`
não existe mais e `membros`/`papeis`/`escritorio_ativo`/`tem_permissao` estão na `main`.
O sistema abaixo é o vigente:

- **Escritório ativo** = header `x-escritorio-id` que o front manda em toda chamada
  (`src/lib/supabase.ts`), conferido no banco por `private.escritorio_ativo()` contra
  `membros`. Header inválido → NULL (nada visível), nunca fallback. Nada é lido do JWT.
- **Fonte da verdade de papel/status é `membros`** (admin/advogado/assistente/financeiro/
  parceiro × 26 permissões). `usuarios.tipo/eh_admin/ativo` continuam sincronizados por
  gatilho pro código antigo, mas nenhuma decisão de acesso deve ler deles. No front:
  `const { pode, escritorio, vinculos } = useAuth()`; `pode("casos:editar")`. No SQL:
  `tem_permissao('casos:editar')`, `is_admin()`, `is_interno()` (todos sobre o vínculo ativo).
- **Telas** (desde 2026-09-24): ação de escrita passa pelo **gate único**, nunca por uma
  permissão escrita à mão. `src/lib/rbac/exigencias.ts` espelha o que o SERVIDOR exige (tabela
  por operação e escopo, RPC, edge function, bucket); na tela use
  `podeEscrever("tarefas")` para o que cria, `podeEscreverLinha("tarefas", tarefa)` para o que
  age sobre uma linha (escopo `atribuidos` só aceita a linha de quem está logado), `podeChamar`
  para RPC/function, ou `<AcaoProtegida escrever="documentos" operacao="excluir">`.
  `scripts/rbac-conferir-exigencias.mjs` (e a spec `rbac-exigencias`) compara o espelho com o
  banco e acusa sobra ou falta — é a resposta automática para "ainda falta alguma?".
  Contexto: a varredura de 23/09 mexeu só em rotas e nos gates que já existiam, e deixou ~40
  botões oferecendo o que o banco recusa (planning/RBAC_AUDITORIA_TELAS.md). Página de gestão
  (Comercial, Etiquetas, Parceiros, Processos, Novo caso, Publicações) confere a permissão além
  do tipo e devolve para /casos ou mostra "Área restrita a quem gerencia…". Prova:
  `e2e/tests/rbac-telas.spec.ts`.
- **Legalmail e TI por escritório** (RBAC 13): credencial em `escritorio_integracoes` (cifrada), lida só pelas
  functions via `_shared/integracoes.ts` (`integracaoDoEscritorio`); sem ela → 412 `integracao_nao_configurada`.
  Na tela, `useIntegracoesEscritorio().tem("legalmail")` (RPC `minhas_integracoes`) decide se o botão aparece.
  A leitura tem tempo limite de 10 s e duas novas tentativas (2 s, 5 s) antes de dar `erro` (#548); com erro e
  sem lista, a aba Documentos do caso avisa "Não consegui verificar as integrações" com "Tentar de novo" — antes
  os botões do ZapSign sumiam sem aviso. Prova: `e2e/tests/integracoes-consulta-resiliente.spec.ts` (só lê).
  Nunca voltar a ler `LEGALMAIL_TOKEN`/`TI_TOKEN` direto: só o escritório padrão cai nesse legado, via o helper.
- **Caixas de e-mail do INSS** (desde 2026-11-17, `migration_gmail_inss_varias_caixas`): o escritório pode
  conectar VÁRIAS. Em `usuario_gmail_oauth` a linha é a caixa (pk `id`, única por escritório + e-mail;
  `usuario_id` = quem conectou); `gmail_inss_status` lista todas; quem tem `integracoes:gerenciar`
  desconecta qualquer caixa do escritório — SÓ pela RPC `gmail_inss_desconectar` (confere escritório e
  permissão e audita; `migration_gmail_inss_desconectar`). Não voltar ao DELETE direto: a única policy de
  SELECT é "a caixa que eu conectei", e o Postgres apaga zero linhas, sem erro, da caixa de outra pessoa.
  Conectar audita no `gmail-oauth-callback` (`auditarVerificado`: pessoa e escritório vêm do `state` assinado).
  Caixa que a rotina não consegue ler fica com `ultimo_erro`/`ultimo_erro_em` na linha (o card pede a
  reconexão; some quando volta a ler) e sai no log e em `caixas_com_falha`. O `inss-email-processor` lê TODAS (`caixasDoEscritorio`), caixa
  quebrada não derruba as outras, e o mesmo e-mail em duas caixas não dobra andamento nem tarefa: além do
  id do Gmail (que muda por caixa), o dedup olha o `Message-ID` do e-mail (`inss_email_log.rfc_message_id`).
  Prova: `e2e/tests/inss-varias-caixas.spec.ts`.
- **Provedores simulados no local** (`e2e/demo/mocks/provedores.cjs`, porta 8787): Evolution, Comunica/DJEN,
  Google OAuth + Gmail, Legalmail, TI, ZapSign, Resend e "Claude simulado". As functions leem a base por env só quando definida
  (`COMUNICA_BASE_URL`, `GOOGLE_OAUTH_AUTH_URL`, `GOOGLE_TOKEN_URL`, `GMAIL_API_BASE`, `LEGALMAIL_BASE_URL`, `TI_BASE_URL`, `ZAPSIGN_BASE_URL`, `RESEND_BASE_URL`);
  sem a variável, endereço real. Essas variáveis ficam SÓ no `supabase/functions/.env` local — nunca em
  segredo de staging/produção. Filme do lote: `node e2e/demo/roteiros/lote-rbac-local.cjs` (seção R do guia).
- **Tabela nova de domínio** precisa de `escritorio_id not null` + FK + policy restritiva
  `isolamento_escritorio` + gatilho `aa_herdar_escritorio` — a `migration_rbac_02` é o
  molde (`private.tabelas_de_dominio()` lista quem fica de fora e por quê).
  A conta das edge functions (`service_role`) precisa de SELECT/INSERT/UPDATE/DELETE em toda
  tabela do public: o padrão do schema garante isso desde a `migration_service_role_tabelas`, e
  `private.service_role_sem_acesso()` (cobrada pelo `rbac-conferir-exigencias`) acusa a exceção.
  Não revogar da `service_role` para "fechar" tabela: quem fecha é a RLS e o código da function.
  E decidir o ESPELHO (#481): tabela com RLS ou ganha a policy `espelho_leitura_select` em
  produção (é copiada para o staging) ou entra em `EXCLUIR`/`PRESERVAR` do
  `scripts/espelho-staging.sh`. Sem decisão, o espelho semanal aborta (abortou de 28/09 a 27/10
  sem ninguém ver); o `rbac-conferir-exigencias` contra produção acusa, e a falha do espelho
  agora abre card sozinha.
- **RPC `SECURITY DEFINER`** que recebe id de linha começa com
  `private.exigir_no_escritorio('tabela'::regclass, p_id)` — o `postgres` tem BYPASSRLS.
- **Função túnel: uma fonte de verdade, não N pontos** (pedido da Naira,
  2026-09-27). Antes de escrever a segunda cópia de uma lógica, ela vira função
  com um lugar só — e o que não pode variar deixa de ser parâmetro. Os túneis
  que já existem: `private.tem_permissao` → `private.permissoes_efetivas`
  (decisão de permissão), `private.auditar` (trilha no SQL),
  `supabase/functions/_shared/auditoria.ts` (trilha nas edge: escritório, ator e
  `tipo_ator` vêm do `quem`, e `acao` é tipo fechado; function sem sessão que conferiu uma
  assinatura nossa usa `auditarVerificado`), `src/lib/rbac/exigencias.ts`
  + `podeEscrever`/`podeChamar` (o que a tela oferece), `e2e/rbac.ts` (sessão,
  header, conta por papel e leitura da trilha nas specs), `src/lib/fuso.ts` (o
  fuso do escritório — o eslint barra `America/Sao_Paulo` fora dele),
  `src/lib/leitura.ts` (`lerLista`/`lerUm`/`lerContagem`: erro estoura, vazio é
  vazio), `_shared/telefone.ts` (`@shared/telefone`: a ÚNICA leitura de telefone, da
  tela e das functions — `lerTelefone` entende o que existe no banco e o que se cola, `telefoneDe`
  diz o que dá para mandar ao ZapSign, `telefoneGuardado` volta do par país/número do ZapSign para o
  texto guardado; a lista de países mora lá) e `src/lib/telefone.ts`, que só põe a máscara por cima
  (`mascararTelefoneBR` é a única máscara de digitação; `telefoneCompleto` É `telefoneDe`, então a
  tela não aceita o que o servidor recusa; `<TelefoneComPais>` é O campo de telefone do sistema — país
  com o Brasil por padrão, número com DDD; fora do Brasil guarda "+34 613761609"; número colado com o
  código do país troca a caixa do país em vez de virar DDD). Telefone de PARCEIRO usa
  `somenteBrasil`: o WhatsApp do sistema reconhece o parceiro por `whatsapp_canon_br`.
  Link `wa.me` sai de `digitosInternacionais`. A régua `e2e/unit/telefone.test.ts`
  acusa `<Input>` de telefone solto e máscara escrita à mão), `buscarPaginado` e `private.funcoes_fechadas_no_caminho()` (o que
  gatilho INVOKER ou policy chama por dentro e está sem EXECUTE para
  `authenticated` — a tela estoura "permission denied for function" no meio da
  escrita; trava as migrations de EXECUTE e o conferidor acusa).
  O `scripts/rbac-conferir-exigencias.mjs` cobra o túnel da auditoria: insert
  direto na tabela vira divergência.
  Túneis da IA (#451): `carregarIntegracao` em `_shared/ia-integracao.ts` (qual
  chave vale: a do escritório ativo), `integracaoDaLinha` (linha de
  `escritorio_integracoes` → integração), `abrirCredencial` (decifra a chave e
  junta o workspace da Anthropic — ninguém decifra por fora),
  `listarModelos` (os modelos que a chave enxerga), `chatWith` com `registro:
  registroDeUso(...)` (toda chamada vira linha em `ia_uso`), os perfis de modelo
  em `_shared/ia-providers.ts` (teto, raciocínio, lista da tela), o esforço por
  tarefa (`_shared/ia-esforco.ts`: `TAREFAS_IA` com o padrão do sistema; o escritório
  troca pela tela, em `config.esforcos` da integração `ia`, e a escolha chega junto da chave
  por `abrirCredencial`; a tarefa é o `funcao` do `registroDeUso` e o nível usado vai
  para `ia_uso.esforco` — função de IA nova entra em `TAREFAS_IA`) e
  `mensagemDoErro(e, padrão)` (a frase de erro de IA que chega à tela; o texto
  cru do provedor vai só para o log). A régua
  `e2e/unit/ia-registro-de-uso.test.ts` acusa chamada sem registro, chave lida
  ou decifrada fora do túnel e erro cru de IA devolvido à tela.
  Túneis do aceite (#249): `enviarEmail`/`emailConfigurado` em `_shared/email.ts`
  (ninguém mais chama o Resend direto) e `parceiroSemAceite` em `_shared/termos.ts`
  (a versão dos termos e o que é aceite válido — a tela importa por `@shared/termos`).
  Parceiro (tipo `parceiro`) sem aceite vigente não recebe dado de cliente: e-mail
  do caso vira o aviso genérico de `_shared/aviso-sem-aceite.ts` (um por dia,
  `reservar_aviso_aceite`) e a linha dele no WhatsApp vira `cancelado`. Régua:
  `e2e/unit/aceite-antes-do-email.test.ts`.
  Assinatura eletrônica (#517, ZapSign): `supabase/functions/_shared/zapsign.ts` é o
  único lugar que fala com a API do ZapSign (envio, leitura e o "Testar conexão",
  `testarToken`) e o único que decide o status de um envio a partir do que o ZapSign
  diz (`sincronizarAssinatura`); `zapsign-enviar` só abre e fecha o `enviando`. O
  webhook não é assinado pelo ZapSign: o corpo só diz QUAL documento olhar; status e
  PDF vêm de uma leitura nossa na API, e o status `gravando` é a trava contra o aviso
  repetido. A tela só LÊ `assinaturas`; credencial por escritório em
  `escritorio_integracoes` tipo `zapsign` (`config.ambiente` = produção ou sandbox,
  `config.inbound_token` = segredo do webhook, gerado pela function, único no banco e
  trocável pelo botão "Gerar segredo novo"; o ZapSign manda no cabeçalho `x-inbound-token`,
  que é o que o card ensina a cadastrar — `?token=` na URL segue aceito). UMA conta do ZapSign por escritório: o
  mesmo token da API em dois escritórios é recusado (o aviso de lá vale para a conta
  inteira). O que a tela, as functions e o banco dizem igual — status, "em curso",
  signatário, PDF/DOCX — mora no módulo puro `_shared/assinatura.ts` (`@shared/assinatura`).
  O mesmo `zapsign.ts` cria as tarefas do envio (`abrirTarefaAcompanhar` ao enviar; ao
  assinar, conclui essa e abre "Contrato assinado — dar prosseguimento"; origem
  `zapsign_assinatura`, `origem_ref` = `<etapa>:<assinatura>`) e traz para o sistema o
  documento criado DIRETO no ZapSign (`adotarDocumento`, só no aviso `doc_created`):
  cliente pelo CPF do signatário ou de uma variável do modelo que fale em CPF (o já
  cadastrado é reaproveitado, no caso mais recente), caso "a_definir" e a tarefa de
  acompanhar; sem CPF nasce só a tarefa pedindo o cadastro (`sem_cpf:<documento>`).
  Envio cuja resposta se perde NÃO é apagado: o aviso de criação religa a linha; o `enviando` que
  sobra depois de 2 minutos sai pela `haEnvioEmCurso` (`zapsign-enviar`), a mesma pergunta para arquivo e
  para modelo. O que a documentação do ZapSign fixa e o código segue (docs.zapsign.com.br; `.md` no fim
  da URL devolve o texto): excluir é só marca (`deleted: true`), então 404 NÃO é cancelamento — é
  documento de outra conta ou ambiente (`DocumentoForaDaConta`: a linha fica como está; `assinaturas.sandbox`
  é conferido antes de perguntar); os status vêm escritos de dois jeitos ("refused"/"recusado",
  "link-opened"/"abriu-link") e os dois valem; o webhook só para de reenviar com 200; erro do ZapSign
  vira frase em `fraseDoErroZapsign` (401 token, 403 ambiente, 402 plano, 429 limite). O simulador
  local repete as NOSSAS suposições: o que a doc não diz só o sandbox do ZapSign responde.
  Cancelar e excluir envio (#550, `zapsign-enviar`, pede `documentos:excluir` além de `documentos:enviar`):
  "cancelar" só em `enviado`/`aberto` — exclui no ZapSign (`excluirNoZapsign`), o status vem da leitura de
  sempre e a tarefa de acompanhar fecha como `cancelado` (vale também para o aviso `doc_deleted`); "excluir"
  só o encerrado (assinado/recusado/cancelado) e o PDF assinado e as tarefas só saem se pedidos, com a sessão
  de quem clicou (`quem.rls`: `excluir_tarefa_com_motivo` e o DELETE em `documentos` registram a pessoa nas
  trilhas); `auditar` grava `assinatura.cancelada`/`assinatura.excluida` antes de apagar.
  Contrato a partir de MODELO da conta do ZapSign (#522): "Gerar contrato" na aba
  Documentos do caso lista todos os modelos (`listarModelos`, todas as páginas, só DOCX
  ativo), com busca, sugeridos pelo tipo de benefício e pastas (funções puras em
  `src/lib/assinaturas-modelos.ts`); os campos vêm respondidos pelo cadastro
  (`detalharModelo`) e o envio (`enviar_modelo` → `criarDocumentoDeModelo`) segue o
  mesmo caminho do arquivo (`concluirEnvio` em `zapsign-enviar`). A linha guarda
  `modelo_token` (um envio em curso por modelo e caso) e `tipo_documento` (com que tipo
  o PDF assinado entra no caso).
  Campos do modelo e prévia: `_shared/modelo-contrato.ts` (`@shared/modelo-contrato`, puro) é a ÚNICA conta
  do valor de cada campo — a tela mostra e o servidor refaz (`respostasDoModelo`). O padrão e a faixa moram
  no TEXTO DE AJUDA do campo no ZapSign ("Padrão: 35% · Máximo: 50%"; o ZapSign não tem valor padrão);
  `{{X_EXTENSO}}` é escrito pelo sistema a partir de `{{X}}` ("30%" → "trinta por cento") e não é pedido na
  tela. "Conferir o contrato": a function lê o DOCX do modelo UMA vez (`texto_modelo` → `textoDoModelo`,
  de `template_file`) e a tela preenche com `previaDoContrato` e os mesmos valores de `respostasDoModelo` —
  conferir de novo não volta ao ZapSign, e nada é criado lá (documento criado conta no plano e excluir
  não devolve). Modelo novo
  pela API: `POST /templates/create/` + `/templates/update-form/`. Régua: `e2e/unit/modelo-contrato.test.ts`.
  O mesmo módulo decide o que a pessoa NÃO digita (`especie`): a qualificação do contratante (nome, CPF e
  endereço do cadastro; nacionalidade, estado civil e profissão em lista; `qualificacaoDe` escreve a frase),
  o benefício (o do caso, na lista de `tipos_beneficio`; o segundo campo de benefício do modelo é `copiaDe`
  do primeiro e não aparece), o parceiro do caso (ou "não há") e a data de hoje. O reconhecimento é pelo
  COMEÇO do nome do campo, ou por "Sistema: benefício|qualificação|parceiro|nenhum" no texto de ajuda; lista
  própria do modelo vem de `options` do ZapSign. Campo que fala de OUTRA pessoa ("Qualificação do
  representante", "Benefício do cônjuge") NÃO é preenchido com o cliente/caso — `DE_OUTRA_PESSOA` (com o "_"
  do nome virando espaço, senão o `\b` não casa) vale tanto para o cadastro quanto para a `especie`. O
  padrão/máximo saem do texto de ajuda mesmo sem o separador "·" (quebra também antes de "Padrão:"/"Máximo:").
  De onde veio cada valor (`origem`: cadastro, caso, hoje,
  modelo) também sai do módulo — a tela não lê nome de campo para decidir nada (a régua acusa). O servidor
  só busca benefícios e parceiro para ABRIR os campos (`modelo`); o envio usa o que a tela devolveu.
  Quem assina (#540): nome, CPF e endereço do cliente são `dado` do campo (decidido no módulo, nunca
  pelo nome na tela) e moram num bloco só, "Contratante". Nome e CPF são `fixo` quando o cadastro tem:
  travados na tela e o SERVIDOR envia o do cadastro, seja o que for que a tela mande; sem CPF no cadastro,
  só ele abre para digitar. O endereço vem do cadastro separado (`partesDoEndereco`), é corrigível só
  para aquele contrato e volta numa linha por `enderecoDe` (país só quando não é o Brasil). Nome de campo
  sem rótulo ("NOME_ASSINANTE") é lido com o "_" como espaço (`palavrasDe`) — os modelos de produção vêm assim.
  Cache dos modelos na TELA (#542, `src/lib/assinaturas-cache.ts`, instância `cacheModelos`): lista aparece
  na hora e, com mais de 1 min, é conferida com o ZapSign em segundo plano (botão "Atualizar" força); o texto
  de cada modelo vale 30 min, no máximo 10, e sai antes se a lista mostra o modelo alterado lá (`atualizado`
  = `last_update_at`). Ao escolher o modelo o texto já é buscado em segundo plano: "Conferir" não espera.
  Chave = pessoa + escritório; só memória da aba; pedido em andamento é reaproveitado. Os CAMPOS preenchidos
  com o cliente não entram no cache (dependem do caso). Régua: `e2e/unit/assinaturas-cache.test.ts`.
  Quem é da equipe interna de um escritório (ZapSign e e-mails do INSS) é
  `equipeInterna` de `_shared/equipe.ts` — pelo vínculo, nunca por `usuarios.tipo`.
  Provas: `e2e/tests/zapsign-assinatura.spec.ts` e a régua `e2e/unit/zapsign-fonte-unica.test.ts`.
  Resumo periódico para parceiros (23/11, pedido da Naira e da Mara): `/parceiros?tab=resumo`.
  Por ESCRITÓRIO (`resumo_parceiros_config`: ligado, dia, hora de Brasília, blocos, se parceiro
  sem escolha recebe) e por PARCEIRO (`resumo_parceiros_preferencia`: `sempre`/`nunca`; sem linha =
  segue o padrão). Regras e e-mail num módulo puro, `_shared/resumo-parceiros.ts`
  (`@shared/resumo-parceiros`: `SECOES_RESUMO`, `recebeResumo`, `estaNaHora`, `montarEmailResumo`);
  bloco novo = uma entrada lá + a consulta em `CONSULTAS` da function + o check do SQL. A tela e o
  cron (`msc-resumo-parceiros`, de hora em hora; manda só o escritório cujo dia/hora chegou) passam
  pela function `resumo-parceiros` (`parceiros:gerenciar` ou assinatura de sistema). Um envio por
  parceiro e dia (`resumo_parceiros_envios`, unique); parceiro sem aceite ou com vínculo inativo é
  pulado. Régua `e2e/unit/resumo-parceiros.test.ts`; prova `e2e/tests/resumo-parceiros.spec.ts`.
  Etiquetas (#514): a fonte é uma só — `etiquetas` + `clientes_etiquetas`. O JSON
  legado `clientes.tags` não tem escritor (não voltar a gravá-lo: o espelhador que
  o sincronizava apagou etiquetas da tela em 09/11) e rotina de sistema aplica
  etiqueta por `private.garantir_etiqueta_cliente(cliente, nome)` (escritório
  herdado do cliente). A rotina da perícia só troca PERICIA_AGENDADA_* quando a
  ÚLTIMA perícia do cliente já passou. Régua: `e2e/unit/etiquetas-fonte-unica.test.ts`;
  prova: `e2e/tests/etiquetas-fonte-unica.spec.ts`.
  Catálogo do escritório (#486): `private.semear_catalogo(escritório)` copia do
  padrão os tipos de benefício e modelos de tarefa que estiverem vazios — chamado
  pelo `qg_criar_escritorio` e pelo passo 6 do espelho (o Canário perde o catálogo
  no passo 2). O espelho guarda a chave de IA do staging (`ops.espelho_guarda_ia`)
  e a devolve no fim. Régua: `e2e/unit/catalogo-escritorio.test.ts`.
  Listas que a tela e as edge functions dividem (#434): módulo PURO em
  `supabase/functions/_shared/` que a tela importa por `@shared/…` — o que a IA
  lê (`arquivo-ia.ts`), os tipos de documento (`tipos-documento.ts`; o rótulo
  da tela é conferido pelo tsc) e os provedores de pasta por link
  (`provedores-pasta.ts`). O SQL repete só o que o banco precisa
  (`private.ia_le_arquivo`); a régua `e2e/unit/fonte-unica-documentos.test.ts`
  confere SQL × arquivo, a pureza dos módulos e que ninguém refaz a lista.
  "O que a IA ainda precisa ler" é `private.ia_documento_pendente` (fila do cron
  e lista da function). A checagem do link (porta contra SSRF em CADA salto) é
  `_shared/checar-link.ts`. Nas specs, chamada como o SISTEMA (cron/pg_net) é
  `chamarComoSistema` de `e2e/rbac.ts`.
  Perícia do INSS × perícia JUDICIAL (25/11): `ehPericiaJudicial` em `src/lib/tarefas/pericia.ts`
  é a única decisão de "qual das duas é" (o SQL repete em `private.eh_pericia_judicial`): vale o
  PROCESSO a que a tarefa está ligada — em processo judicial é judicial, mesmo com o template do INSS. No INSS o
  resultado é o desfecho (deferido → template Concedido); no judicial sai um LAUDO (favorável,
  parcial, desfavorável), o andamento fala em laudo e a corrente é `laudo_pericia_judicial`
  (analisar e manifestar) — nunca o Concedido, e sem os alertas de ouvidoria/mora dos 30/60/90
  dias. Publicação que manda manifestar sobre o laudo (`private.publicacao_fala_do_laudo`, o único
  lugar que lê esse texto; redação nova entra em `e2e/publicacoes-laudo.ts`): CADA publicação gera a
  sua tarefa de prazo; com UMA conferência aberta no processo ela é avisada (prazo para hoje, sem
  concluir nem classificar); com mais de uma, nenhuma é marcada e nasce "Analisar publicação do
  laudo". O botão do laudo não abre outra análise quando a publicação daquele laudo
  (`laudo_publicacao_andamento_id`) já abriu a dela. Na conferência, a natureza vale pelo processo já
  resolvido: botão do INSS num processo judicial é recusado antes de qualquer escrita.
  Template × processo (27/11): `tarefa_templates.natureza` (`admin`, `judicial` ou nulo = qualquer)
  é a fonte de em qual processo o template cabe; `templateCabeNoProcesso` (`src/lib/tarefas/types.ts`)
  é a única regra, nos formulários de tarefa e de agenda — quem manda é o processo escolhido, e a
  tela não decide pelo nome do template. Template novo: preencher a `natureza` na migration.
  Perícia se conclui pela tarefa dela (#332): responder o comparecimento encerra a perícia A QUE A
  TAREFA ESTÁ LIGADA (`metadata.evento_id`) — nunca "a única aberta" — e ela sai dos Ativos do caso
  (`eventoAtivo`); concluída por engano, reabre-se na agenda. Perícia que ainda não aconteceu só se
  responde com justificativa (`<JustificarDialog>`, `periciaAindaNaoAconteceu`; o banco recusa sem
  ela, `MSC05`), no comparecimento e no resultado/laudo. Confirmar depois de registrar o resultado
  não recria a conferência (`conferenciaJaExiste`).
  Provas: `template-natureza-processo.spec.ts`, `pericia-compareceu-sai-da-agenda.spec.ts`.
  Agendar perícia/audiência num FIM DE SEMANA só AVISA — não move a data (quem marca é o INSS/juízo):
  entra nos guardas do agendamento ("Tem certeza que quer agendar?", junto de data passada/duplicado)
  nos dois sheets (agenda e tarefa). A decisão é `ehFimDeSemanaBR` (`src/lib/fuso.ts`, calendário de
  Brasília). NÃO confundir com o PRAZO, que o banco MOVE do fim de semana (abaixo). Régua:
  `e2e/unit/fim-de-semana-agendamento.test.ts`.
  Prazo não cai em fim de semana (27/11): quem garante é o banco, na gravação —
  `private.prazo_fora_do_fim_de_semana`, pelo gatilho `zz_prazo_fora_do_fds` em `tarefas.due_at` e em
  `solicitacoes_documento.prazo_at` (o `zz_` é de propósito: roda depois dos gatilhos que DEFINEM o
  prazo na criação). Sábado/domingo recuam para a sexta no mesmo horário; se a sexta é hoje ou já
  passou, vai para a segunda (compara o DIA, não o instante); prazo travado só vai para a segunda se
  ela couber no teto. Fora: tarefa `tipo = 'pericia'`, tarefa encerrada e a agenda. A tela NÃO refaz
  essa conta: salva, compara o que voltou e avisa; e ao editar só manda `due_at` se a pessoa mexeu na
  data (senão corrigir o título de tarefa atrasada mudava o prazo dela). Sem calendário de feriados.
  Contagem de prazo (27 e 30/11, regra do escritório para judicial e administrativo): o prazo começa
  a contar no PRÓXIMO DIA ÚTIL (veio na sexta, o dia 1 é a segunda) — para TODO prazo em dias a
  partir de hoje, não só os legais. Prazo LEGAL (exigência do INSS, publicação judicial, recurso): o
  sistema trabalha com o fatal menos 1. Prazo interno de template: o número é o do escritório, não se
  tira nada. A conta mora em `supabase/functions/_shared/prazos.ts` (`@shared/prazos`:
  `baseDaContagem`, `fatalEmDiasCorridos`, `diaDoPrazo`, `prazoLegalNoSistema`, `vesperaDoFatal`,
  `recuaFimDeSemana`); na tela, o único jeito de calcular "daqui a N dias" é
  `src/lib/tarefas/prazo-em-dias.ts` (`prazoEmDias`, `prazoEmDiasNesteHorario`) — nada de
  `Date.now() + n * 86400_000`. O SQL repete em `private.base_da_contagem` (relógio do indeferimento,
  exigência, teto do deferimento, "vence amanhã" das janelas, `aplicar_template`). As specs importam a
  conta do módulo (`e2e/datas.ts`), não a reimplementam. Régua: `e2e/unit/prazos-contagem.test.ts`.
  Tarefa ancorada num compromisso (27 e 30/11): a tarefa criada junto com a perícia guarda o evento
  (`metadata.evento_id`), a data (`pericia_em`) e o offset (`ancora_offset_dias`). Quem cria tarefa a
  partir de evento grava os três. Remarcou o evento pela agenda → `reancorar_tarefas_do_evento`
  (banco): acha as tarefas abertas pelo vínculo e refaz o prazo com `private.prazo_ancorado`, espelho
  de `calcularDueAtRelativo` (que segue calculando na CRIAÇÃO). Excluir perícia ou audiência exige
  motivo (`excluir_evento_com_motivo`; DELETE direto de quem está logado é recusado, `MSC06`): registra
  no caso e leva junto as tarefas ligadas. Provas: `pericia-remarcada-tarefas.spec.ts`,
  `pericia-excluir-com-motivo.spec.ts`.
  Consequência × escopo (27 e 30/11): update direto em linha que pode ser de OUTRA pessoa falha em
  silêncio para quem tem alcance `atribuidos` (zero linhas, sem erro). Consequência automática de uma
  ação permitida vai por função `SECURITY DEFINER` que confere a permissão na linha de ORIGEM e só
  alcança o que está LIGADO a ela: `concluir_pericia_da_tarefa(tarefa, justificativa)`,
  `reancorar_tarefas_do_evento(evento)`, `excluir_evento_com_motivo(evento, motivo)`. A função não
  recebe da tela QUAL linha alterar nem o valor novo — acha pelo vínculo e calcula.
  Prova: `e2e/tests/pericia-consequencias-escopo.spec.ts` (conta de assistente).
  Migration superada não se apaga nem se deixa com a versão velha: vira um arquivo "SUBSTITUÍDA por …"
  (ou recebe a regra vigente), para reexecutá-la não desfazer a correção em silêncio.
  Comprovante de agendamento (30/11): a function devolve a leitura já normalizada
  (`normalizarLeitura`: `eh_agendamento` só é verdadeiro com o booleano `true`; documento que não é
  agendamento sai sem campo nenhum) e quem decide se ela VALE é `avaliarComprovante` — os dois em
  `_shared/comprovante-agendamento.ts` (`@shared/…`). Na dúvida, recusa. A lib da tela lança
  `NaoEAgendamento`; os formulários mostram a mensagem, sem preencher nem anexar; `<CampoComprovante>`
  é o campo, com "Remover". Régua: `e2e/unit/comprovante-agendamento.test.ts`.
  Remover o comprovante LIMPA os campos que ele preencheu (data/local/protocolo/endereço) — fonte única
  `limparCamposComprovante` em `src/lib/agenda/comprovante-campos.ts` (módulo puro), usada pelos dois sheets,
  para o comprovante certo (anexado depois, só dá trocando) preencher do zero (#563, 04/12). Régua:
  `e2e/unit/comprovante-limpar-campos.test.ts`.
  Aviso de perícia só nasce de AGENDAMENTO (30/11): `tg_rascunho_pericia_andamento` lê o TEXTO do
  andamento ("perícia" + "marcad|agendad|remarcad|designad") e abre a tarefa de aviso. Andamento que o
  próprio sistema grava sobre uma perícia já agendada (comparecimento, resultado/laudo, exclusão) leva
  a marca no metadata e o gatilho pula — sem isso, a frase do sistema ou a justificativa digitada
  abriam um aviso a cada clique. Andamento novo desses fluxos: gravar uma das marcas que o gatilho
  conhece. Prova: `e2e/tests/pericia-registro-nao-gera-aviso.spec.ts`.
- **Quem muda ACESSO audita** (desde 2026-09-27, `migration_rbac_25`/`26`; desenho em
  planning/AUDITABILIDADE.md): papel, permissão, status do vínculo, titularidade e staff
  chamam `private.auditar` com o antes e o depois; apagar cliente, documento ou andamento
  deixa rastro (`auditoria`, `documentos_excluidos`, `andamentos_excluidos`); e função que
  LIMPA um rastro da linha — as reativações limpam `desativado_por` — escreve na trilha
  antes. Edge function que muda acesso ou identidade audita ela mesma (`update-parceiro`,
  `excluir-parceiro`, `convidar-usuario`, `integracoes-escritorio`). `tipo_ator = 'membro'`
  mantém a linha dentro do escritório: o `qg_auditoria` só lê `plataforma` e `suporte`.
  Quem confere: `node scripts/rbac-conferir-exigencias.mjs`, que acusa função da lista sem
  `private.auditar` e tabela sem o gatilho da trilha.
- **Edge function**: `exigirUsuario(req, { permissao: "x:y" })` resolve papel e escritório
  via `meu_contexto()`; `exigirRecurso(quem, tabela, id)` antes de tocar em linha; client de
  service role sempre `escopado(sb, escritorioId)`. Integrações de sistema (INSS, DJEN,
  WhatsApp) são do escritório `padrao_sistema` na v1.
- **QG (superadmin)** vive em `qg.<domínio>` (`qg.localhost:8080` local), rotas `/qg/*`,
  staff em `plataforma_staff`, funções `qg_*` — só metadados e contagens. Conteúdo de
  cliente só por `acessos_suporte` aprovado pelo admin do escritório (somente leitura,
  com prazo, auditado). Eliminar dados exige segunda pessoa.
- Setup local: `bun run local:copiar && bun run local:rbac` (seed idempotente com o
  escritório Canário e as contas de teste). Nova edge function local → `supabase stop/start`.
- **Listas**: nunca `.limit(n)` fixo pra "trazer tudo" — o PostgREST corta em 1.000 (`max_rows`)
  **sem erro**. Lista inteira → `buscarPaginado` (`src/lib/supabase-paginado.ts`); lista longa na
  tela → `<Paginador>` (`src/components/paginador.tsx`: "1–25 de N", « ‹ números › », itens por
  página) com `useListaPaginada` (página buscada no banco: `.range()` + `count: "exact"`, ou RPC com
  `p_limite/p_offset` e `total = count(*) over ()`) ou `usePaginaLocal` (fatia de lista já carregada).
  Ordem estável (desempate por `id`); filtro/busca muda → página 1; tamanho lembrado por lista
  (`usePorPagina`). Nada de "mostrar mais" acumulando. `qg_escritorios` e `conversas_threads` são os moldes.
- **MCP (#385)**: `ia-config` emite token para a pessoa escolhida (`ia:mcp_conceder`), grava
  `usuario_id` (dono) e `emitido_por`; `ia-mcp` roda como o dono e exige emissor admin ativo no
  escritório do token; dono e emissor veem/revogam. Nunca voltar a exigir que o dono seja admin.
- **MFA (TOTP)**: `src/lib/mfa.ts` + `<VerificacaoDuasEtapas>`; o login pede o código de quem tem
  fator, o QG exige AAL2 quando `app_config.qg_exigir_aal2='true'` (banco, não só tela). Local:
  `[auth.mfa.totp]` ligado no `supabase/config.toml`; a spec calcula o TOTP (`e2e/totp.ts`, fonte
  única). Cloud: habilitar TOTP em Authentication → Multi-factor.
- **2FA obrigatório para equipe e parceiros (#261)**: atrás da chave `app_config.mfa_obrigatorio`
  (nasce `'false'` em todo ambiente — ligar é passo deliberado, e só depois de o "Redefinir 2FA"
  estar no ar). Obrigação = `private.exige_2fa()` (chave ligada + vínculo ativo interno/parceiro;
  cliente do portal FICA DE FORA) — lê `membros`/`papeis` DIRETO, nunca `meu_vinculo()` (que chama
  `escritorio_ativo()` e recursionaria). A trava mora em dois túneis: no banco,
  `private.escritorio_ativo()` devolve NULL quando obrigado e sem AAL2 (nada de domínio visível,
  para interno e parceiro, numa mudança só; QG segue por `exigir_staff`); nas edge functions,
  `exigirUsuario` (`_shared/auth.ts`) recusa AAL1 chamando a MESMA decisão `public.meu_2fa`. Na
  tela, `useAuth().precisa2fa` (de `meu_2fa`) rende o `<Portao2fa>` em `_authenticated.tsx` —
  cadastro guiado (`VerificacaoDuasEtapas guia`, apps/passos/vídeo em `src/lib/mfa/ajuda.ts`) sem
  fator, ou o código com fator. Recuperação é o admin: edge `redefinir-2fa` (admin, auditada
  `membro.2fa_redefinido`) + status/botão em `/equipe` e `/parceiros` via `src/lib/mfa/admin.ts`
  (`status_2fa_do_escritorio`, só admin). Nunca ligar a chave em produção sem o `redefinir-2fa`
  publicado. Prova: `e2e/tests/2fa-obrigatorio.spec.ts` (local).
- **Marca**: a do PRODUTO (Legal Connect, `<MarcaLegalConnect>`) fica onde não há escritório
  (login, favicon, QG, rodapé); a do ESCRITÓRIO ativo (`escritorio_config.marca`, `<MarcaEscritorio>`,
  `useAuth().escritorio.marca`) no topo, nos e-mails (`_shared/marca.ts`) e nas mensagens. Nunca
  escrever "Mara Sandra Vian"/`/logo.png` fixo em tela ou function.
- **Glossário** (`/glossario`, `/qg/glossario`): termos em `src/lib/glossario/termos.ts`
  (id estável, categoria, `publico` todos/interno/qg). Permissões dos papéis vêm do banco em
  tempo real — não escrever matriz de permissão em texto. Papel, permissão ou conceito novo →
  termo novo lá (e `veja` dos vizinhos).

## IA (importante)

- IA é de quem tem **`ia:usar`** (admin, advogado, assistente) e é interno. Parceiro não usa IA.
- Onde vale: no front, `usuario?.tipo === "interno" && pode("ia:usar")` (`_authenticated.tsx`);
  no SERVIDOR, desde 24/09, as functions de IA exigem a permissão — `ia-assistant`,
  `ia-triagem-andamentos`, `sugerir-proxima-tarefa`, `mensagem-parceiro-exigencia`,
  `extrair-agendamento-pericia` e `ia-analise`. Antes a tela era o único freio e a API respondia
  a qualquer pessoa autenticada (planning/RBAC_CLASSE_INVERSA.md).
- `ia-config` confere **por ação**: o cofre de chaves (status/testar/salvar/ativar/compartilhar)
  pede `ia:usar`; as ações de token do MCP são da DONA do token, que pode ser parceira (#385) —
  não feche essa porta de novo.

## Checagem de regressão (após TODA modificação)

Pedido da Naira (2026-08-25), depois do code review que achou 10 bugs latentes
no lote de agosto: **sempre olhar se nada quebrou no meio do caminho.**

1. `bunx tsc --noEmit` + eslint nos arquivos tocados. Desde 2026-09-14 o `tsc`
   barra import, variável e parâmetro sem uso (`noUnusedLocals`/`noUnusedParameters`).
   Parâmetro que a assinatura exige e o código não usa leva prefixo `_`
   (`(_, i) => …`); o resto sem uso se apaga, não se silencia.
2. Suíte E2E **completa** antes do push — não só a spec da feature. Padrão: `bun run e2e:local`
   (banco local, isolado). Contra o staging (`bunx playwright test`) quando a mudança depende do
   que só existe lá (edge function com segredo, IA de verdade) — depois do deploy de staging.
3. Reler o próprio diff com lente de revisor, caçando os padrões que já morderam:
   - função de banco reescrita a partir de migration velha — partir SEMPRE do
     `pg_get_functiondef` da produção e comparar hash staging×prod antes/depois;
   - falha de query engolida virando "não existe" (error ignorado ≠ resultado
     vazio) — use `lerLista`/`lerUm`/`lerContagem` de `src/lib/leitura.ts`;
     `bun test e2e/unit/leituras-checadas.test.ts` lista quem ainda ignora e por quê;
   - data fora do calendário de Brasília (usar `src/lib/fuso.ts`, nunca `new Date()` cru);
   - guard de contexto ainda carregando (comparar contra null passa calada);
   - dedup/anti-spam largo demais engolindo o 2º evento legítimo;
   - migration re-rodável desfazendo estado intencional (ex.: `oculto_na_ui`);
   - matching amplo demais (`like '%_aviso'` concluiu tarefa errada);
   - chamada externa (IA/HTTP) sem timeout;
   - limpeza de spec só-local escrevendo no banco errado: `test.skip(!ENV.local)` pula
     os testes, o `afterAll` roda mesmo assim, e a suíte aponta para o STAGING em
     `e2e:staging` — use `limpezaLocal` (`e2e/rbac.ts`); `bun test
     e2e/unit/limpeza-por-ambiente.test.ts` é a régua.
   As réguas unitárias (`bun test e2e/unit`) também rodam no GitHub em todo PR para
   `staging`/`main` (`.github/workflows/reguas.yml`, desde 22/10): régua vermelha = check
   falhando no PR. Régua nova precisa rodar sem banco, rede ou `.env`.
4. Depois de subir, conferir o que roda **de verdade**: logs da edge function,
   `cron.job_run_details`, respostas do pg_net, dado esperado no banco.
   Deploy verde ≠ funcionando. **Tabela vazia depois do release não prova "ninguém usou"**: confira
   no log se a function foi chamada (em 18/10 `ia_uso` vazia foi lida como "sem uso" e era
   `permission denied` em toda gravação). Gravação que "não derruba a chamada" (registro, trilha)
   falha em silêncio — o log é o único lugar onde ela aparece.

## Comandos úteis

```bash
# SQL em prod
node scripts/msc-sql.mjs --file <arquivo>
node scripts/msc-sql.mjs "SELECT ..."

# Debug RLS de storage
node scripts/debug-storage-rls.mjs

# Deploy edge function (NUNCA com --no-verify-jwt: a flag sobrepoe o
# verify_jwt declarado em supabase/config.toml)
bunx supabase functions deploy <nome> --project-ref llugytkdsfsrciavhrfw

# Dev local
bun run local:copiar   # início de toda tarefa: banco local = cópia do staging
bun run dev:local      # vite em :8080 no banco local
bun dev                # vite em :8080 no banco de STAGING (.env.local)
```
