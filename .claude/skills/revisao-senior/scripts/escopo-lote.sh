#!/usr/bin/env bash
# escopo-lote.sh — delimita um lote de PRs pelo diff CUMULATIVO.
#
# Acha os merge commits dos PRs na branch alvo, confere que formam um bloco
# contíguo, e imprime a base (commit logo antes do lote) + o git diff pronto.
# Revise <base>..<topo>, não cada PR isolado: o PR seguinte conserta o anterior.
#
# Uso:
#   BRANCH=origin/staging scripts/escopo-lote.sh 555 557 558 559 560 561 562 563 566 567
#   scripts/escopo-lote.sh 555 557 558 559 560 561 562 563 566 567   # BRANCH=origin/staging
#
# Limite: depende de merge commit com assunto "Merge pull request #N" (o padrão
# deste repo em PR pra staging/main). PR squashado não tem merge commit — nesse
# caso ache a base à mão por `git log <branch> --oneline`.
set -euo pipefail

BRANCH="${BRANCH:-origin/staging}"
if [ "$#" -eq 0 ]; then
  echo "uso: [BRANCH=origin/staging] $0 <pr1> <pr2> ..." >&2
  exit 2
fi

git fetch origin --quiet 2>/dev/null || true

# merge commit de cada PR (mais novo primeiro na ordem do git log)
declare -a MERGES=()
for pr in "$@"; do
  sha=$(git log "$BRANCH" --merges --grep="Merge pull request #${pr} " \
        --format='%H' --max-count=1 || true)
  if [ -z "$sha" ]; then
    echo "AVISO: não achei merge commit do PR #${pr} em ${BRANCH} (squash? já em main?)." >&2
  else
    MERGES+=("$sha")
  fi
done
if [ "${#MERGES[@]}" -eq 0 ]; then
  echo "ERRO: nenhum merge commit encontrado. Ache a base à mão." >&2
  exit 1
fi

# o merge mais ANTIGO do lote (menor data de commit)
oldest=$(git rev-list --no-walk --date-order "${MERGES[@]}" | tail -1)
base=$(git rev-parse "${oldest}^1")   # primeiro pai = estado antes do lote entrar
topo=$(git rev-parse "$BRANCH")

echo "lote de ${#MERGES[@]} PR(s) em ${BRANCH}"
echo "base: $(git rev-parse --short "$base")  ($(git log -1 --format='%s' "$base"))"
echo "topo: $(git rev-parse --short "$topo")"
echo

# contiguidade: todo merge em base..topo deveria ser um PR pedido
echo "=== merges em base..topo (confira que são só os PRs do lote) ==="
git log "${base}..${topo}" --merges --oneline
echo

echo "=== diffstat cumulativo ==="
git diff --stat "${base}..${topo}"
echo
echo "revise com:  git diff ${base}..${topo}"
echo "arquivo final:  git show ${BRANCH}:<caminho>"
