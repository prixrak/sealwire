#!/bin/bash
# Runs on a disposable Linux test machine: private Node 22, locked install without lifecycle
# scripts, a private Chromium, offline tests, then the live runs. Everything stays in this folder.
set -euo pipefail
cd "$(dirname "$0")"
V=v22.23.2
if [ ! -x .node/bin/node ]; then
  mkdir -p .node .dl
  curl -sSfo .dl/SHASUMS256.txt "https://nodejs.org/dist/$V/SHASUMS256.txt"
  curl -sSfo ".dl/node-$V-linux-x64.tar.xz" "https://nodejs.org/dist/$V/node-$V-linux-x64.tar.xz"
  (cd .dl && grep " node-$V-linux-x64.tar.xz\$" SHASUMS256.txt | sha256sum -c -)
  tar -xJf ".dl/node-$V-linux-x64.tar.xz" -C .node --strip-components=1
  rm -rf .dl
fi
export PATH="$PWD/.node/bin:$PATH" PLAYWRIGHT_BROWSERS_PATH="$PWD/.pw"
node -v
npm ci --ignore-scripts --no-audit --no-fund 2>&1 | tail -2
timeout 600 node node_modules/playwright-core/cli.js install --only-shell chromium 2>&1 | tail -3
export CHROME="$(ls -d "$PWD"/.pw/chromium_headless_shell-*/*/headless_shell "$PWD"/.pw/chromium_headless_shell-*/*/chrome-headless-shell 2>/dev/null | head -1)"
echo "missing libs: $(ldd "$CHROME" | grep -c 'not found')"
echo "== offline tests"
npm test 2>&1 | grep -E '^(not ok|# (pass|fail))'
npm run test:browser 2>&1 | grep -E '^(ok|not ok|# (pass|fail))|Error'
echo "== live command line run"
rc=0; timeout 900 node src/node/run.js 2>&1 | grep -vE '^\[|^Websocket|^attempting' | grep -v '^|' || rc=$?
echo "command line run exit $rc"
mkdir -p evidence/node && cp report.json receipt.json evidence/node/ 2>/dev/null || true
echo "== live browser run"
timeout 1200 node scripts/live-browser.mjs
echo "LIVE-END"
