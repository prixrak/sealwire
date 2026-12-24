#!/bin/bash
# Runs on a shared Linux test machine without changing the system: private Node 22, locked
# install without lifecycle scripts, the command line run, then a private Chromium with its
# libraries unpacked into this folder, the browser tests and the live browser run.
# A failed step is reported and the next independent step still runs.
set -uo pipefail
cd "$(dirname "$0")"
ROOT="$PWD"
FAILED=()
step() { echo "== $1"; }
result() { if [ "$1" -eq 0 ]; then echo "-- $2: ok"; else echo "-- $2: FAILED (exit $1)"; FAILED+=("$2"); fi; }
finish() {
  echo "failed steps: ${#FAILED[@]} ${FAILED[*]:-}"
  echo "LIVE-END"
  [ "${#FAILED[@]}" -eq 0 ]
  exit
}

step "node and packages"
V=v22.23.2
if [ ! -x .node/bin/node ]; then
  mkdir -p .node .dl
  curl -sSfo .dl/SHASUMS256.txt "https://nodejs.org/dist/$V/SHASUMS256.txt" &&
    curl -sSfo ".dl/node-$V-linux-x64.tar.xz" "https://nodejs.org/dist/$V/node-$V-linux-x64.tar.xz" &&
    (cd .dl && grep " node-$V-linux-x64.tar.xz\$" SHASUMS256.txt | sha256sum -c -) &&
    tar -xJf ".dl/node-$V-linux-x64.tar.xz" -C .node --strip-components=1
  rm -rf .dl
fi
export PATH="$ROOT/.node/bin:$PATH" PLAYWRIGHT_BROWSERS_PATH="$ROOT/.pw"
node -v && npm ci --ignore-scripts --no-audit --no-fund 2>&1 | tail -2
rc=$?; result $rc "node and packages"
[ $rc -eq 0 ] || finish

step "offline tests"
npm test 2>&1 | grep -E '^(not ok|# (pass|fail))'
result ${PIPESTATUS[0]} "offline tests"

step "live command line run through the mixnet"
timeout 900 node src/node/run.js > .cli.log 2>&1
rc=$?
grep -vE '^\[|^Websocket|^attempting|^\||^#|^$|^- ' .cli.log | tail -40
grep -E '^\| (eth_|GET )|^- (Tunnel setup|Through|Direct|different|Verdict)' .cli.log
mkdir -p evidence/node && cp report.json receipt.json evidence/node/ 2>/dev/null
result $rc "command line run"

step "chromium and its libraries (unpacked here, nothing installed)"
timeout 600 node node_modules/playwright-core/cli.js install --only-shell chromium > .pw.log 2>&1
result $? "chromium download"
REAL="$(ls -d "$ROOT"/.pw/chromium_headless_shell-*/*/headless_shell "$ROOT"/.pw/chromium_headless_shell-*/*/chrome-headless-shell 2>/dev/null | head -1)"
[ -n "$REAL" ] || finish
LIBPATH="$ROOT/.libs/usr/lib/x86_64-linux-gnu:$ROOT/.libs/usr/lib/x86_64-linux-gnu/nss:$ROOT/.libs/lib/x86_64-linux-gnu"
missing() { LD_LIBRARY_PATH="$LIBPATH" ldd "$REAL" | grep 'not found'; }
if missing > /dev/null; then
  # Ubuntu 24.04 renamed some of these with a t64 suffix; take whichever this system knows.
  WANT=""
  for p in libatk1.0-0 libatk-bridge2.0-0 libatspi2.0-0 libasound2 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1; do
    if apt-cache show "${p}t64" > /dev/null 2>&1; then WANT="$WANT ${p}t64"; else WANT="$WANT $p"; fi
  done
  # The simulation needs no rights and lists these plus whatever they depend on that is not installed.
  NEED="$(apt-get install -s --no-install-recommends $WANT 2> .apt.log | awk '/^Inst /{print $2}')"
  [ -n "$NEED" ] || { head -5 .apt.log; NEED="$WANT"; }
  echo "packages to unpack: $(echo $NEED | wc -w): $(echo $NEED)"
  mkdir -p .debs .libs
  (cd .debs && apt-get download $NEED 2>&1 | grep -E '^(E|W):' | head -5
   for f in *.deb; do dpkg -x "$f" "$ROOT/.libs"; done)
fi
if missing; then echo "libraries are still missing: browser steps skipped"; FAILED+=("chromium libraries"); finish; fi
echo "missing libs: 0"
if [ ! -e /etc/fonts/fonts.conf ] && [ -d .libs/etc/fonts ]; then export FONTCONFIG_PATH="$ROOT/.libs/etc/fonts"; fi
printf '#!/bin/sh\nLD_LIBRARY_PATH="%s" exec "%s" "$@"\n' "$LIBPATH" "$REAL" > .chrome.sh
chmod +x .chrome.sh
export CHROME="$ROOT/.chrome.sh"

step "browser tests (stand-in tunnel, no mixnet)"
npm run test:browser > .browser.log 2>&1
rc=$?
grep -E '^(ok|not ok|# (pass|fail))|Error' .browser.log | head -20
result $rc "browser tests"

step "live browser run through the mixnet"
timeout 1200 node scripts/live-browser.mjs 2>&1 | tail -60
result ${PIPESTATUS[0]} "live browser run"
finish
