#!/usr/bin/env bash
# Publica os APKs como a release mais nova do GitHub, se os apps mudaram desde a anterior.
set -euo pipefail

# Pasta com os dois. O site baixa sempre pelo mesmo nome: releases/latest/download/eloideerp.apk.
folder=$1

# Sem nenhuma release ainda, a lista vem vazia.
last=$(gh release list --exclude-drafts --limit 1 --json tagName --jq '.[0].tagName // empty')
if [ -n "$last" ]; then
  git fetch --quiet --depth 1 origin "refs/tags/$last:refs/tags/$last"
  if git diff --quiet "$last" HEAD -- apps/mobile; then
    echo "O app não mudou desde $last."
    exit 0
  fi
fi

version=$(sed -nE 's/^version: ([^+]+).*/\1/p' apps/mobile/pubspec.yaml)
gh release create "app-$version-$GITHUB_RUN_NUMBER" "$folder/eloideerp.apk" "$folder/omotora.apk" \
  --target "$GITHUB_SHA" --latest \
  --title "App $version ($GITHUB_RUN_NUMBER)" \
  --notes 'Apps para Android, em fase de testes: `eloideerp.apk`, de gestão, e `omotora.apk`, para quem dirige. Use só dados fictícios.'
