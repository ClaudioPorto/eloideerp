#!/usr/bin/env bash
# Publica o APK como a release mais nova do GitHub, se o app mudou desde a anterior.
set -euo pipefail

apk=$1
# O site baixa sempre por este nome: releases/latest/download/eloideerp.apk.
cp "$apk" eloideerp.apk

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
gh release create "app-$version-$GITHUB_RUN_NUMBER" eloideerp.apk \
  --target "$GITHUB_SHA" --latest \
  --title "App $version ($GITHUB_RUN_NUMBER)" \
  --notes 'App para Android, em fase de testes. Use só dados fictícios.'
