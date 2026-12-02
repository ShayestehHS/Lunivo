import { chromium, expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const extension = resolve('dist/unpacked');
const ready = page => expect(page.locator('html')).toHaveAttribute('data-storage', 'ready');
const theme = page => page.getByRole('combobox', { name: 'Theme' });
const rendered = (page, mode) => expect(page.locator('html')).toHaveCSS('color-scheme', mode);

async function withProfile(run) {
  const dir = await mkdtemp(`${tmpdir()}/lunivo-test-`);
  let context;
  const launch = async options => {
    await context?.close();
    context = await chromium.launchPersistentContext(dir, {
      executablePath: process.env.LUNIVO_CHROME,
      chromiumSandbox: true,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
      ...options,
    });
    return context;
  };
  try { await run(launch); } finally {
    try { await context?.close(); } finally { await rm(dir, { recursive: true, force: true }); }
  }
}

async function newTab(context) {
  const page = await context.newPage();
  await page.goto('chrome://newtab/');
  await expect(page).toHaveURL(/^chrome-extension:\/\/[a-p]{32}\/newtab\/index\.html$/);
  return page;
}

test('the unpacked override opens offline with no remote requests or worker', async ({}, info) => {
  await withProfile(async launch => {
    const context = await launch({ offline: true, colorScheme: 'dark', viewport: { width: 1440, height: 900 } });
    const external = [];
    context.on('request', request => { if (/^https?:/.test(request.url())) external.push(request.url()); });
    const errors = [];
    context.on('weberror', event => {
      if (event.page()?.url().startsWith('chrome-extension:')) errors.push(event.error().message);
    });
    context.on('console', message => {
      if (message.type() === 'error' && message.location().url.startsWith('chrome-extension:')) errors.push(message.text());
    });
    const page = await newTab(context);
    await expect(page.getByRole('heading', { name: 'Lunivo' })).toBeVisible();
    await ready(page);
    await rendered(page, 'dark');
    const cdp = await context.newCDPSession(page);
    const extensionOrigin = `chrome-extension://${new URL(page.url()).host}/`;
    expect((await cdp.send('Browser.getBrowserCommandLine')).arguments).not.toContain('--no-sandbox');
    expect((await cdp.send('Target.getTargets')).targetInfos.some(target => target.type === 'service_worker' && target.url.startsWith(extensionOrigin))).toBe(false);
    await expect.poll(() => page.evaluate(() => performance.getEntriesByName('first-contentful-paint').length)).toBe(1);
    const timings = await page.evaluate(() => {
      const startup = performance.getEntriesByName('lunivo:startup')[0];
      const ready = performance.getEntriesByName('lunivo:ready')[0];
      const measure = performance.getEntriesByName('lunivo:startup-to-ready')[0];
      return { startup: startup?.startTime, ready: ready?.startTime, duration: measure?.duration };
    });
    expect(timings.ready).toBeGreaterThan(timings.startup);
    expect(timings.duration).toBeCloseTo(timings.ready - timings.startup);
    expect(external).toEqual([]);
    expect(errors).toEqual([]);
    await page.screenshot({ path: info.outputPath('desktop-dark.png') });
  });
});

test('keyboard appearance choice updates both tabs and survives restart', async ({}, info) => {
  await withProfile(async launch => {
    const context = await launch({ offline: true, colorScheme: 'light', viewport: { width: 390, height: 640 } });
    const first = await newTab(context);
    const second = await newTab(context);
    await ready(first);
    await ready(second);
    await first.emulateMedia({ colorScheme: 'dark' });
    await rendered(first, 'dark');
    await first.emulateMedia({ colorScheme: 'light' });
    await rendered(first, 'light');
    await expect(first.locator('body')).toHaveJSProperty('scrollWidth', 390);
    await first.keyboard.press('Tab');
    await expect(theme(first)).toBeFocused();
    await first.keyboard.press('End');
    await first.keyboard.press('Enter');
    await rendered(second, 'dark');
    await theme(second).selectOption('light');
    await rendered(first, 'light');
    await first.screenshot({ path: info.outputPath('narrow-light.png') });
    const reopened = await newTab(await launch({ offline: true, colorScheme: 'dark' }));
    await ready(reopened);
    await rendered(reopened, 'light');
    await theme(reopened).selectOption('system');
    await rendered(reopened, 'dark');
  });
});

test('two tabs cannot overwrite a preference from the same revision', async () => {
  await withProfile(async launch => {
    const context = await launch();
    const [first, second] = await Promise.all([newTab(context), newTab(context)]);
    const write = (page, mode) => page.evaluate(async mode => {
      const store = await import(chrome.runtime.getURL('storage/preferences.js'));
      try { return (await store.saveTheme(mode, 0)).theme; } catch (error) { return error.code; }
    }, mode);
    const results = await Promise.all([write(first, 'light'), write(second, 'dark')]);
    expect(results.filter(result => result === 'conflict')).toHaveLength(1);
    const winner = results.find(result => result !== 'conflict');
    expect(['light', 'dark']).toContain(winner);
    await rendered(first, winner);
    await rendered(second, winner);
  });
});

test('damaged and future settings stay intact while new tabs remain usable', async () => {
  await withProfile(async launch => {
    const context = await launch({ colorScheme: 'light' });
    const page = await newTab(context);
    await ready(page);
    for (const config of [{ version: 1, revision: -1, theme: 'dark' }, { version: 2, revision: 4, theme: 'dark' }]) {
      await page.evaluate(config => chrome.storage.local.set({ preferences: config }), config);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Lunivo' })).toBeVisible();
      await expect(page.getByRole('status')).toContainText(config.version === 2 ? 'newer version' : 'could not be read');
      await expect(theme(page)).toBeDisabled();
      await rendered(page, 'light');
      expect(await page.evaluate(async () => (await chrome.storage.local.get('preferences')).preferences)).toEqual(config);
    }
  });
});
