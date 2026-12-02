import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { CHROME, CONTAINER_PROFILES, DELAY_MS, FLAGS, VIEWPORT } from './config.mjs';
import { pipeCommand } from './isolation.mjs';
import { assertDedicatedCgroup, assertSandbox, assertTab, assertVersion, extensionPath, IsolationError } from './preflight.mjs';

const TIMEOUT = 10_000;

class Pipe extends EventEmitter {
  #id = 0;
  #pending = new Map();
  #error;
  #input;

  constructor(child) {
    super();
    this.#input = child.stdin;
    let buffer = '';
    child.stdout.setEncoding('utf8').on('data', chunk => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\0')) !== -1) {
        const message = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (message.id !== undefined) this.#pending.get(message.id)?.(message);
        else this.emit(message.method, message.params, message.sessionId);
      }
    });
    const close = error => {
      this.#error = error;
      for (const complete of this.#pending.values()) complete({ error });
    };
    this.#input.on('error', close);
    child.stdout.on('end', () => close(new Error('Chrome closed its CDP pipe')));
    child.on('error', close);
  }

  send(method, params = {}, sessionId) {
    if (this.#error) return Promise.reject(this.#error);
    const id = ++this.#id;
    return new Promise((resolve, reject) => {
      const finish = ({ error, result }) => {
        clearTimeout(timer);
        this.#pending.delete(id);
        if (error) reject(new Error(`${method}: ${error.message}`));
        else resolve(result);
      };
      const timer = setTimeout(() => finish({ error: new Error('CDP timeout') }), TIMEOUT);
      this.#pending.set(id, finish);
      this.#input.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });
  }
}

function launch([executable, ...args]) {
  const child = spawn(executable, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-4096); });
  const ended = new Promise(resolve => {
    child.once('error', error => { stderr += error.message; resolve(); });
    child.once('close', resolve);
  });
  return { child, ended, stderr: () => stderr.trim() };
}

export async function until(read, accept, message) {
  const deadline = performance.now() + TIMEOUT;
  let value;
  do {
    value = await read();
    if (accept(value)) return value;
    await sleep(30);
  } while (performance.now() < deadline);
  throw new Error(`${message}; last observation: ${JSON.stringify(value)}`);
}

export async function withChrome(session, name, profile, run) {
  const { group, id } = session;
  const displayOnly = () => assertDedicatedCgroup(group).size === 1;
  if (!displayOnly()) throw new IsolationError('browser cgroup is not empty except for Xvfb before startup');
  const flags = [...FLAGS, `--user-data-dir=${join(CONTAINER_PROFILES, basename(profile))}`];
  if (name !== 'stock') flags.push(`--load-extension=${extensionPath(name)}`);
  const chrome = launch(pipeCommand(id, CHROME.path, [...flags, 'about:blank']));
  const cdp = new Pipe(chrome.child);
  try {
    return await run(cdp);
  } catch (error) {
    if (error instanceof IsolationError) throw error;
    const detail = chrome.stderr();
    throw new Error(`${error.message}${detail ? `\nChrome stderr (tail): ${detail}` : ''}`, { cause: error });
  } finally {
    try { await cdp.send('Browser.close'); } catch { /* The browser may have exited already. */ }
    const timeout = setTimeout(() => chrome.child.kill('SIGKILL'), 3_000);
    try { await chrome.ended; } finally { clearTimeout(timeout); }
    try { await until(displayOnly, Boolean, 'Chrome processes did not leave the measurement cgroup'); }
    catch (error) { throw new IsolationError(error.message, { cause: error }); }
  }
}

export async function withProfile(session, run) {
  const profile = await mkdtemp(join(session.profiles, 'profile-'));
  try { return await run(profile); } finally { await rm(profile, { recursive: true, force: true }); }
}

async function newTab(cdp) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params) => cdp.send(method, params, sessionId);
  let crashed = false;
  const crash = (_, session) => { if (session === sessionId) crashed = true; };
  cdp.on('Inspector.targetCrashed', crash);
  const evaluate = async expression => {
    if (crashed) throw new Error('Chrome tab crashed');
    let result;
    try { result = await call('Runtime.evaluate', { expression, returnByValue: true }); }
    catch (error) {
      if (/context.*(?:destroyed|not found)|Cannot find.*context|Cannot find.*frame/i.test(error.message)) return null;
      throw error;
    }
    if (result.exceptionDetails) throw new Error(`tab evaluation: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`);
    return result.result.value;
  };
  return {
    sessionId, call, evaluate,
    async navigate(url) {
      const result = await call('Page.navigate', { url });
      if (result.errorText) throw new Error(`navigation to ${url}: ${result.errorText}`);
    },
    async close() {
      cdp.off('Inspector.targetCrashed', crash);
      await cdp.send('Target.closeTarget', { targetId });
    },
  };
}

export async function inspectChrome(cdp, cli, group) {
  const version = await cdp.send('Browser.getVersion');
  assertVersion(cli, version);
  const { arguments: args } = await cdp.send('Browser.getBrowserCommandLine');
  if (args.some(arg => /^--(?:.*(?:no|disable).*sandbox|headless|single-process|no-zygote|disable-background-(?:timer-throttling|networking)|disable-renderer-backgrounding|disable-features)(?:=|$)/.test(arg))) {
    throw new Error(`unsafe Chrome launch flags: ${JSON.stringify(args)}`);
  }
  const tab = await newTab(cdp);
  try {
    await tab.navigate('chrome://sandbox/');
    const sandbox = await until(() => tab.evaluate(`({
      evaluation: document.querySelector('#evaluation')?.textContent,
      rows: Object.fromEntries([...document.querySelectorAll('#sandbox-status tr')].map(tr =>
        [...tr.cells].map(cell => cell.textContent)))
    })`), value => !!value?.evaluation, 'Chrome sandbox status unavailable');
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
    assertSandbox(sandbox, processInfo, group);
    const { gpu } = await cdp.send('SystemInfo.getInfo');
    const renderer = gpu.auxAttributes?.glRenderer;
    if (!/SwiftShader/i.test(renderer ?? '')) throw new Error(`expected ANGLE SwiftShader; got ${renderer}`);
    return { cli, version, sandbox, renderer };
  } finally {
    await tab.close();
  }
}

