#!/bin/bash
# Runs on a disposable Linux test machine: private Node 22, locked install without
# lifecycle scripts, offline tests, then the live report. Everything stays in this folder.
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
export PATH="$PWD/.node/bin:$PATH"
node -v
npm ci --ignore-scripts --no-audit --no-fund 2>&1 | tail -2
echo "== offline tests"
npm test 2>&1 | tail -20
for attempt in 1 2; do
  echo "== live run, attempt $attempt"
  rc=0; timeout 600 node src/run.js 2>&1 | tail -60 || rc=$?
  echo "live run exit $rc"
  [ "$rc" -eq 0 ] && break
done
