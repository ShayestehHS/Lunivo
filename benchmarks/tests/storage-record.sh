#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
driver=${LUNIVO_DRIVER:-$(<../.superpowers/sdd/phase-0/driver-path)}
deps=${T7_DEPS:-/dev/shm/lunivo-t7-deps}
mkdir -p "$deps"
if [[ ! -f "$deps/node_modules/idb/build/index.js" ]]; then
  npm install --prefix "$deps" --cache "$deps/cache" --no-audit --no-fund idb@8.0.3
fi
export T7_DEPS="$deps" NODE_PATH="$driver/node_modules" TMPDIR=/dev/shm
export NODE_COMPILE_CACHE="$driver/node-compile-cache"
out=$(mktemp -d /dev/shm/lunivo-t7-results.XXXXXX)
node "$driver/node_modules/@playwright/test/cli.js" test tests/storage.spec.ts --workers=1 --output="$out" --reporter=list
printf 'Functional record: %s\n' "$PWD/reports/phase0-functional/storage/record.json"
