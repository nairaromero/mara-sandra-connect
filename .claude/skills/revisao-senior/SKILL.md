---
name: revisao-senior
description: Revisão sênior de um lote de PRs com olhos de revisor independente — duplicação, código morto, qualidade/correctness, performance, memory leaks e a regra-mestra de fonte única (função túnel), SEMPRE com checagem de permissões (RBAC) e de atualização do glossário. Use sempre que a Naira pedir "revisa esse lote", "revisão sênior", "revisão de código", "o que pode ter quebrado", "antes do release", ou quando um conjunto de PRs for validado no staging e estiver pra ir pra `main` — mesmo que ela não diga a palavra "revisão".
---

# Revisão sênior de lote

**Quando usar:** antes de um release `staging → main`, ou quando a Naira pede pra
revisar um lote de PRs com olhar de sênior. É a contraparte da checagem de
regressão do CLAUDE.md, feita por quem NÃO escreveu o código: em vez de "será que
quebrou?" durante a implementação, é "o que um revisor independente acha disto?"
depois de pronto. O lote de agosto só não foi pra produção com 10 bugs latentes
porque uma revisão assim os pegou (pedido da Naira, 2026-08-25).

A saída é **um relatório único, ordenado por severidade**, com arquivo:linha,
confiança e cenário de falha por achado — nunca um "está tudo ótimo" genérico.

## O método

