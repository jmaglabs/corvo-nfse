# shellcheck shell=bash
# Usado com `source` pelos scripts de aviso fiscal. Escreve um aviso (título e texto) na saída.
# Com FISCAL_NOTICES_SEEN=<arquivo>, guarda ali os títulos já avisados e não repete nenhum.
notice() {
  local title="$1" body="$2" seen="${FISCAL_NOTICES_SEEN:-}"
  if [ -n "$seen" ] && [ -f "$seen" ] && grep -qxF -- "$title" "$seen"; then return 0; fi
  printf '## %s\n\n%s\n\n' "$title" "$body"
  if [ -n "$seen" ]; then printf '%s\n' "$title" >>"$seen"; fi
}
