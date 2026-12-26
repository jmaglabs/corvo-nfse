#!/usr/bin/env bash
# Junta os avisos fiscais: datas que vêm aí, versões novas da Receita e tabelas IBPT.
# Uso: scripts/fiscal-reminders.sh [--seen <arquivo>] [--today AAAA-MM-DD]
#   --seen guarda os títulos já avisados, para cada aviso sair uma vez só. Sem ele, nada é gravado.
# Saída: só os avisos novos (vazia = nada a avisar). Código 1 = alguma conferência falhou.
# Não envia nada: quem agenda (rotina, cron) entrega o texto. Não precisa de login no GitHub.
# Precisa de: bash, git, jq, node.
set -euo pipefail

today="$(date -u +%F)"
while [ $# -gt 0 ]; do
  case "$1" in
    --seen) shift; FISCAL_NOTICES_SEEN="$(realpath -m -- "${1:?--seen precisa de um arquivo}")" ;;
    --today) shift; today="${1:?--today precisa de AAAA-MM-DD}" ;;
    *) echo "Argumento desconhecido: $1" >&2; exit 1 ;;
  esac
  shift
done
export FISCAL_NOTICES_SEEN="${FISCAL_NOTICES_SEEN:-}"

cd "$(dirname "$0")/.."
source scripts/fiscal-notice.sh
failed=0

scripts/check-fiscal-dates.sh --today "$today" || { echo "FALHA: datas fiscais" >&2; failed=1; }
scripts/check-receita-versions.sh || { echo "FALHA: versões da Receita" >&2; failed=1; }

if ! tables="$(node scripts/check-ibpt-tables.mjs --today "$today")"; then
  if grep -q '^PROBLEMA: ' <<<"$tables"; then
    notice "Renovar as tabelas IBPT (${today:0:7})" "$tables

Como renovar: siga o passo a passo das tabelas IBPT em SELF_HOSTING.md."
  else
    echo "FALHA: tabelas IBPT" >&2; failed=1
  fi
fi

exit "$failed"
