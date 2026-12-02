import { chromium, expect, test } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const extension = resolve('dist/unpacked');
const ready = page => expect(page.locator('html')).toHaveAttribute('data-storage', 'ready');
const theme = page => page.getByRole('combobox', { name: 'Theme' });
const rendered = (page, mode) => expect(page.locator('html')).toHaveCSS('color-scheme', mode);
const settings = page => page.getByRole('button', { name: 'Settings', exact: true });
const apply = page => page.getByRole('button', { name: 'Apply', exact: true });
const disclosure = (page, name) => page.getByRole('complementary').locator('.editor-section > summary').filter({ hasText: new RegExp(`^${name}$`) });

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
    const startupModules = [];
    context.on('request', request => { if (request.url().includes('/settings/')) startupModules.push(request.url()); });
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
    const cover = page.locator('#default-cover img');
    await expect.poll(() => cover.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
    await expect(page.getByRole('region', { name: 'Clock' }).locator('time')).not.toBeEmpty();
    await expect(page.getByRole('region', { name: 'Date' }).locator('time')).not.toBeEmpty();
    await expect(page.getByRole('link', { name: 'Wikipedia' })).toBeVisible();
    const cdp = await context.newCDPSession(page);
    const extensionOrigin = `chrome-extension://${new URL(page.url()).host}/`;
    const scripts = [];
    cdp.on('Debugger.scriptParsed', event => scripts.push(event.url));
    await cdp.send('Debugger.enable');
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
    expect(startupModules).toEqual([]);
    expect(scripts.some(url => url.includes('/settings/'))).toBe(false);
    expect(await page.evaluate(() => chrome.permissions.contains({ permissions: ['bookmarks'] }))).toBe(false);
    expect(errors).toEqual([]);
    await page.screenshot({ path: info.outputPath('desktop-dark.png') });
    await settings(page).click();
    await expect(theme(page)).toBeVisible();
    await expect.poll(() => scripts.some(url => url === `${extensionOrigin}settings/editor.js`)).toBe(true);
    expect(startupModules).toContain(`${extensionOrigin}settings/editor.css`);
  });
});

test('default clock and date read as one group above the utility widgets', async ({}, info) => {
  await withProfile(async launch => {
    const page = await newTab(await launch({ offline: true, colorScheme: 'dark', viewport: { width: 1440, height: 900 } }));
    await ready(page);
    const clock = await page.getByRole('region', { name: 'Clock' }).locator('time').boundingBox();
    const date = await page.getByRole('region', { name: 'Date' }).locator('time').boundingBox();
    const search = await page.getByRole('searchbox').boundingBox();
    const searchForm = await page.getByRole('search').boundingBox();
    expect(clock.y).toBeLessThan(216);
    expect(Math.abs(searchForm.x + searchForm.width / 2 - 720)).toBeLessThan(2);
    expect(date.y - clock.y - clock.height).toBeLessThan(12);
    expect(date.y - clock.y - clock.height).toBeLessThan(search.y - date.y - date.height);
    await page.screenshot({ path: info.outputPath('desktop-dashboard.png') });
    await settings(page).click();
    const appearance = await page.getByRole('heading', { name: 'Appearance' }).boundingBox();
    const applyBox = await apply(page).boundingBox();
    expect(appearance.y + appearance.height).toBeLessThan(applyBox.y);
    await page.screenshot({ path: info.outputPath('desktop-settings.png'), animations: 'disabled' });
    await disclosure(page, 'Widgets').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Add widget' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Widget type' }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('desktop-widgets.png'), animations: 'disabled' });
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
    await settings(first).focus();
    await first.keyboard.press('Enter');
    await expect(theme(first)).toBeVisible();
    await expect(theme(first)).toHaveValue('system');
    await theme(first).focus();
    await first.keyboard.press('End');
    await first.keyboard.press('Enter');
    await rendered(first, 'dark');
    await rendered(second, 'light');
    await first.getByRole('button', { name: 'Cancel' }).click();
    await rendered(first, 'light');
    expect(await theme(first).count()).toBe(0);
    await settings(first).click();
    await theme(first).selectOption('dark');
    await rendered(first, 'dark');
    await apply(first).click();
    await expect(settings(first)).toHaveAttribute('aria-expanded', 'false');
    await rendered(first, 'dark');
    await rendered(second, 'dark');
    await settings(second).click();
    await theme(second).selectOption('light');
    await second.screenshot({ path: info.outputPath('narrow-editor.png'), animations: 'disabled' });
    await apply(second).click();
    await rendered(first, 'light');
    await first.screenshot({ path: info.outputPath('narrow-light.png') });
    const reopened = await newTab(await launch({ offline: true, colorScheme: 'dark' }));
    await ready(reopened);
    await rendered(reopened, 'light');
    await settings(reopened).click();
    await theme(reopened).selectOption('system');
    await rendered(reopened, 'dark');
    await apply(reopened).click();
  });
});

