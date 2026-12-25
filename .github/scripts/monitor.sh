#!/usr/bin/env bash
# Abre, atualiza ou fecha a issue de falha conforme o resultado da verificação.
set -euo pipefail

LABEL=fora-do-ar
report=$(mktemp)
healthy=true
node apps/api/scripts/check-hosted.ts >"$report" || healthy=false
cat "$report"

issue=$(gh issue list --label "$LABEL" --state open --limit 1 --json number --jq '.[0].number // empty')

if [ "$healthy" = true ]; then
  if [ -n "$issue" ]; then
    gh issue close "$issue" --comment 'Tudo voltou a funcionar.'
  fi
  exit 0
fi

# Sem nenhuma linha de resultado, quem falhou foi a verificação.
[ -s "$report" ] || exit 1

printf '\nO que fazer: [docs/operacao.md](https://github.com/%s/blob/main/docs/operacao.md).\n' \
  "$GITHUB_REPOSITORY" >>"$report"
if [ -n "$issue" ]; then
  # Editar não manda outro e-mail.
  gh issue edit "$issue" --body-file "$report"
else
  gh label create "$LABEL" --color B60205 --description 'Falha no ambiente hospedado' --force
  gh issue create --title 'O ambiente hospedado está com falha' --label "$LABEL" \
    --assignee "$OWNER" --body-file "$report"
fi
