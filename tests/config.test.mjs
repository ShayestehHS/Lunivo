import assert from 'node:assert/strict';
import { test } from 'node:test';

const config = () => import('../dist/unpacked/core/config.js');

test('an empty profile follows system appearance', async () => {
  const { decodeConfig } = await config();
  const { version, revision, theme } = decodeConfig(undefined);
  assert.deepEqual({ version, revision, theme }, { version: 3, revision: 0, theme: 'system' });
});

test('an unversioned theme preference migrates without losing the choice', async () => {
  const { decodeConfig } = await config();
  const { version, revision, theme } = decodeConfig({ theme: 'dark' });
  assert.deepEqual({ version, revision, theme }, { version: 3, revision: 0, theme: 'dark' });
});

test('malformed preferences are not accepted as a writable revision', async () => {
  const { decodeConfig, ConfigError } = await config();
  for (const raw of [null, [], {}, { theme: 'broken' }, { version: null, theme: 'dark' }, ...[-1, 0.1, 2 ** 53, '1'].map(revision => ({ version: 1, revision, theme: 'dark' }))]) {
    assert.throws(() => decodeConfig(raw), { constructor: ConfigError, code: 'invalid' });
  }
});

test('an older build refuses to open a newer schema for editing', async () => {
  const { decodeConfig, ConfigError } = await config();
  assert.throws(() => decodeConfig({ version: 4, revision: 3, theme: 'dark' }), { constructor: ConfigError, code: 'future' });
});
