import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderReport } from './report.mjs';

test('failed trials survive the JSON to Markdown conversion alongside successful trials', () => {
  const input = JSON.parse(JSON.stringify({ trials: [
    { id: 'one', case: 'fixture', status: 'ok', usable_ms: 100 },
    { id: 'two', case: 'fixture', status: 'timeout', cause: 'no ready marker' },
    { id: 'three', case: 'fixture', status: 'oom', cause: 'memory.events oom_kill' }
  ] }));
  const markdown = renderReport(input);
  assert.match(markdown, /\| fixture \| Usable \| 1 \| 100 \| 100 \| 100 \|/);
  assert.match(markdown, /\| two \| fixture \| timeout \| n\/a \| n\/a \| n\/a \| no ready marker \|/);
  assert.match(markdown, /\| three \| fixture \| oom \| n\/a \| n\/a \| n\/a \| memory.events oom_kill \|/);
});

test('built-in controls count FCP observations without requiring a dashboard marker', () => {
  const markdown = renderReport({ trials: [
    { id: 'one', case: 'warm/stock', status: 'ok', fcp_ms: 21 },
    { id: 'two', case: 'warm/stock', status: 'ok', fcp_ms: 35 },
    { id: 'three', case: 'warm/stock', status: 'oom', fcp_ms: 1, cause: 'renderer killed' },
  ] });
  assert.match(markdown, /\| warm\/stock \| FCP \| 2 \| 21 \| 35 \| 35 \|/);
  assert.match(markdown, /\| warm\/stock \| Usable \| 0 \| n\/a \| n\/a \| n\/a \|/);
});