const tabState = `
  url: location.href, control: document.documentElement?.dataset.lunivoControl,
  width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
  language: navigator.language, visible: document.visibilityState === 'visible',
  complete: document.readyState === 'complete'`;

async function assertUsableInput(tab) {
  const accepts = await tab.evaluate(`(() => {
    const input = document.querySelector('#input');
    if (!input || input.disabled || !input.getBoundingClientRect().width ||
        document.querySelector('#status')?.textContent !== 'Ready') return false;
    input.focus();
    return document.activeElement === input;
  })()`);
  if (!accepts) throw new Error('fixture ready state did not make its visible input focusable');
  await tab.call('Input.insertText', { text: 'ready' });
  if (!await tab.evaluate(`document.querySelector('#input').value === 'ready' &&
        document.querySelector('#input').dataset.accepted === 'yes'`)) throw new Error('fixture input did not accept trusted CDP input');
}

export async function checkNewTab(cdp, name) {
  const tab = await newTab(cdp);
  try {
    await tab.call('Emulation.setDeviceMetricsOverride', VIEWPORT);
    await tab.navigate('chrome://newtab/');
    const state = await until(() => tab.evaluate(`({${tabState}})`), state => state?.complete && state.url !== 'about:blank',
      `${name}: new tab did not finish loading`);
    assertTab(name, state);
    if (name === 'known-event') {
      await until(() => tab.evaluate(`document.querySelector('#status')?.textContent`), text => text === 'Ready',
        'known-event control did not become ready');
      await assertUsableInput(tab);
    }
    return state.url;
  } finally { await tab.close(); }
}

const startupState = `(() => {
  const mark = name => performance.getEntriesByName(name, 'mark')[0];
  return {
    ${tabState},
    fcp_ms: performance.getEntriesByName('first-contentful-paint', 'paint')[0]?.startTime,
    wallpaper_ms: mark('wallpaper-presented')?.startTime,
    usable_ms: mark('dashboard-usable')?.startTime,
    frameSample: mark('fixture-frame-sample')?.detail,
    cls: globalThis.__lunivoCls, sample_until_ms: performance.now()
  };
})()`;

export async function newTabSample(cdp, name, { delayMs = 0, startDiagnostics } = {}) {
  const tab = await newTab(cdp);
  const requests = { newTabNavigation: [], extension: [], stockPage: [], unattributed: [], browserGlobal: 'unavailable via target CDP' };
  const onRequest = ({ request, documentURL, initiator, type }, sessionId) => {
    if (sessionId !== tab.sessionId) return;
    const bucket = type === 'Document' ? 'newTabNavigation'
      : documentURL?.startsWith('chrome-extension://') ? 'extension'
        : /^chrome:\/\/(?:new-tab-page|newtab)\//.test(documentURL) ? 'stockPage' : 'unattributed';
    requests[bucket].push({ url: request.url, initiator: initiator.type, type });
  };
  cdp.on('Network.requestWillBeSent', onRequest);
  try {
    await tab.call('Page.enable');
    await tab.call('Inspector.enable');
    await tab.call('Network.enable');
    await tab.call('Emulation.setDeviceMetricsOverride', VIEWPORT);
    await tab.call('Page.addScriptToEvaluateOnNewDocument', {
      source: `globalThis.__lunivoFixtureDelayMs = ${delayMs === DELAY_MS ? DELAY_MS : 0};
        globalThis.__lunivoCls = 0;
        new PerformanceObserver(list => {
          for (const item of list.getEntries()) if (!item.hadRecentInput) globalThis.__lunivoCls += item.value;
        }).observe({type:'layout-shift', buffered:true});`,
    });
    const diagnostics = startDiagnostics ? await startDiagnostics(cdp, tab) : undefined;
    await tab.navigate('chrome://newtab/');
    const opened = await until(() => tab.evaluate(startupState), state => state?.complete && state.url !== 'about:blank',
      `${name}: new tab did not finish loading`);
    assertTab(name, opened);
    const sample = await until(() => tab.evaluate(startupState), state => Number.isFinite(state?.fcp_ms) &&
      (name !== 'known-event' || (Number.isFinite(state.usable_ms) && state.frameSample?.length === 9)),
    `${name}: missing CDP performance markers`);
    assertTab(name, sample);
    if (name === 'known-event') await assertUsableInput(tab);
    const { fcp_ms, wallpaper_ms = null, usable_ms = null, frameSample, cls, sample_until_ms } = sample;
    const frame_median_ms = frameSample ? frameSample.sort((a, b) => a - b)[4] : null;
    return {
      url: sample.url, fcp_ms, wallpaper_ms, usable_ms, frame_median_ms, cls, sample_until_ms,
      process_to_usable_ms: null,
      requests, diagnostic: diagnostics ? await diagnostics() : undefined,
    };
  } finally {
    cdp.off('Network.requestWillBeSent', onRequest);
    await tab.close();
  }
}
