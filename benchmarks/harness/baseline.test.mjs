import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from './baseline.mjs';

const plan = [{ mode: 'cold', blocks: Array.from({ length: 30 }, (_, n) => ({ pair: n + 1 })) }];

function trial(pair, control, fcp_ms, status = 'ok') { return { mode: 'cold', pair, control, fcp_ms, status }; }

test('keeps a slow successful arm, excludes an invalid pair from paired estimates, and withholds sparse intervals', () => {
  const result = summarize([
    trial(1, 'stock', 20), trial(1, 'minimal', 28),
    trial(2, 'stock', 30), trial(2, 'minimal', undefined, 'timeout'),
    trial(3, 'stock', 1000), trial(3, 'minimal', 100),
  ], plan)[0];
  assert.deepEqual(result.arms.stock, { valid: 3, p50Ms: 30, p95Ms: 1000, p99Ms: 1000 });
  assert.deepEqual(result.pairedDifferencesMs, [
    { pair: 1, minimalMinusStockMs: 8 }, { pair: 3, minimalMinusStockMs: -900 },
  ]);
  assert.equal(result.medianDifferenceCi95Ms, null);
});

test('resamples whole blocks, not independently shuffled arms', () => {
  const trials = plan[0].blocks.flatMap(({ pair }) => [trial(pair, 'stock', 25 * pair), trial(pair, 'minimal', 25 * pair + 7)]);
  assert.deepEqual(summarize(trials, plan)[0].medianDifferenceCi95Ms, [7, 7]);
});
