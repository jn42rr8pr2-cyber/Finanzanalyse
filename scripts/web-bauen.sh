#!/usr/bin/env bash
# Baut die iPhone-Web-App nach _site (für GitHub Pages)
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf _site && mkdir -p _site
cp web/* _site/
cp renderer/app.js renderer/finanzen.js renderer/charts.js renderer/style.css renderer/signatur.js _site/
cp src/holdings.js src/kern.js src/analyse.js src/tresor.js _site/
V=$(node -p "require('./package.json').version")
B="$V-$(git rev-parse --short HEAD 2>/dev/null || echo lokal)"
sed -i.bak "s/__VERSION__/$B/" _site/sw.js && rm _site/sw.js.bak
sed -i.bak "s/__VERSION__/$B/" _site/web.js && rm _site/web.js.bak
sed -i.bak "s/SIGNATUR_VERSION = '[0-9.]*'/SIGNATUR_VERSION = '$V'/; s/SIGNATUR_DATUM = '[0-9-]*'/SIGNATUR_DATUM = '$(git log -1 --format=%cs 2>/dev/null || date +%F)'/" _site/signatur.js && rm _site/signatur.js.bak
echo "Web-App gebaut: _site ($V)"
