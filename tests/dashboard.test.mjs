import assert from 'node:assert/strict';
import { test } from 'node:test';

const load = () => import('../dist/unpacked/core/config.js');

test('v1 theme upgrades without losing revision or the default widgets', async () => {
  const { decodeConfig } = await load();
  const value = decodeConfig({ version: 1, revision: 8, theme: 'dark' });
  assert.equal(value.version, 3);
  assert.equal(value.revision, 8);
  assert.equal(value.theme, 'dark');
  assert.deepEqual(value.widgets.map(w => w.kind), ['clock', 'date', 'search', 'bookmarks']);
});

test('v2 dashboard upgrades without losing layout and rejects damaged new options', async () => {
  const { decodeConfig } = await load();
  const raw = { version: 2, revision: 12, theme: 'dark', accent: 'amber', spacing: 'compact',
    surface: 'glass', typeface: 'serif', locked: true, widgets: [] };
  const migrated = decodeConfig(raw);
  assert.deepEqual(migrated, { ...raw, version: 3, clockFormat: 'system', clockSeconds: false,
    clockSize: 'standard', dateFormat: 'long', alignment: 'center' });
  assert.throws(() => decodeConfig({ ...migrated, clockSeconds: 'true' }), { code: 'invalid' });
  assert.throws(() => decodeConfig({ ...migrated, alignment: 'outside' }), { code: 'invalid' });
});

test('layout and individual appearance changes merge without losing either', async () => {
  const { decodeConfig } = await load();
  const { mergeDashboard } = await import('../dist/unpacked/settings/dashboard-preferences.js');
  const base = decodeConfig(undefined);
  const draft = { ...base, theme: 'dark', clockFormat: '24' };
  const current = { ...base, revision: 4, spacing: 'compact', clockSeconds: true };
  const merged = mergeDashboard(base, draft, current);
  assert.equal(merged.theme, 'dark');
  assert.equal(merged.spacing, 'compact');
  assert.equal(merged.clockFormat, '24');
  assert.equal(merged.clockSeconds, true);
});

test('different edits to the same field conflict instead of replacing saved state', async () => {
  const { decodeConfig } = await load();
  const { mergeDashboard } = await import('../dist/unpacked/settings/dashboard-preferences.js');
  const base = decodeConfig(undefined);
  assert.throws(() => mergeDashboard(base, { ...base, theme: 'light' }, { ...base, theme: 'dark' }), { code: 'conflict' });
});

test('only HTTP and HTTPS bookmark URLs can reach the renderer', async () => {
  const { safeLink, decodeConfig } = await load();
  assert.equal(safeLink('https://EXAMPLE.com'), 'https://example.com/');
  for (const bad of ['javascript:alert(1)', 'data:text/html,test', 'https://me:pass@example.com', '//example.org']) {
    assert.equal(safeLink(bad), undefined);
  }
  const base = decodeConfig(undefined);
  const widgets = base.widgets.map(widget => widget.kind !== 'bookmarks' ? widget : {
    ...widget, links: [{ id: 'test', title: 'Bad', url: 'javascript:alert(1)' }],
  });
  assert.throws(() => decodeConfig({ ...base, widgets }), { code: 'invalid' });
});