test('collapsed settings reopen invalid fields before saving', async ({}, info) => {
  await withProfile(async launch => {
    const page = await newTab(await launch({ colorScheme: 'light', reducedMotion: 'reduce', viewport: { width: 320, height: 640 } }));
    await ready(page);
    await settings(page).click();
    const drawer = page.getByRole('complementary', { name: 'Dashboard settings' });
    await expect(drawer.getByRole('heading', { name: 'Dashboard settings' })).toBeFocused();
    await expect(theme(page)).toBeVisible();
    await expect(drawer.getByRole('switch', { name: 'Show seconds' })).toBeVisible();
    expect(await drawer.evaluate(node => node.getAnimations().length)).toBe(0);
    await drawer.getByRole('radio', { name: 'Sky' }).check();
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'sky');
    await expect(drawer.getByRole('button', { name: 'Add widget' })).toBeHidden();
    await disclosure(page, 'Widgets').focus();
    await page.keyboard.press('Enter');
    await expect(drawer.getByRole('button', { name: 'Add widget' })).toBeVisible();
    await drawer.locator('summary').filter({ hasText: /^Clock$/ }).click();
    const title = drawer.getByRole('textbox', { name: 'Widget title' });
    await title.fill('');
    await disclosure(page, 'Widgets').click();
    await expect(title).toBeHidden();
    await disclosure(page, 'Backup').click();
    await apply(page).click();
    await expect(title).toBeFocused();
    await title.fill('Local clock');
    await theme(page).scrollIntoViewIfNeeded();
    await expect(drawer.getByRole('radio', { name: 'Sky' })).toBeChecked();
    expect(await drawer.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
    expect(await drawer.locator('.editor-body').evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
    await page.screenshot({ path: info.outputPath('narrow-settings.png') });
    await drawer.getByRole('button', { name: 'Close settings' }).click();
    await expect(settings(page)).toBeFocused();
    await expect(page.locator('html')).not.toHaveAttribute('data-accent', 'sky');
  });
});

test('clock, date and alignment preview locally and persist after Apply', async () => {
  await withProfile(async launch => {
    const context = await launch({ locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
    const [page, other] = await Promise.all([newTab(context), newTab(context)]);
    await page.clock.setFixedTime(new Date('2026-07-14T23:17:26Z'));
    const clock = page.getByRole('region', { name: 'Clock' }).locator('time');
    const date = page.getByRole('region', { name: 'Date' }).locator('time');
    const initialSize = parseFloat(await clock.evaluate(node => getComputedStyle(node).fontSize));
    await settings(page).click();
    await page.getByRole('combobox', { name: 'Clock format' }).selectOption('24');
    await page.getByRole('switch', { name: 'Show seconds' }).check();
    await page.getByRole('combobox', { name: 'Clock size' }).selectOption('large');
    await page.getByRole('combobox', { name: 'Date format' }).selectOption('numeric');
    await page.getByRole('combobox', { name: 'Dashboard alignment' }).selectOption('right');
    await expect(clock).toHaveText('23:17:26');
    await expect(date).toHaveText('7/14/26');
    expect(parseFloat(await clock.evaluate(node => getComputedStyle(node).fontSize))).toBeGreaterThan(initialSize);
    await expect(clock).toHaveCSS('text-align', 'end');
    await expect(other.getByRole('region', { name: 'Clock' })).toHaveCSS('text-align', 'center');
    await apply(page).click();
    await expect(other.getByRole('region', { name: 'Clock' })).toHaveCSS('text-align', 'end');
    await page.reload();
    await expect(clock).toHaveText('23:17:26');
    await expect(date).toHaveText('7/14/26');
    await expect(clock).toHaveCSS('text-align', 'end');
  });
});

test('a stale draft retains its preview after a conflict; disjoint edits are preserved', async () => {
  await withProfile(async launch => {
    const context = await launch();
    const [first, second] = await Promise.all([newTab(context), newTab(context)]);
    await settings(first).click();
    await settings(second).click();
    await theme(first).selectOption('dark');
    await second.getByRole('combobox', { name: 'Spacing' }).selectOption('compact');
    await apply(first).click();
    await apply(second).click();
    await rendered(second, 'dark');
    await expect(first.locator('html')).toHaveAttribute('data-spacing', 'compact');

    await settings(first).click();
    await settings(second).click();
    await theme(first).selectOption('light');
    await theme(second).selectOption('system');
    await apply(first).click();
    await apply(second).click();
    await expect(second.getByRole('complementary').getByRole('status')).toContainText('Changed in another tab: theme');
    await expect(theme(second)).toHaveValue('system');
    await second.keyboard.press('Escape');
    await expect(theme(second)).toHaveCount(0);
    await rendered(second, 'light');
  });
});

test('damaged and future settings stay intact while new tabs remain usable', async () => {
  await withProfile(async launch => {
    const context = await launch({ colorScheme: 'light' });
    const page = await newTab(context);
    await ready(page);
    for (const config of [{ version: 1, revision: -1, theme: 'dark' }, { version: 4, revision: 4, theme: 'dark' }]) {
      await page.evaluate(config => chrome.storage.local.set({ preferences: config }), config);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Lunivo' })).toBeVisible();
      await expect(page.getByRole('status')).toContainText(config.version === 4 ? 'newer version' : 'could not be read');
      await expect(settings(page)).toBeDisabled();
      await rendered(page, 'light');
      expect(await page.evaluate(async () => (await chrome.storage.local.get('preferences')).preferences)).toEqual(config);
    }
  });
});

test('dashboard layout and bookmark edits persist; search navigates only on submit', async () => {
  await withProfile(async launch => {
    const context = await launch({ viewport: { width: 1280, height: 900 } });
    const page = await newTab(context);
    await settings(page).click();
    const editor = page.getByRole('complementary');
    await disclosure(page, 'Widgets').click();
    await editor.getByRole('combobox', { name: 'Widget type' }).selectOption('date');
    await editor.getByRole('button', { name: 'Add widget' }).click();
    const newDate = editor.locator('.editor-list > li > details[open]');
    await newDate.getByRole('textbox', { name: 'Widget title' }).fill('Another date');
    await newDate.getByRole('combobox', { name: 'Width' }).selectOption('wide');
    await newDate.getByRole('button', { name: /move .* up/i }).click();
    await expect(page.getByRole('region', { name: 'Another date' })).toHaveAttribute('data-width', 'wide');
    await editor.locator('summary').filter({ hasText: /^Bookmarks$/ }).click();
    await editor.getByRole('textbox', { name: 'New bookmark title' }).fill('Example notes');
    await editor.getByRole('textbox', { name: 'New bookmark URL' }).fill('https://example.test/notes');
    await editor.getByRole('button', { name: 'Add bookmark', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Example notes' })).toHaveAttribute('href', 'https://example.test/notes');
    await apply(page).click();
    await expect(editor).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('region', { name: 'Another date', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Example notes' })).toBeVisible();
    await context.route('https://www.google.com/search?*', route => route.fulfill({ body: 'Search destination' }));
    await page.getByRole('searchbox').fill('offline & safe');
    await expect(page).toHaveURL(/^chrome-extension:/);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page).toHaveURL('https://www.google.com/search?q=offline+%26+safe');
  });
});

test('drag, lock and backup preserve widget order across editing and reload', async () => {
  await withProfile(async launch => {
    const page = await newTab(await launch({ viewport: { width: 1280, height: 900 } }));
    await settings(page).click();
    const editor = page.getByRole('complementary');
    await disclosure(page, 'Widgets').click();
    const rows = editor.locator('ol.editor-list').first().locator(':scope > li');
    const order = () => page.locator('#dashboard > section').evaluateAll(nodes => nodes.map(node => node.dataset.widget));
    const reordered = ['date', 'clock', 'search', 'bookmarks'];
    await rows.nth(1).locator('.handle').dragTo(rows.first().locator('summary'));
    await expect.poll(order).toEqual(reordered);
    await editor.getByRole('combobox', { name: 'Layout', exact: true }).selectOption('locked');
    await rows.nth(1).locator('summary').click();
    await editor.getByRole('textbox', { name: 'Widget title' }).fill('My clock');
    await expect(editor.getByRole('combobox', { name: 'Width', exact: true })).toBeDisabled();
    await disclosure(page, 'Backup').click();
    const download = page.waitForEvent('download');
    await editor.getByRole('button', { name: 'Export dashboard' }).click();
    const backup = await readFile(await (await download).path());
    await editor.getByRole('button', { name: 'Reset draft to defaults' }).click();
    await expect.poll(order).toEqual(['clock', 'date', 'search', 'bookmarks']);
    await editor.getByLabel('Import dashboard').setInputFiles({ name: 'dashboard.json', mimeType: 'application/json', buffer: backup });
    await expect(page.getByRole('region', { name: 'My clock' })).toBeVisible();
    await expect.poll(order).toEqual(reordered);
    await apply(page).click();
    await expect(editor).toHaveCount(0);
    await page.reload();
    await expect.poll(order).toEqual(reordered);
  });
});

test('local wallpaper import, deduplication, collection rotation and offline restart', async ({}, info) => {
  await withProfile(async launch => {
    let context = await launch({ offline: true, viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' });
    const page = await newTab(context);
    const observer = await newTab(context);
    await page.bringToFront();
    const wall = tab => tab.locator('body');
    const open = async tab => {
      await tab.getByRole('button', { name: 'Wallpapers', exact: true }).click({ timeout: 5000 });
      return tab.getByRole('dialog', { name: 'Wallpapers' });
    };
    const dialog = await open(page);
    const png = async (name, color) => {
      const base64 = await page.evaluate(color => {
        const canvas = document.createElement('canvas');
        canvas.width = 96; canvas.height = 64;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = color; ctx.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/png').split(',')[1];
      }, color);
      return { name, mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
    };
    const first = await png('Harbor.png', '#174c58');
    const second = await png('Dunes.png', '#af8b5a');
    await dialog.getByLabel('Choose images', { exact: true }).setInputFiles([first, second, { ...first, name: 'Copy.png' }]);
    await expect(dialog.getByRole('status')).toContainText('2 added, 1 duplicates');
    await expect(dialog.getByRole('article')).toHaveCount(2);
    const harbor = dialog.getByRole('article').filter({ hasText: 'Harbor.png' });
    const dunes = dialog.getByRole('article').filter({ hasText: 'Dunes.png' });
    await harbor.getByRole('button', { name: 'Set wallpaper' }).click();
    await expect(wall(observer)).toHaveAttribute('data-wallpaper', /^[0-9a-f]{64}$/);
    const selected = await wall(observer).getAttribute('data-wallpaper');
    await dialog.getByLabel('Collection name').fill('Landscapes');
    await dialog.getByRole('button', { name: 'Create collection' }).click();
    await dunes.getByText('Image options', { exact: true }).click();
    await dunes.getByRole('checkbox', { name: 'Landscapes', exact: true }).check();
    await expect(dialog.getByRole('status')).toHaveText('Collection updated.');
    await dialog.getByLabel('Filter wallpapers').selectOption({ label: 'Landscapes' });
    await expect(dialog.getByRole('article')).toHaveCount(1);
    await dialog.getByText('Rotation and appearance', { exact: true }).click();
    await dialog.getByLabel('Rotation source').selectOption('collections');
    await dialog.getByRole('checkbox', { name: 'Landscapes', exact: true }).check();
    await dialog.getByRole('button', { name: 'Save rotation' }).click();
    await expect(dialog.getByRole('status')).toHaveText('Rotation saved.');
    await dialog.getByText('Rotation and appearance', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Next wallpaper' }).click();
    await expect(wall(observer)).not.toHaveAttribute('data-wallpaper', selected);
    await expect(wall(observer)).toHaveAttribute('data-wallpaper', /^[0-9a-f]{64}$/);
    const rotated = await wall(observer).getAttribute('data-wallpaper');
    await page.screenshot({ path: info.outputPath('wallpaper-library.png') });
    const heavy = await png('Large.png', '#ff00ff');
    context = await launch({ offline: true, viewport: { width: 800, height: 600 }, reducedMotion: 'reduce' });
    const resumed = await newTab(context);
    await expect(wall(resumed)).toHaveAttribute('data-wallpaper', rotated);
    await expect.poll(() => resumed.locator('#wallpaper img').evaluate(image => image.naturalWidth)).toBe(96);
    await resumed.screenshot({ path: info.outputPath('wallpaper-offline.png') });
    const resumedLibrary = await open(resumed);
    const card = resumedLibrary.getByRole('article').filter({ hasText: 'Dunes.png' });
    await card.getByText('Image options', { exact: true }).click();
    const download = resumed.waitForEvent('download');
    await card.getByRole('button', { name: 'Download original' }).click();
    expect(await readFile(await (await download).path())).toEqual(second.buffer);
    await resumedLibrary.getByText('Wallpaper backup', { exact: true }).click();
    const backupDownload = resumed.waitForEvent('download');
    await resumedLibrary.getByRole('button', { name: 'Download wallpaper archive' }).click();
    const archive = await readFile(await (await backupDownload).path());
    resumed.once('dialog', confirmation => confirmation.dismiss());
    await card.getByRole('button', { name: 'Delete image' }).click();
    await expect(card).toBeVisible();
    resumed.once('dialog', confirmation => confirmation.accept());
    await card.getByRole('button', { name: 'Delete image' }).click();
    await expect(card).toHaveCount(0);
    await expect(wall(resumed)).not.toHaveAttribute('data-wallpaper', rotated);
    await resumedLibrary.getByText('Wallpaper backup', { exact: true }).click();
    resumed.once('dialog', confirmation => confirmation.accept());
    await resumedLibrary.getByLabel('Restore wallpaper archive').setInputFiles({ name: 'library.lunivo', mimeType: 'application/octet-stream', buffer: archive });
    await expect(resumedLibrary.getByRole('status')).toHaveText('Wallpaper library restored.');
    await expect(wall(resumed)).toHaveAttribute('data-wallpaper', rotated);
    await resumedLibrary.getByLabel('Filter wallpapers').selectOption({ label: 'Landscapes' });
    await expect(card).toBeVisible();
    await expect(resumedLibrary.getByRole('article')).toHaveCount(1);
    await resumedLibrary.getByLabel('Library limit (MiB)').fill('1');
    await resumedLibrary.getByRole('button', { name: 'Save limit' }).click();
    await expect(resumedLibrary.getByRole('status')).toHaveText('Library limit saved.');
    await resumedLibrary.getByLabel('Choose images', { exact: true }).setInputFiles({ ...heavy, buffer: Buffer.concat([heavy.buffer, Buffer.alloc(1024 * 1024)]) });
    await expect(resumedLibrary.getByRole('status')).toContainText('Library limit reached');
    await resumedLibrary.getByLabel('Filter wallpapers').selectOption('all');
    await expect(resumedLibrary.getByRole('article')).toHaveCount(2);
    await resumedLibrary.getByText('Rotation and appearance', { exact: true }).click();
    await resumedLibrary.getByLabel('Rotate').selectOption('new-tab');
    await resumedLibrary.getByLabel('Rotation source').selectOption('library');
    await resumedLibrary.getByLabel('Playback order').selectOption('sequential');
    await resumedLibrary.getByLabel('Update already open tabs automatically').uncheck();
    await resumedLibrary.getByRole('button', { name: 'Save rotation' }).click();
    await expect(resumedLibrary.getByRole('status')).toHaveText('Rotation saved.');
    const newTabRotation = await newTab(context);
    await expect(wall(newTabRotation)).toHaveAttribute('data-wallpaper', selected);
    await expect(wall(resumed)).toHaveAttribute('data-wallpaper', rotated);
    await resumed.bringToFront();
    await resumedLibrary.getByText('Rotation and appearance', { exact: true }).click();
    await resumedLibrary.getByLabel('Rotate').selectOption('startup');
    await resumed.evaluate(() => {
      const status = document.querySelector('.wallpaper-library [role="status"]');
      window.rotationStatusOnSubmit = new Promise(resolve => {
        document.addEventListener('submit', () => resolve(status.textContent), { once: true });
      });
    });
    await resumedLibrary.getByRole('button', { name: 'Save rotation' }).click();
    expect(await resumed.evaluate(() => window.rotationStatusOnSubmit)).not.toBe('Rotation saved.');
    await expect(resumedLibrary.getByRole('status')).toHaveText('Rotation saved.');
    context = await launch({ offline: true });
    const firstAtStartup = await newTab(context);
    await expect(wall(firstAtStartup)).toHaveAttribute('data-wallpaper', rotated);
    const secondAtStartup = await newTab(context);
    await expect(wall(secondAtStartup)).toHaveAttribute('data-wallpaper', rotated);
    await expect(secondAtStartup.locator('#default-cover')).toBeHidden();
    const startupLibrary = await open(secondAtStartup);
    await startupLibrary.getByText('Rotation and appearance', { exact: true }).click();
    await startupLibrary.getByRole('button', { name: 'Use default wallpaper' }).click();
    await expect(startupLibrary.getByRole('status')).toHaveText('Default wallpaper selected.');
    await startupLibrary.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(secondAtStartup.locator('#default-cover')).toBeVisible();
  });
});
