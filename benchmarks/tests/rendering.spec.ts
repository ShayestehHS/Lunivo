import { test, expect, chromium } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const root = path.resolve(__dirname, '../rendering');
const tmp = '/dev/shm/lunivo-glass.ajDZmZ';
const driver = process.env.LUNIVO_DRIVER || readFileSync(path.resolve(__dirname, '../../.superpowers/sdd/phase-0/driver-path'), 'utf8').trim();
const output = path.resolve(__dirname, '../reports/phase0-functional/glass');
const modes = ['off', 'css', 'backdrop', 'svg', 'precomputed', 'canvas', 'webgl'];
let server: Server;
type FixtureWindow = Window & { glassFixture: { draws: number; context: WebGLRenderingContext }; frameRequests: number; loseContext: WEBGL_lose_context };
let base: string;

test.beforeAll(async () => {
  await mkdir(tmp, { recursive: true }); await mkdir(output, { recursive: true });
  execFileSync('python3', [path.join(root, 'prepare_assets.py'), path.join(driver, 'images'), tmp]);
  server = createServer(async (req, res) => {
    const name = new URL(req.url!, 'http://localhost').pathname;
    const files: Record<string, string> = { '/': path.join(root, 'index.html'), '/scene.js': path.join(root, 'scene.js'), '/scene.css': path.join(root, 'scene.css') };
    for (const size of ['hd', '4k']) { files[`/images/${size}.png`] = path.join(driver, 'images', `${size}.png`); files[`/images/${size}-blur.png`] = path.join(tmp, `${size}-blur.png`); }
    try { const file = files[name]; if (!file) { res.writeHead(404).end(); return; } const data = await readFile(file); res.writeHead(200, { 'Content-Type': file.endsWith('.png') ? 'image/png' : file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html' }); res.end(data); } catch { res.writeHead(500).end(); }
  });
  const listening = Promise.withResolvers<void>(); server.listen(0, '127.0.0.1', listening.resolve); await listening.promise;
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.afterAll(async () => { const closed = Promise.withResolvers<void>(); server.close(() => closed.resolve()); await closed.promise; });

test('all alternatives render, respond to events and settle at HD and 4K', async () => {
  test.setTimeout(180000);
  const profile = await mkdtemp(path.join(tmp, 'profile-'));
  const context = await chromium.launchPersistentContext(profile, { executablePath: process.env.LUNIVO_CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome`, headless: true, chromiumSandbox: true, args: ['--enable-unsafe-swiftshader'] });
  try {
    await context.addInitScript(() => { const w = window as FixtureWindow; w.frameRequests = 0; const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = callback => { w.frameRequests++; return raf(callback); }; });
    const page = await context.newPage();
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    for (const [asset, width, height] of [['hd',1920,1080], ['4k',3840,2160]] as const) {
      await page.setViewportSize({ width, height }); await page.goto(`${base}/?asset=${asset}`); await expect(page.locator('.surface')).toHaveCount(1);
      for (const effect of modes) {
        await page.locator('#mode').selectOption(effect); await expect(page.locator('#status')).toHaveText(effect);
        for (const n of ['1','8']) {
          await page.locator('#count').selectOption(n); await expect(page.locator('.surface')).toHaveCount(Number(n));
          await page.screenshot({path: path.join(output, `${asset}-${effect}-${n}.png`), animations:'disabled'});
        }
      }
      expect(await page.locator('canvas#shared').count()).toBe(1);
      expect(await page.locator('.surface canvas').count()).toBe(0);
      const before = await page.locator('.surface span').first().textContent();
      await page.locator('#next').click(); expect(await page.locator('.surface span').first().textContent()).not.toBe(before);
      await page.locator('#previous').click(); expect(await page.locator('.surface span').first().textContent()).toBe(before);
      await page.locator('#wallpaper').click(); await expect(page.locator('#scene')).toHaveCSS('background-blend-mode', 'screen');
      await page.screenshot({path: path.join(output, `${asset}-webgl-light.png`)});
      for (const effect of ['css', 'canvas', 'webgl']) {
        await page.locator('#mode').selectOption(effect);
        for (const progress of ['0', '50', '100']) {
          await page.locator('#reveal').fill(progress);
          await expect(page.locator('.surface').last()).toHaveCSS('clip-path', progress === '100' ? 'none' : 'inset(0px 100% 0px 0px)');
          await page.screenshot({path: path.join(output, `${asset}-reveal-${effect}-${progress}.png`)});
        }
      }
      await page.setViewportSize({width: width - 100, height: height - 100});
      await page.locator('#reveal').fill('50'); await expect(page.locator('.surface').last()).toHaveCSS('clip-path', 'inset(0px 100% 0px 0px)');
      await page.locator('#wallpaper').click();
      const draws = await page.evaluate(() => (window as FixtureWindow).glassFixture.draws); await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as FixtureWindow).glassFixture.draws)).toBe(draws);
      const frames = await page.evaluate(() => (window as FixtureWindow).frameRequests); await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as FixtureWindow).frameRequests)).toBe(frames);
      const beforeVisibility = await page.evaluate(() => (window as FixtureWindow).glassFixture.draws);
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
      expect(await page.evaluate(() => (window as FixtureWindow).glassFixture.draws)).toBe(beforeVisibility);
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange')); });
      expect(await page.evaluate(() => (window as FixtureWindow).glassFixture.draws)).toBe(beforeVisibility + 1);
      await expect(page.locator('#status')).toHaveText('webgl');
    }
    expect(errors).toEqual([]);
  } finally { await context.close(); await rm(profile, {recursive:true, force:true}); }
});

test('fallbacks, context loss and reduced motion', async () => {
  const profile = await mkdtemp(path.join(tmp, 'profile-'));
  const context = await chromium.launchPersistentContext(profile, { executablePath: process.env.LUNIVO_CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome`, headless: true, chromiumSandbox: true, reducedMotion: 'reduce', args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await context.newPage(); await page.goto(base); await expect(page.locator('.surface')).toHaveCount(1);
    await page.evaluate(() => { const supports = CSS.supports.bind(CSS); CSS.supports = ((property: string, value: string) => property === 'backdrop-filter' || property === 'filter' ? false : supports(property, value)) as typeof CSS.supports; });
    for (const effect of ['backdrop', 'svg']) { await page.locator('#mode').selectOption(effect); await expect(page.locator('#status')).toHaveText(`${effect} → css`); }
    await page.locator('#mode').selectOption('webgl'); await expect(page.locator('#status')).toHaveText('webgl');
    const supported = await page.evaluate(() => { const w = window as FixtureWindow; const ext = w.glassFixture.context.getExtension('WEBGL_lose_context'); if (!ext) return false; w.loseContext = ext; ext.loseContext(); return true; });
    expect(supported).toBe(true); await expect(page.locator('#status')).toHaveText('webgl → css');
    await page.evaluate(() => (window as FixtureWindow).loseContext.restoreContext());
    await expect(page.locator('#status')).toHaveText('webgl');
    const draws = await page.evaluate(() => (window as FixtureWindow).glassFixture.draws); await page.waitForTimeout(300); expect(await page.evaluate(() => (window as FixtureWindow).glassFixture.draws)).toBe(draws);
  } finally { await context.close(); await rm(profile, {recursive:true, force:true}); }
});
