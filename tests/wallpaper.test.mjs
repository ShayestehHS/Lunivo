import assert from 'node:assert/strict';
import { test } from 'node:test';

const rotation = () => import('../dist/unpacked/wallpapers/rotation.js');

test('shuffle does not replay a wallpaper until the pool is exhausted', async () => {
  const { pickWallpaper } = await rotation();
  const ids = ['a', 'b', 'c'];
  let selected = 'a';
  let seen = ['a'];
  for (const id of ['b', 'c', 'a', 'b']) {
    const next = pickWallpaper(ids, selected, seen, 'shuffle', () => 0);
    assert.equal(next.selected, id);
    ({ selected, seen } = next);
  }
});

test('sequential rotation wraps and loses stale history', async () => {
  const { pickWallpaper } = await rotation();
  assert.deepEqual(pickWallpaper(['a', 'c'], 'c', ['old'], 'sequential', () => 0), { selected: 'a', seen: [] });
  assert.deepEqual(pickWallpaper([], 'c', ['c'], 'shuffle', () => 0), { selected: 'c', seen: [] });
});

test('timed rotation uses durable deadlines and never catches up one tick at a time', async () => {
  const { shouldRotate, intervalOf } = await rotation();
  const settings = { mode: 'interval', minutes: 5 };
  assert.equal(intervalOf(settings), 300000);
  assert.equal(shouldRotate(settings, 'timer', 1000, 300999), false);
  assert.equal(shouldRotate(settings, 'timer', 1000, 301000), true);
  assert.equal(shouldRotate(settings, 'new-tab', 1000, 86400000), true);
  assert.equal(shouldRotate({ mode: 'startup' }, 'new-tab', 0, 86400000), false);
  assert.equal(shouldRotate({ mode: 'startup' }, 'startup', 0, 86400000), true);
});