1. **Delimite o lote pelo diff CUMULATIVO, não PR a PR.** Lotes aqui são
   encadeados: o PR seguinte conserta o anterior (o #560 consertou o #558, o #566
   consertou os #555–#563). Revisar o diff de um PR isolado faz você apontar bug
   que outro PR do mesmo lote já corrigiu. Reveja o **estado final acumulado**:
   ache o commit logo antes do primeiro PR do lote e compare com o topo da branch.

   ```bash
   git fetch origin staging --quiet
   # veja a sequência de merges e ache o merge ANTES do primeiro PR do lote:
   git log origin/staging --merges --oneline -30
   # base = primeiro pai desse merge anterior; topo = origin/staging
   git diff --stat <base>..origin/staging
   ```

   O helper `scripts/escopo-lote.sh` faz isso a partir dos números dos PRs (acha
   os merges, confere que são contíguos, imprime a base e o `git diff` pronto).
   Confirme que os PRs formam um bloco contíguo — se houver um PR de fora no meio,
   restrinja o diff aos arquivos do lote (`-- <arquivos>`) e diga isso no relatório.

2. **Abra um revisor independente por dimensão, cego aos outros e ao autor.**
   Se tiver subagentes, dispare todos em paralelo (um por dimensão da lista
   abaixo) sobre o MESMO diff cumulativo. Dê a cada um o diff e a dimensão —
   **nunca as suas conclusões** (revisor ancorado na sua hipótese devolve ela
   confirmada). Cada revisor é **read-only**: `git diff`, `git show origin/<branch>:<arquivo>`,
   grep, Read — nada de editar, trocar de branch ou commitar (há trabalho não
   relacionado aberto noutra branch que não pode ser tocado). Cada um devolve,
   por achado: **arquivo:linha · severidade (crítico/importante/nit) · confiança
   0–100 · evidência (trecho de código) · cenário de falha concreto**, e diz
   quando um problema suspeito já foi corrigido adiante no range (não é achado vivo).

3. **Consolide e confira você mesmo os achados graves.** Junte, tire duplicatas,
   resolva conflito entre revisores (um disse "arquivo novo", outro "pré-existente"
   — confirme com `git show <base>:<arquivo>`). Para TODO achado importante/crítico,
   reproduza a evidência no código antes de reportar (a RPC é mesmo `SECURITY
   INVOKER`? a função "única" sobrevive mesmo em 2 pontos? a régua existe mesmo?).
   Baixe a confiança do que não conseguir confirmar; não reporte palpite como fato.

4. **Entregue o relatório** (seção "Como entregar"). Ofereça corrigir os
   importantes numa branch a partir da `staging` — refactor vai em worktree pra
   não encostar no que está aberto.

## As dimensões

Cada uma é um revisor. As seis primeiras são a revisão de código; **Permissões e
Glossário são obrigatórias em todo lote** — são o que mais quebra calado aqui e o
que o `tsc` nunca pega.

### 1. Fonte única / função túnel (a regra-mestra)
Antes da 2ª cópia de uma lógica, ela vira UMA função num lugar só. Confira:
- Módulo/função túnel NOVO tem TODAS as cópias antigas migradas **no mesmo lote**?
  Afirmação de PR ("substitui os N pontos", "é o único jeito") se confirma? Prove
  com grep — conte os sobreviventes de verdade.
- A **régua** que protege o túnel existe e **pega reintrodução por mutação**
  (varredura grep/AST), não só testa o valor calculado? Régua que só compara
  números não impede a cópia nº 2.
- Lógica repetida em TS-tela × edge × SQL concorda? (três lugares = três chances
  de divergir). Os túneis vivos estão listados no CLAUDE.md (§"Função túnel").
- Fuso: `America/Sao_Paulo` só em `src/lib/fuso.ts`; proibido `new Date()` cru
  decidindo dia/prazo. Leitura: erro estoura, vazio é vazio (`src/lib/leitura.ts`
  — `lerLista`/`lerUm`/`lerContagem`). Telefone: só por `_shared/telefone.ts`.

### 2. Duplicação
Blocos copiados entre componentes grandes e entre tela/edge/SQL. O risco não é
estética — é **deriva**: o conserto feito num lugar e esquecido no outro (comentário
ou guarda que só existe numa cópia é o primeiro sintoma). Candidato a hook/função
única, com a diferença virando callback/parâmetro.

O diff sozinho ESCONDE a cópia mais traiçoeira: quando um bloco já existia num
componente e o lote o repetiu noutro, só o lado novo aparece como adição — o irmão
antigo não está no diff. Por isso não revise só os hunks; **pareie os irmãos**:

- Liste os arquivos grandes que o lote tocou ou criou
  (`git diff --stat <base>..<topo> -- 'src/**' | sort -t'|' -k2 -n`) e, para cada
  um, ache o irmão do mesmo domínio: pasta vizinha, mesmo sufixo (`*-sheet.tsx`,
  `*-card.tsx`, `*-dialog.tsx`), ou que chame o MESMO helper (grep do nome da
  função — ex.: um mesmo `subirComprovanteDocumento` ou guarda de agendamento em
  dois lugares). Dois que fazem a mesma coisa são o par a comparar.
- **Leia os dois corpos inteiros** (`git show <topo>:A` e `git show <topo>:B`), não
  o diff, e veja se a orquestração é a mesma a menos de um setter ou um aviso. ~75%
  igual, só o setter de data mudando, É duplicação — mesmo que um dos lados seja
  anterior ao lote (aí é pré-existente que o lote agravou, não deixe de apontar).

Rodando como revisor único (sem subagentes), este pareamento é obrigatório: foi
assim que o fluxo comprovante/agendamento passou batido num eval de 1 revisor.

### 3. Código morto
O `tsc` já roda com `noUnusedLocals`/`noUnusedParameters` — **não gaste tempo com
import/variável/parâmetro sem uso** (quebraria o build). Foque no que ele não pega:
export usado só dentro do próprio módulo, ramo inalcançável, estado setado e nunca
lido, caminho antigo que um PR superou e ninguém apagou, migration recriada por
outra do mesmo lote, código comentado deixado pra trás.

### 4. Qualidade / correctness
Rode a checklist oficial dos "padrões que já morderam" (seção abaixo) e julgue o
estado-máquina/os cálculos com olhos de sênior: casos de borda, idempotência das
migrations (`CREATE OR REPLACE`, `if not exists`, trigger recriado não desfaz
estado intencional), ordem de operações (insert antes do throw = estado parcial).

### 5. Performance
- Nunca `.limit(n)` fixo pra "trazer tudo": o PostgREST corta em 1.000 (`max_rows`)
  **sem erro**. Lista inteira → `buscarPaginado`; lista na tela → `<Paginador>`/
  `useListaPaginada`. Procure `.select(` novo em lista que cresce sem paginação.
- N+1 (query dentro de `.map`/`for`); trabalho pesado por linha em trigger; coluna
  nova muito filtrada sem índice; chamada externa (IA/HTTP) sem timeout/`AbortSignal`.

### 6. Memory leaks (React)
`setInterval`/`setTimeout`/`addEventListener`/subscription em `useEffect` sem
cleanup; `URL.createObjectURL` sem `revokeObjectURL`; `setState` depois do unmount
(promise sem guarda `let cancelado`); dependência de effect errada recriando recurso.

### 7. Permissões (RBAC) — OBRIGATÓRIA
A classe de bug mais perigosa daqui: a tela esconde o botão mas o servidor responde
a qualquer um, ou o contrário (503 porque a RLS fechou demais). Confira:
- **Espelho × banco:** rode `node scripts/rbac-conferir-exigencias.mjs` (e a spec
  `rbac-exigencias`). `src/lib/rbac/exigencias.ts` tem que espelhar o que o SERVIDOR
  exige; sobra/falta é divergência. Ação de escrita na tela passa pelo gate único
  (`podeEscrever`/`podeEscreverLinha`/`podeChamar`/`<AcaoProtegida>`), nunca por
  permissão escrita à mão; página de gestão confere permissão além do `tipo`.
- **A consequência roda server-side?** Se uma ação tem efeito numa linha que pode
  ser de outra pessoa (escopo `atribuidos`), ela tem que ir por RPC `SECURITY
  DEFINER` que **checa o recurso** — não por `delete`/`update` do cliente numa RPC
  `SECURITY INVOKER` (a RLS barra e dá erro no meio). RPC DEFINER que recebe id de
  linha começa com `private.exigir_no_escritorio(...)`.
- **Edge function:** `exigirUsuario(req,{permissao})` / `exigirSistema`,
  `exigirRecurso` antes de tocar na linha, client `escopado(sb, escritorioId)`.
- **Tabela de domínio nova:** `escritorio_id not null` + FK + policy
  `isolamento_escritorio` + gatilho `aa_herdar_escritorio`; `service_role` com CRUD
  (não revogar pra "fechar" — quem fecha é RLS + código); função no caminho de
  policy/trigger com EXECUTE pra `authenticated` (`funcoes_fechadas_no_caminho`).
  Esconder coluna sensível é GRANT de coluna, **não** revoke da tabela (senão
  `exigirRecurso` dá 503). Decidir o espelho (policy `espelho_leitura_select` ou
  `EXCLUIR`/`PRESERVAR`).
- **Auditoria:** quem muda acesso/papel/status/titularidade chama `private.auditar`
  (ou `auditoria.ts`/`auditarVerificado` na edge) com antes e depois; o
  `rbac-conferir-exigencias` cobra isso.
- Antes do release, `node scripts/conferir-deriva-ambientes.mjs` compara permissões
  staging × produção (o que difere de staging nenhum teste vê).

### 8. Glossário — OBRIGATÓRIA
Papel, permissão ou conceito que aparece pra pessoa NOVO/renomeado no lote tem que
ter **termo novo (ou atualizado) em `src/lib/glossario/termos.ts`** (id estável,
categoria, `publico` = todos/interno/qg), e o `veja` dos termos vizinhos apontando
pra ele. As permissões dos papéis vêm do banco em tempo real — **nunca** escrever
matriz de permissão como texto no glossário. Se o lote mexeu em `exigencias.ts`,
em papel/permissão, ou criou um fluxo/tela que a pessoa vê e nomeia, pergunte: o
glossário acompanhou? Falta de termo é achado (nit→importante conforme o conceito).

## Os padrões que já morderam (checklist da dimensão 4)

Da checagem de regressão do CLAUDE.md — procure cada um no diff:
1. Função de banco reescrita a partir de migration velha (partir do
   `pg_get_functiondef` da produção, comparar hash staging×prod).
2. Falha de query engolida virando "não existe" (erro ignorado ≠ vazio) → `leitura.ts`.
3. Data fora do calendário de Brasília (`new Date()` cru) → `src/lib/fuso.ts`.
4. Guard de contexto ainda carregando comparado contra null (passa calado).
5. Dedup/anti-spam largo demais engolindo o 2º evento legítimo.
6. Migration re-rodável desfazendo estado intencional (ex.: `oculto_na_ui`).
7. Matching amplo demais (`like '%_aviso'`, casar por título em vez de id/origem).
8. Chamada externa (IA/HTTP) sem timeout.
9. Limpeza de spec só-local escrevendo no banco errado (use `limpezaLocal`).

As réguas unitárias (`bun test e2e/unit`) rodam no GitHub em todo PR
(`reguas.yml`) — régua nova tem que rodar **sem banco, rede ou `.env`**.

## Como entregar

Um só relatório, assim:

```
# Revisão sênior — <lote>
## Veredito geral        (1–2 frases: pronto? o que trava o release?)
## 🔴 Importantes        (vale resolver antes do release)
## 🟠 Correctness/decisão (edge que é decisão da Naira)
## 🟡 Nits               (follow-up, não bloqueiam)
## O que passou bem      (pra dar confiança ao veredito — o que você verificou limpo)
```

Cada achado: **título · arquivo:linha · severidade · confiança · evidência ·
cenário de falha**. Diga o que é **pré-existente** (não é regressão do lote) e o
que o lote **introduziu**. Feche dizendo o que NÃO rodou (ex.: E2E completo) e
ofereça corrigir os importantes.

## Limites

- Read-only por padrão: a revisão não altera nada. Corrigir é um passo à parte,
  numa branch a partir da `staging`, só depois do ok — refactor em worktree, sem
  encostar em trabalho aberto noutra branch.
- "Funciona como está escrito" é o que a revisão responde; se o comportamento é o
  CERTO continua sendo decisão do escritório. Marque esses como decisão, não bug.
- Nada de rodar comando destrutivo, deploy ou migration durante a revisão.
