import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { assertCgroup, assertVersion, assertTab } from './preflight.mjs';
import { qualifyCalibration } from './calibration.mjs';

const limits = {
  'cpu.max': '200000 100000', 'memory.max': '2147483648', 'memory.swap.max': '0',
  'memory.high': 'max', 'cpuset.cpus.effective': '0-3,8',
};

test('rejects incorrect leaf limits, tighter ancestors, and an undersized effective cpuset', () => {
  const root = mkdtempSync(join(tmpdir(), 'lunivo-cgroup-'));
  const parent = join(root, 'system.slice');
  const leaf = join(parent, 'docker-example.scope');
  mkdirSync(leaf, { recursive: true });
  const files = (dir, values) => {
    for (const [file, value] of Object.entries(values)) writeFileSync(join(dir, file), value);
  };
  try {
    files(parent, { 'cpu.max': 'max 100000', 'memory.max': 'max', 'memory.high': 'max' });
    files(leaf, limits);
    assert.equal(assertCgroup(root, '/system.slice/docker-example.scope').cpuEquivalents, 2);
    for (const [file, wrong] of [
      ['cpu.max', 'max 100000'], ['cpu.max', '150000 100000'], ['memory.max', 'max'],
      ['memory.swap.max', '1073741824'], ['cpuset.cpus.effective', '3'], ['memory.high', '1073741824'],
    ]) {
      files(leaf, { [file]: wrong });
      assert.throws(() => assertCgroup(root, '/system.slice/docker-example.scope'), new RegExp(file.replaceAll('.', '\\.')));
      files(leaf, { [file]: limits[file] });
    }
    files(parent, { 'cpu.max': '150000 100000' });
    assert.throws(() => assertCgroup(root, '/system.slice/docker-example.scope'), /ancestor.*cpu\.max/);
    files(parent, { 'cpu.max': 'max 100000', 'memory.max': '1073741824' });
    assert.throws(() => assertCgroup(root, '/system.slice/docker-example.scope'), /ancestor.*memory\.max/);
    assert.throws(() => assertCgroup(root, '/'), /nested or hidden/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Chrome version and source revision must both match the official pin', () => {
  const cli = 'Google Chrome for Testing 158.0.8127.88';
  const cdp = { product: 'Chrome/158.0.8127.88', revision: '@0cefb18236a23db1ebb6b2bc040fbbaf8cbe759e' };
  assert.doesNotThrow(() => assertVersion(cli, cdp));
  assert.throws(() => assertVersion('Chromium 158.0.8127.88', cdp), /Chrome for Testing/);
  assert.throws(() => assertVersion(cli, { ...cdp, product: 'Chrome/158.0.8127.89' }), /version/);
  assert.throws(() => assertVersion(cli, { ...cdp, revision: '@df5c5abe6527926adf7ebf8540a8e6a0f9df7945' }), /revision/);
});

test('opening the stock page or a different extension is not a successful override', () => {
  const viewport = { width: 1280, height: 720, dpr: 1, language: 'en-US', visible: true };
  const stock = { ...viewport, url: 'chrome://new-tab-page/' };
  assert.doesNotThrow(() => assertTab('stock', stock));
  assert.throws(() => assertTab('minimal', stock), /new-tab override/);
  assert.throws(() => assertTab('known-event', {
    ...viewport, url: 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/index.html', control: 'known-event',
  }), /new-tab override/);
});

const fixture = { fcp_ms: 20, wallpaper_ms: 50, usable_ms: 85, frame_median_ms: 1000 / 60 };
const delayed = { ...fixture, fcp_ms: 23, wallpaper_ms: 53, usable_ms: 435 };

test('calibration refuses missing presentation evidence, an ineffective delay, and shifted FCP', () => {
  assert.doesNotThrow(() => qualifyCalibration(fixture, delayed, fixture, [true, true]));
  assert.throws(() => qualifyCalibration(fixture, delayed, fixture, [true, false]), /trace/);
  assert.throws(() => qualifyCalibration(fixture, fixture, fixture, [true, true]), /usable/);
  assert.throws(() => qualifyCalibration(fixture, { ...delayed, fcp_ms: 370, wallpaper_ms: 400 }, fixture, [true, true]), /FCP/);
  assert.throws(() => qualifyCalibration(fixture, delayed, { ...fixture, usable_ms: 170 }, [true, true]), /repeat/);
  assert.throws(() => qualifyCalibration(fixture, { ...delayed, wallpaper_ms: NaN }, fixture, [true, true]), /marker/);
  assert.throws(() => qualifyCalibration({ ...fixture, frame_median_ms: 33 }, delayed, fixture, [true, true]), /refresh/);
});

test('the legacy container entrypoint refuses to drive Chrome from the measured cgroup', () => {
  const worker = new URL('./worker.mjs', import.meta.url);
  const result = spawnSync(process.execPath, [worker.pathname, 'preflight'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /use the host runner/);
  assert.equal(result.stdout, '');
});
