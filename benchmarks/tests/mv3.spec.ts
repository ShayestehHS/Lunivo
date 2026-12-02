import { chromium, expect, test, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const extension = resolve(__dirname, '../mv3');
const executablePath = process.env.T5_CHROME ?? `${homedir()}/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome`;
const chromeVersion = 'Chrome/149.0.7827.55';
const asset = 'T5 synthetic bytes';

type TimelineEntry = { event: string; [key: string]: unknown };
const timeline = (page: Page) => page.evaluate(() => (window as Window & { t5Timeline: TimelineEntry[] }).t5Timeline);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dashboard = (page: Page) => page.getByRole('main');
async function record(info: TestInfo, detail: object) {
  await info.attach('mv3-record', { body: JSON.stringify(detail, null, 2), contentType: 'application/json' });
}

async function launch(profile: string, headed = false) {
  return chromium.launchPersistentContext(profile, {
    executablePath, chromiumSandbox: true, headless: !headed,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
}
async function profile(run: (dir: string) => Promise<void>) {
  const dir = await mkdtemp('/dev/shm/lunivo-t5-profile.');
  try { await run(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}
async function newTab(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto('chrome://newtab/');
  await expect(page).toHaveURL(/^chrome-extension:\/\/[a-p]{32}\/index\.html$/);
  return page;
}
function watchRequests(context: BrowserContext) {
  const requests: string[] = [];
  context.on('request', request => requests.push(request.url()));
  return requests;
}
function external(requests: string[]) {
  return requests.filter(url => /^https?:/.test(url));
}

async function inspectWorker(page: Page) {
  const session = await page.context().newCDPSession(page);
  const product = (await session.send('Browser.getVersion')).product;
  expect(product).toBe(chromeVersion);
  const { arguments: args } = await session.send('Browser.getBrowserCommandLine');
  expect(args).not.toContain('--no-sandbox');
  const workers = async () => (await session.send('Target.getTargets')).targetInfos.filter(
    target => target.type === 'service_worker' && /^chrome-extension:\/\/.*\/worker\.js$/.test(target.url),
  ).map(target => target.targetId);
  return {
    product, workers,
    async stop() {
      await session.send('ServiceWorker.enable');
      await session.send('ServiceWorker.stopAllWorkers');
      await expect.poll(workers).toEqual([]);
    },
  };
}

async function fixture(hold: number, run: (server: {
  origin: string; requests: string[]; transfers: string[];
}) => Promise<void>, body = asset) {
  const requests: string[] = [];
  const transfers: string[] = [];
  let downloads = 0;
  const server = createServer((request, response: ServerResponse) => {
    const path = request.url!;
    requests.push(path);
    response.setHeader('Access-Control-Allow-Origin', '*');
    if (path === '/asset') {
      const attempt = ++downloads;
      response.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      response.write(body.slice(0, 3));
      transfers.push(`chunk:${attempt}`);
      if (attempt <= hold) {
        response.once('close', () => transfers.push(`aborted:${attempt}`));
        return;
      }
      response.end(body.slice(3));
      transfers.push(`ended:${attempt}`);
    } else if (path === '/catalog') response.end('Fixture catalog');
    else if (path === '/widget') response.end('Fixture widget');
    else if (path === '/remote.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' });
      response.end('window.externalScriptRan = true');
    } else {
      response.writeHead(404).end();
    }
  });
  const listening = Promise.withResolvers<void>();
  server.once('error', listening.reject);
  server.listen(0, '127.0.0.1', listening.resolve);
  await listening.promise;
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No loopback address');
  try { await run({ origin: `http://127.0.0.1:${address.port}`, requests, transfers }); }
  finally {
    server.closeAllConnections();
    const closed = Promise.withResolvers<void>();
    server.close(error => error ? closed.reject(error) : closed.resolve());
    await closed.promise;
  }
}

async function openProvider(page: Page, origin: string) {
  await button(page, 'Open provider').click();
  await page.getByLabel('Import JSON').fill(JSON.stringify({ origin, widget: true, prefetch: true }));
  await button(page, 'Import settings').click();
  await expect(page.locator('#provider-status')).toHaveText('Imported; external access inactive');
}

// Native permission dialogs are browser UI. This Chrome focuses Deny by default.
async function permissionPrompt(page: Page, name: string, action: 'deny' | 'allow', result: string) {
  await page.bringToFront();
  const status = page.locator(name === 'Use Chrome bookmarks' ? '#bookmark-status' : '#provider-status');
  await button(page, name).click();
  // The dialog has no page/CDP ready signal; the renderer keeps focus while it opens.
  await exec('xdotool', ['sleep', '0.75', 'key', ...(action === 'allow' ? ['Shift+Tab', 'Return'] : ['Escape'])]);
  await expect(status).toHaveText(result);
}

async function jobs(page: Page) {
  return page.evaluate(async () => {
    if (!(await indexedDB.databases()).some(db => db.name === 't5-queue')) return [];
    const opened = Promise.withResolvers<IDBDatabase>();
    const request = indexedDB.open('t5-queue', 1);
    request.onsuccess = () => opened.resolve(request.result);
    request.onerror = () => opened.reject(request.error);
    const db = await opened.promise;
    try {
      const read = Promise.withResolvers<{ state: string; attempts: number; asset?: Blob; error?: string }[]>();
      const request = db.transaction('jobs').objectStore('jobs').getAll();
      request.onsuccess = () => read.resolve(request.result);
      request.onerror = () => read.reject(request.error);
      return await Promise.all((await read.promise).map(async ({ state, attempts, asset, error }) => ({
        state, attempts, ...(asset ? { bytes: await asset.text() } : {}), ...(error ? { error } : {}),
      })));
    } finally { db.close(); }
  });
}

// One disposable profile per scenario; native browser UI needs a single worker on its X display.
test('offline new tab renders locally with its MV3 worker stopped', async ({}, info) => profile(async dir => {
  const context = await launch(dir);
  try {
    const requests = watchRequests(context);
    const control = await newTab(context);
    const worker = await inspectWorker(control);
    await control.evaluate(() => chrome.runtime.sendMessage({ action: 'resume' }));
    const running = await worker.workers();
    expect(running).toHaveLength(1);
    // Applying context offline after stopping the worker can wait on its stale CDP session.
    await context.setOffline(true);
    await worker.stop();
    requests.length = 0;
    const page = await newTab(context);
    await expect(page.getByRole('heading', { name: 'Local dashboard' })).toBeVisible();
    await expect(page.locator('#clock')).toHaveText(/^\d{2}:\d{2}$/);
    await expect(page.getByRole('link', { name: 'Bundled MDN' })).toBeVisible();
    await expect(dashboard(page)).toHaveCSS('background-image', /^linear-gradient/);
    await expect(button(page, 'Edit dashboard')).toBeVisible();
    const network = await page.evaluate(async () => ({
      online: navigator.onLine, grants: await chrome.permissions.getAll(),
      resources: performance.getEntriesByType('resource').map(entry => entry.name),
    }));
    expect(network.online).toBe(false);
    expect(network.grants.permissions?.toSorted()).toEqual(['newTabPageOverride', 'storage']);
    expect(network.grants.origins ?? []).toEqual([]);
    expect([...requests, ...network.resources].some(url => /\/(editor|provider|worker)\.js$/.test(url))).toBe(false);
    expect(external([...requests, ...network.resources])).toEqual([]);
    expect(await worker.workers()).toEqual([]);
    await record(info, {
      browser: worker.product, requests, network, runningBeforeStop: running, workerTargets: [], startup: await timeline(page),
    });
  } finally { await context.close(); }
}));

test('two tabs merge disjoint drafts, reject same-field conflict and cancel to the latest shared commit', async ({}, info) => profile(async dir => {
  const context = await launch(dir);
  try {
    const requests = watchRequests(context);
    const left = await newTab(context);
    const right = await newTab(context);
    const asyncTab = await context.newPage();
    await asyncTab.goto(`${left.url()}?startup=async`);
    await expect(dashboard(asyncTab)).toHaveAttribute('data-revision', '0');
    await Promise.all([left, right].map(page => button(page, 'Edit dashboard').click()));
    await left.getByLabel('Title').fill('Shared title');
    await right.getByLabel('Theme').selectOption('dark');
    await expect(right.getByLabel('Title')).toHaveValue('Local dashboard');
    await expect(left.getByLabel('Theme')).toHaveValue('light');
    // Apply without waiting on the other tab's notification.
    await Promise.all([left, right].map(page => button(page, 'Apply').click()));
    for (const page of [left, right, asyncTab]) {
      await expect(page.getByRole('heading', { name: 'Shared title' })).toBeVisible();
      await expect(dashboard(page)).toHaveAttribute('data-theme', 'dark');
      await expect(dashboard(page)).toHaveAttribute('data-revision', '2');
    }
    await Promise.all([left, right].map(page => button(page, 'Edit dashboard').click()));
    await left.getByLabel('Title').fill('Winning title');
    await right.getByLabel('Title').fill('Losing title');
    await right.getByLabel('Theme').selectOption('light');
    await button(left, 'Apply').click();
    await expect(right.getByRole('heading', { name: 'Winning title' })).toBeVisible();
    await expect(right.getByLabel('Title')).toHaveValue('Losing title');
    await button(right, 'Apply').click();
    await expect(right.locator('#edit-status')).toHaveText('Conflict: title');
    await expect(dashboard(left)).toHaveAttribute('data-theme', 'dark');
    await expect(dashboard(right)).toHaveAttribute('data-revision', '3');

    await right.getByLabel('Preview CSS').fill('* { display: none !important }');
    await expect(right.frameLocator('iframe').getByText('Dashboard preview')).toBeHidden();
    await expect(button(right, 'Cancel')).toBeVisible();
    await expect(button(right, 'Apply')).toBeVisible();
    await button(right, 'Cancel').click();
    await button(right, 'Edit dashboard').click();
    await expect(right.getByLabel('Title')).toHaveValue('Winning title');
    await expect(right.getByLabel('Theme')).toHaveValue('dark');
    await expect(right.getByLabel('Preview CSS')).toHaveValue('');
    await expect(asyncTab.getByRole('heading', { name: 'Winning title' })).toBeVisible();
    const clone = await newTab(context);
    await expect(clone.getByRole('heading', { name: 'Winning title' })).toBeVisible();
    await expect(dashboard(clone)).toHaveAttribute('data-revision', '3');
    const asyncClone = await context.newPage();
    await asyncClone.goto(`${left.url()}?startup=async`);
    await expect(asyncClone.getByRole('heading', { name: 'Winning title' })).toBeVisible();
    const asyncReload = await timeline(asyncClone);
    expect(asyncReload.slice(0, 2)).toEqual([
      { event: 'async:read', config: 3, metadata: 3 },
      { event: 'dashboard:render', path: 'async', revision: 3 },
    ]);
    expect(external(requests)).toEqual([]);
    const [leftEvents, rightEvents, asyncEvents] = await Promise.all([left, right, asyncTab].map(timeline));
    expect(leftEvents[0]).toMatchObject({ event: 'dashboard:render', path: 'snapshot' });
    expect(rightEvents).toContainEqual({ event: 'snapshot:changed' });
    expect(asyncEvents.slice(0, 2)).toEqual([
      { event: 'async:read', config: 0, metadata: 0 },
      { event: 'dashboard:render', path: 'async', revision: 0 },
    ]);
    expect(asyncEvents).toContainEqual({ event: 'async:changed', config: 3, metadata: 3 });
    await record(info, { requests, left: leftEvents, right: rightEvents, async: asyncEvents, newTab: await timeline(clone), asyncReload });
  } finally { await context.close(); }
}));

test('a rejected async mirror does not fail or undo canonical Apply', async ({}, info) => profile(async dir => {
  let context = await launch(dir);
  try {
    const editor = await newTab(context);
    const observer = await newTab(context);
    await editor.evaluate(() => {
      chrome.storage.local.set = async () => { throw new Error('Injected mirror rejection'); };
    });
    await button(editor, 'Edit dashboard').click();
    await editor.getByLabel('Title').fill('Canonical title');
    await button(editor, 'Apply').click();
    await expect(button(editor, 'Apply')).toBeHidden();
    await expect(editor.locator('#edit-status')).toBeEmpty();
    for (const page of [editor, observer]) {
      await expect(page.getByRole('heading', { name: 'Canonical title' })).toBeVisible();
      await expect(dashboard(page)).toHaveAttribute('data-revision', '1');
    }
    const editorEvents = await timeline(editor), observerEvents = await timeline(observer);
    expect(editorEvents).toContainEqual({ event: 'async:mirror-failed', revision: 1, error: 'Injected mirror rejection' });

    await context.close();
    context = await launch(dir);
    await context.setOffline(true);
    const reopened = await newTab(context);
    await expect(reopened.getByRole('heading', { name: 'Canonical title' })).toBeVisible();
    await expect(dashboard(reopened)).toHaveAttribute('data-revision', '1');
    const asyncTab = await context.newPage();
    await asyncTab.goto(`${reopened.url()}?startup=async`);
    await expect(dashboard(asyncTab)).toHaveAttribute('data-revision', '0');
    await expect(asyncTab.getByRole('heading', { name: 'Local dashboard' })).toBeVisible();
    await record(info, {
      editor: editorEvents, observer: observerEvents, offlineRestart: await timeline(reopened), asyncRestart: await timeline(asyncTab),
    });
  } finally { await context.close(); }
}));

test('native deny and revoke fall back, imported widget waits for consent, and CSP blocks executable imports', async ({}, info) => profile(async dir => fixture(0, async server => {
  const context = await launch(dir, true);
  try {
    const requests = watchRequests(context);
    const page = await newTab(context);
    await openProvider(page, server.origin);
    await permissionPrompt(page, 'Use Chrome bookmarks', 'deny', 'Bookmarks denied');
    await expect(page.getByRole('link', { name: 'Bundled MDN' })).toBeVisible();
    expect(await page.evaluate(() => chrome.permissions.contains({ permissions: ['bookmarks'] }))).toBe(false);
    // Seed a scratch bookmark through the real API after a real grant. The extension has no writers.
    await permissionPrompt(page, 'Use Chrome bookmarks', 'allow', 'Bookmarks granted');
    await page.evaluate(() => chrome.bookmarks.create({ title: 'T5 native bookmark', url: 'https://example.test/t5' }));
    await button(page, 'Use Chrome bookmarks').click();
    await expect(page.getByRole('link', { name: 'T5 native bookmark' })).toBeVisible();
    const revoker = await newTab(context);
    expect(await revoker.evaluate(() => chrome.permissions.remove({ permissions: ['bookmarks'] }))).toBe(true);
    await expect(page.locator('#bookmark-status')).toHaveText('Bookmarks revoked');
    await expect(page.getByRole('link', { name: 'Bundled MDN' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'T5 native bookmark' })).toHaveCount(0);
    expect(await revoker.evaluate(() => chrome.permissions.contains({ permissions: ['bookmarks'] }))).toBe(false);

    expect(server.requests).toEqual([]);
    await permissionPrompt(page, 'Enable widget', 'deny', 'Provider access denied');
    expect(server.requests).toEqual([]);
    await permissionPrompt(page, 'Enable widget', 'allow', 'Fixture widget');
    await button(page, 'Import settings').click();
    await expect(page.locator('#provider-status')).toHaveText('Imported; external access inactive');
    expect(await page.evaluate(() => chrome.permissions.contains({ origins: ['http://127.0.0.1/*'] }))).toBe(true);
    await expect(button(page, 'Save sample')).toBeDisabled();
    type CspEvidence = {
      violations: { directive: string; blocked: string }[];
      evalError: string; scriptResult: string; ran: boolean;
    };
    const cspProbe = async (origin: string): Promise<CspEvidence> => {
      const violations: CspEvidence['violations'] = [];
      addEventListener('securitypolicyviolation', event => violations.push({ directive: event.effectiveDirective, blocked: event.blockedURI }));
      let evalError = '';
      try { window.eval('1'); } catch (error) { evalError = (error as Error).name; }
      const script = document.createElement('script');
      script.src = `${origin}/remote.js`;
      const scriptResult = Promise.withResolvers<string>();
      script.onload = () => scriptResult.resolve('loaded');
      script.onerror = () => scriptResult.resolve('blocked');
      document.head.append(script);
      return { violations, evalError, scriptResult: await scriptResult.promise, ran: 'externalScriptRan' in window };
    };
    const cdp = await context.newCDPSession(page);
    const probe = await cdp.send('Runtime.evaluate', {
      expression: `(${cspProbe})(${JSON.stringify(server.origin)})`,
      awaitPromise: true, returnByValue: true, allowUnsafeEvalBlockedByCSP: false,
    });
    expect(probe.exceptionDetails).toBeUndefined();
    const csp = probe.result.value as CspEvidence;
    expect(csp.evalError).toBe('EvalError');
    expect(csp.scriptResult).toBe('blocked');
    expect(csp.ran).toBe(false);
    expect(csp.violations).toContainEqual({ directive: 'script-src', blocked: 'eval' });
    expect(csp.violations.some(event => event.directive === 'script-src-elem' && event.blocked.startsWith(server.origin))).toBe(true);
    expect(server.requests).toEqual(['/widget']);
    expect(await revoker.evaluate(() => chrome.permissions.remove({ origins: ['http://127.0.0.1/*'] }))).toBe(true);
    await expect(page.locator('#provider-status')).toHaveText('Provider access revoked');
    await expect(button(page, 'Save sample')).toBeDisabled();
    await record(info, { requests, loopback: server.requests, csp, events: await timeline(page) });
  } finally { await context.close(); }
})));

test('a partial worker download survives forced stop and browser restart without duplicate job or asset', async ({}, info) => profile(async dir => fixture(2, async server => {
  let context = await launch(dir, true);
  const lifecycle: object[] = [];
  const requests = watchRequests(context);
  async function restart() {
    await context.close();
    context = await launch(dir, true);
    context.on('request', request => requests.push(request.url()));
  }
  try {
    let page = await newTab(context);
    await openProvider(page, server.origin);
    await permissionPrompt(page, 'Browse fixture', 'allow', 'Fixture catalog');
    expect(server.requests).toEqual(['/catalog']);
    expect(await jobs(page)).toEqual([]);
    await button(page, 'Save sample').click();
    await expect(page.locator('#save-status')).toHaveText('pending');
    await expect.poll(() => server.transfers).toEqual(['chunk:1']);
    const worker = await inspectWorker(page);
    const original = await worker.workers();
    expect(original).toHaveLength(1);
    expect(await jobs(page)).toEqual([{ state: 'pending', attempts: 1 }]);
    const first = (await timeline(page)).find(event => event.event === 'save:ack' && event.action === 'save');
    expect(first?.incarnation).toEqual(expect.any(String));
    lifecycle.push({ event: 'worker:partial', targets: original, ack: first, jobs: await jobs(page) });
    await worker.stop();
    await expect.poll(() => server.transfers).toEqual(['chunk:1', 'aborted:1']);
    expect(await jobs(page)).toEqual([{ state: 'pending', attempts: 1 }]);
    lifecycle.push({ event: 'worker:stopped', targets: await worker.workers(), jobs: await jobs(page) });

    await button(page, 'Resume pending save').click();
    await expect.poll(() => server.transfers).toContain('chunk:2');
    const resumed = await worker.workers();
    expect(resumed).toHaveLength(1);
    // CDP can reuse a worker target ID. A module allocation distinguishes JS globals.
    const resumeAck = async () => (await timeline(page)).find(event => event.event === 'save:ack' && event.action === 'resume');
    await expect.poll(resumeAck).toMatchObject({ state: 'pending', incarnation: expect.any(String) });
    expect((await resumeAck())?.incarnation).not.toEqual(first?.incarnation);
    await button(page, 'Resume pending save').click();
    await expect.poll(() => jobs(page)).toEqual([{ state: 'pending', attempts: 2 }]);
    expect(server.requests).toEqual(['/catalog', '/asset', '/asset']);
    lifecycle.push({ event: 'worker:resumed', targets: resumed, jobs: await jobs(page), tab: await timeline(page) });

    await restart();
    page = await newTab(context);
    expect(await page.evaluate(() => chrome.permissions.contains({ origins: ['http://127.0.0.1/*'] }))).toBe(true);
    expect(await jobs(page)).toEqual([{ state: 'pending', attempts: 2 }]);
    expect(server.requests).toEqual(['/catalog', '/asset', '/asset']);
    lifecycle.push({ event: 'browser:reopened-pending', jobs: await jobs(page), hostGrant: true });
    await button(page, 'Open provider').click();
    await button(page, 'Resume pending save').click();
    await expect.poll(() => jobs(page)).toEqual([{ state: 'complete', attempts: 3, bytes: asset }]);
    expect(server.transfers).toEqual(['chunk:1', 'aborted:1', 'chunk:2', 'aborted:2', 'chunk:3', 'ended:3']);
    lifecycle.push({ event: 'browser:recovered', jobs: await jobs(page), tab: await timeline(page) });
    await restart();
    page = await newTab(context);
    await button(page, 'Open provider').click();
    await button(page, 'Resume pending save').click();
    await expect(page.locator('#save-status')).toHaveText('complete');
    expect(await jobs(page)).toEqual([{ state: 'complete', attempts: 3, bytes: asset }]);
    expect(server.requests).toEqual(['/catalog', '/asset', '/asset', '/asset']);
    lifecycle.push({ event: 'browser:reopened-completed', jobs: await jobs(page), tab: await timeline(page) });
    await record(info, { requests, loopback: server.requests, transfers: server.transfers, lifecycle });
  } finally { await context.close(); }
})));

test('worker rejects a chunked body over the byte limit without storing an asset or retrying', async ({}, info) => profile(async dir => fixture(0, async server => {
  const context = await launch(dir, true);
  try {
    const page = await newTab(context);
    await openProvider(page, server.origin);
    await permissionPrompt(page, 'Browse fixture', 'allow', 'Fixture catalog');
    await button(page, 'Save sample').click();
    const expected = [{ state: 'failed', attempts: 1, error: 'Asset exceeds 1024 bytes' }];
    await expect.poll(() => jobs(page)).toEqual(expected);
    await button(page, 'Resume pending save').click();
    await expect(page.locator('#save-status')).toHaveText('failed');
    expect(await jobs(page)).toEqual(expected);
    expect(server.requests).toEqual(['/catalog', '/asset']);
    await record(info, { loopback: server.requests, jobs: await jobs(page), events: await timeline(page) });
  } finally { await context.close(); }
}, 'x'.repeat(1025))));
