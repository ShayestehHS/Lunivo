import { test, expect, chromium } from '@playwright/test';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';

const output = process.env.LUNIVO_FW_OUT || path.resolve('frameworks/dist');
for (const candidate of ['vanilla', 'svelte', 'solid', 'preact', 'lit', 'react']) {
  test(`${candidate}: offline dashboard and cross-tab settings`, async () => {
    const extension = path.resolve(output, candidate);
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lunivo-parity-'));
    const context = await chromium.launchPersistentContext(profile, {
      executablePath: process.env.LUNIVO_CHROME,
      headless: true,
      chromiumSandbox: true,
      ignoreDefaultArgs: ['--disable-extensions'],
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    try {
      await context.route(/^https?:\/\//, route => route.abort());
      const page = await context.newPage();
      const requests: string[] = [];
      page.on('request', request => requests.push(request.url()));
      await page.goto('chrome://newtab/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(/\d{2}:\d{2}/);
      expect(page.url()).toMatch(/^chrome-extension:\/\//);
      await expect(page.getByRole('navigation', { name: 'Starter links' }).getByRole('link')).toHaveCount(3);
      await expect(page.getByRole('link', { name: 'MDN' })).toHaveAttribute('href', 'https://developer.mozilla.org/');
      const bounds = await page.getByRole('navigation', { name: 'Starter links' }).boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.width).toBeGreaterThan(200);
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
      await page.screenshot({path: test.info().outputPath('dashboard.png')});
      expect(requests.some(url => /settings-.*\.js/.test(url))).toBe(false);
      expect(requests.filter(url => /^https?:/.test(url))).toEqual([]);
      await context.route('https://developer.mozilla.org/', route => route.fulfill({ status: 200, contentType: 'text/plain', body: 'offline fixture' }));
      const shortcut = await context.newPage();
      await shortcut.goto(page.url());
      await shortcut.getByRole('link', { name: 'MDN' }).click();
      await expect(shortcut.locator('body')).toHaveText('offline fixture');
      await shortcut.close();
      const bg = await page.locator('body').evaluate(el => getComputedStyle(el).backgroundImage);
      expect(bg).toContain('wallpaper');
      const second = await context.newPage();
      await second.goto('chrome://newtab/');
      await page.getByRole('button', { name: 'Settings' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(requests.some(url => /settings-.*\.js/.test(url))).toBe(true);
      await page.getByLabel('Theme').selectOption('dark');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(second.locator('html')).toHaveAttribute('data-theme', 'light');
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      await expect(second.locator('html')).toHaveAttribute('data-theme', 'light');
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByLabel('Theme').selectOption('dark');
      await page.getByRole('button', { name: 'Apply' }).click();
      await expect(second.locator('html')).toHaveAttribute('data-theme', 'dark');
      await page.evaluate(() => localStorage.setItem('links', JSON.stringify(Array.from({length: 500}, (_, i) => [`Link ${i}`, `https://example.invalid/${i}`]))));
      await page.reload();
      await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(500);
    } finally { await context.close(); await fs.rm(profile, { recursive: true, force: true }); }
  });
}
