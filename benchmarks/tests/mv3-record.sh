#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."

driver=${T5_DRIVER:-$(<../.superpowers/sdd/phase-0/driver-path)}
export PATH="$driver/node_modules/.bin:$PATH" NODE_PATH="$driver/node_modules"
export TMPDIR=/dev/shm npm_config_cache="$driver/cache" NODE_COMPILE_CACHE="$driver/node-compile-cache"
out=$(mktemp -d /dev/shm/lunivo-t5-record.XXXXXX)
export PLAYWRIGHT_JSON_OUTPUT_FILE="$out/playwright.json"
printf 'T5 output: %s\n' "$out"
xvfb-run -a node "$driver/node_modules/@playwright/test/cli.js" \
  test tests/mv3.spec.ts --workers=1 --output="$out/results" --reporter=list,json
node - "$PLAYWRIGHT_JSON_OUTPUT_FILE" "$out/record.json" <<'NODE'
const fs = require('node:fs');
const report = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const cases = Object.fromEntries(report.suites.flatMap(suite => suite.specs).map(spec => {
  const attachment = spec.tests[0].results[0].attachments.find(value => value.name === 'mv3-record');
  return [spec.title, JSON.parse(Buffer.from(attachment.body, 'base64').toString('utf8'))];
}));
fs.writeFileSync(process.argv[3], JSON.stringify(cases, null, 2) + '\n');
NODE
printf 'Functional evidence (no timing): %s/record.json\n' "$out"
