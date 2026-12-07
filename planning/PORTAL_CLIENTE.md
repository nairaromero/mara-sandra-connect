# Portal do cliente final

Modo de acesso novo (`cliente`) espelhando o parceiro, porém mais leve, e
**opcional por escritório** (módulo liga/desliga). O cliente é o *titular* do
caso — vê **só o próprio caso**, nunca dado de outra pessoa.

> Status: **fase 0 (fundação) em implementação, só no banco LOCAL.** Nada foi pro
> staging nem pra produção. Enquanto não houver release, o portal não existe em
> prod — esta é a única diferença do que o CLAUDE.md descreve.
>
> Correção de rumo registrada aqui: o CLAUDE.md dizia "RBAC multi-tenant na branch
> `feat/rbac-multi-tenant`, só local". Essa branch **não existe mais** — as 28
> `migration_rbac_*` já estão na `staging`/`main` (o `rbac-local.sh` confirma:
> "Desde 24/09 as migration_rbac_* estão NO STAGING"). Então o portal nasce em
> cima do mainline (`escritorio_integracoes`, `membros`, `papeis`, `is_interno`,
> `tem_permissao`, `escritorio_ativo`), não de uma branch à parte.

## Conceito

- `usuarios.tipo`/`papeis.tipo_acesso` ganha o valor **`cliente`** = modo de acesso
  (como `interno` e `parceiro`). O cliente loga e vê um portal próprio, enxuto.
- A "versão do cliente" **não é permissão de papel**; é um **módulo do escritório**
  (`escritorio_integracoes` tipo `portal_cliente`, `ativo`), igual ZapSign/Legalmail.
  Cada escritório opta por ter ou não — e desligar corta o acesso na hora (a RLS do
  cliente passa por `portal_cliente_ativo()`).
- Titularidade: o caso é do cliente se `casos.cliente_id → clientes.usuario_id =
  auth.uid()`, dentro do `escritorio_ativo()`. Espelha `casos.parceiro_id`.
- Isolamento vem da **RLS no banco**, não da tela (como no parceiro). A tela só evita
  oferecer o que o banco recusaria.

## Decisões

- **D1 — base.** Fundação em cima do mainline, não de branch RBAC (que já foi mergeada).
- **D2 — identidade reaproveitada.** Cliente é uma identidade `usuarios` + um `membros`
  (papel `cliente`) por escritório, ligada ao registro `clientes` por `clientes.usuario_id`.
  Uma pessoa pode ser cliente de vários escritórios (uma linha `clientes` por escritório),
  igual parceiro multi-tenant. **Não** se cria tabela de auth separada.
- **D3 — sem permissão de catálogo.** O papel `cliente` **não** recebe nenhuma das 26
  permissões. O acesso é 100% por titularidade (`sou_este_cliente`/`caso_do_cliente`) +
  flags de visibilidade. Escrita fica barrada pelas policies RESTRITIVAS `perm_*`
  (que exigem `casos:editar`/`documentos:enviar`), que o cliente não tem.
- **D4 — login sem senha.** Conta criada pelo escritório (convite, como o parceiro — sem
  signup aberto). Acesso por magic link / código no WhatsApp; senha opcional. (Fase 1.)
- **D5 — aceite leve.** O cliente é o titular do dado, não controlador: dá **ciência** de
  Política/Termo de Uso, **sem assinar DPA** (ao contrário do parceiro). Reusa o padrão
  de `_shared/termos.ts` com documentos próprios. (Fase 1.)
- **D6 — visibilidade conservadora + por origem.** `visivel_cliente`/`download_cliente`
  nascem `false`. A equipe marca "compartilhar com o cliente"; as rotinas de sistema
  (INSS/DJEN/DataJud/Legalmail) marcam `visivel_cliente=true` nos andamentos oficiais ao
  criá-los. **Análise técnica nunca** (segue só-interno). **Senha do Meu INSS fica fora**
  do portal no MVP.
- **D7 — módulo sem credencial.** `portal_cliente` é um módulo de `escritorio_integracoes`
  sem segredo externo; `config` guarda os ajustes (método de login, política de
  visibilidade, marca). `minhas_integracoes` passa a reportar `configurada=true` pro
  `portal_cliente` sempre que a linha existe (sem exigir segredo). `tem("portal_cliente")`
  = linha existe E `ativo`.

## Modelo de dados (fase 0)

| Objeto | Mudança | Espelha |
|---|---|---|
| enum `tipo_usuario` | `+ 'cliente'` | — |
| `papeis` | linha `cliente` (tipo_acesso `cliente`, sistema) | papel `parceiro` |
| `clientes.usuario_id` | FK → `usuarios(id)`; único por `(escritorio_id, usuario_id)` | `casos.parceiro_id` |
| `public.portal_cliente_ativo()` | módulo do escritório ligado? | — |
| `public.caso_do_cliente(caso)` | titularidade (ownership + módulo) | `caso_do_parceiro` |
| `public.sou_este_cliente(cliente)` | sou dono deste registro (ownership + módulo) | `parceiro_alcanca_cliente` |
| `public.is_cliente()` | vínculo ativo é cliente? | `parceiro_ativo` |
| `andamentos.visivel_cliente` | bool default false | `visivel_parceiro` |
| `documentos.visivel_cliente` / `download_cliente` | bool default false | `visivel_parceiro`/`download_parceiro` |
| `escritorio_integracoes` CHECK | `+ 'portal_cliente'` | zapsign/ia/… |

### RLS (fase 0)

Permissivas (OR do ramo cliente):
- `casos_select` += `sou_este_cliente(cliente_id)`
- `clientes_select` += `sou_este_cliente(id)`
- `andamentos_select` += `caso_do_cliente(caso_id) AND visivel_cliente`
- `documentos_select` += `caso_do_cliente(caso_id) AND visivel_cliente`
- storage `documentos` SELECT: nova policy p/ cliente (`visivel_cliente=true` + `caso_do_cliente`)

Restritiva ajustada (o escudo LGPD do andamento também deixa passar o que é do cliente):
- `perm_andamentos_ler_internos_select` += `visivel_cliente IS TRUE`

Escrita do cliente (upload/assinar) é **fase 2** — exige ramo novo nas policies de INSERT
de `documentos` e do storage.

## Fases

- **Fase 0 — fundação (local):** migrations acima + prova de RLS no banco. *(em andamento)*
- **Fase 1 — portal read-only:** valor/edge de convite de cliente, login (magic link),
  aceite leve, layout `cliente` próprio e telas: perícias, linha do tempo, documentos,
  dados cadastrais. Rotinas marcam `visivel_cliente` por origem. Módulo no catálogo de
  Integrações + toggle (admin). E2E com conta `e2e+cliente`.
- **Fase 2 — interação:** upload autenticado, assinatura no portal, notificações.

## Prova (fase 0)

`node scripts/msc-sql.mjs --local --file planning/sql-migrations/migration_portal_cliente_0*.sql`
(uma por vez) + simulação de sessão de cliente no psql local: um cliente vê o próprio caso
e nada de outro; com o módulo desligado, não vê nada.
