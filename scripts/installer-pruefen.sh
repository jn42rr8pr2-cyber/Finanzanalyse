#!/usr/bin/env bash
# Entscheidet, welche Installer build.yml bauen soll: nur die, die im Release der aktuellen Version fehlen.
# Beim Zeitplan zusätzlich nicht, wenn schon einer gebaut wird, auf Freigabe wartet oder der Bau an einem echten Fehler scheiterte.
# Ausgabe: version, commit, windows, mac (Schlüssel=Wert, für $GITHUB_OUTPUT)
set -euo pipefail
R="repos/$GITHUB_REPOSITORY"
v=$(node -p "require('./package.json').version")
commit=$GITHUB_SHA
dateien=$(gh api "$R/releases?per_page=100" --jq ".[] | select(.tag_name == \"v$v\") | \"release\", .assets[].name")
# Fehlt nur ein System, muss es aus demselben Stand kommen wie das schon veröffentlichte
if [ -n "$dateien" ]; then commit=$(gh api "$R/commits/v$v" --jq .sha); fi

laufend=''
if [ "$GITHUB_EVENT_NAME" = schedule ]; then
  for status in queued in_progress waiting pending; do
    for id in $(gh api "$R/actions/workflows/build.yml/runs?status=$status&per_page=30" --jq '.workflow_runs[].id'); do
      if [ "$id" = "$GITHUB_RUN_ID" ]; then continue; fi
      laufend+=$(gh api "$R/actions/runs/$id/jobs?per_page=100" --jq '.jobs[] | select(.status != "completed") | .name')$'\n'
    done
  done
fi

artefakt() { [ "$(gh api "$R/actions/artifacts?name=$1&per_page=100" --jq '[.artifacts[] | select(.expired | not)] | length')" -gt 0 ]; }

fehlt() { # $1 Name des Jobs, $2 runner.os, $3 Dateiendung
  if grep -q "\.$3\$" <<<"$dateien"; then echo "$1 $v: schon im Release" >&2; echo false; return; fi
  if [ "$GITHUB_EVENT_NAME" = schedule ]; then
    if grep -q "^$1" <<<"$laufend"; then echo "$1 $v: läuft oder wartet auf Freigabe" >&2; echo false; return; fi
    if artefakt "Finanzanalyse-$2-$v"; then echo "$1 $v: schon gebaut, Freigabe offen oder abgelehnt" >&2; echo false; return; fi
    if artefakt "Fehlgeschlagen-$2-$commit"; then echo "$1 $v: Bau ist an einem Fehler gescheitert, bitte ansehen" >&2; echo false; return; fi
  fi
  echo "$1 $v: wird gebaut" >&2; echo true
}

windows=$(fehlt Windows Windows exe)
mac=$(fehlt Mac macOS dmg)
printf 'version=%s\ncommit=%s\nwindows=%s\nmac=%s\n' "$v" "$commit" "$windows" "$mac"
