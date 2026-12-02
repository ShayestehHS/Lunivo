import { chromium } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const extension = resolve('dist/unpacked');
const profile = await mkdtemp(join(tmpdir(), 'lunivo-dev-'));
let browser;
try {
  browser = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.LUNIVO_CHROME,
    chromiumSandbox: true,
    headless: false,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  const closed = new Promise(resolve => browser.once('close', resolve));
  await browser.pages()[0].goto('chrome://newtab/');
  await closed;
} finally {
  try { await browser?.close(); } finally { await rm(profile, { recursive: true, force: true }); }
}
