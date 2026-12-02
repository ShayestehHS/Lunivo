import { cp } from 'node:fs/promises';
import { SEED } from './config.mjs';
import { newTabSample, until, withChrome, withProfile } from './chrome.mjs';
import { assertChromeCgroup, IsolationError, memoryCurrent, readCounters, readMemoryEvents } from './preflight.mjs';

const PAIRS = 30;
const WARMUPS = 5;
const SAMPLE_PERIOD_MS = 20;
const MIB = 2 ** 20;

export async function assertBlankStartup(cdp) {
  const pages = await until(async () => (await cdp.send('Target.getTargets')).targetInfos.filter(t => t.type === 'page'),
    targets => targets.length > 0, 'Chrome never opened a startup tab');
  if (pages.length !== 1 || pages[0].url !== 'about:blank' || pages[0].subtype) {
    throw new Error(`expected a single blank startup tab, got ${JSON.stringify(pages)}`);
  }
}

export async function withTemplate(session, name, run) {
  return withProfile(session, async template => {
    await withChrome(session, name, template, assertBlankStartup);
    return run(template);
  });
}

export async function fromTemplate(session, name, template, run) {
  return withProfile(session, async profile => {
    await cp(template, profile, { recursive: true });
    return withChrome(session, name, profile, async cdp => {
      await assertBlankStartup(cdp);
      return run(cdp);
    });
  });
}

async function trial(session, template, mode, pair, name) {
  const { group } = session;
  const initialEvents = readMemoryEvents(group);
  let before;
  let started;
  let timer;
  let peak = 0;
  let sampleError;
  let result;
  let after;
  let elapsedWallMs;
  const readPeak = () => {
    try {
      const sample = memoryCurrent(group);
      if (!Number.isFinite(sample)) throw new Error('invalid memory.current');
      peak = Math.max(peak, sample);
    } catch (error) { sampleError ??= error; }
  };
  const start = () => {
    before = readCounters(group);
    started = performance.now();
    peak = before.memoryCurrentBytes;
    timer = setInterval(readPeak, SAMPLE_PERIOD_MS);
  };
  const end = () => {
    clearInterval(timer);
    if (!before) return;
    after = readCounters(group);
    elapsedWallMs = performance.now() - started;
    peak = Math.max(peak, after.memoryCurrentBytes);
  };
  const onFailure = error => {
    const cause = error.message;
    return { status: /timeout|did not finish|missing CDP performance markers/i.test(cause) ? 'timeout'
      : /tab crashed/i.test(cause) ? 'crashed' : 'invalid', cause };
  };
  try {
    await fromTemplate(session, name, template, async cdp => {
      if (mode === 'warm') {
        for (let i = 0; i < WARMUPS; i++) await newTabSample(cdp, name);
      }
      assertChromeCgroup((await cdp.send('SystemInfo.getProcessInfo')).processInfo, group);
      start();
      try { result = { ...await newTabSample(cdp, name), status: 'ok' }; }
      finally { end(); }
      assertChromeCgroup((await cdp.send('SystemInfo.getProcessInfo')).processInfo, group);
    });
  } catch (error) {
    if (error instanceof IsolationError) throw error;
    result = onFailure(error);
    if (before && !after) {
      try { end(); } catch (samplingError) { sampleError ??= samplingError; }
    }
  } finally { clearInterval(timer); }
  if (sampleError && result.status === 'ok') result = { ...result, ...onFailure(sampleError) };
  const trial = { id: `${mode}-${pair}-${name}`, case: `${mode}/${name}`, mode, pair, control: name, ...result };
  const events = readMemoryEvents(group);
  const oom = events.oom - initialEvents.oom;
  const oomKills = events.oom_kill - initialEvents.oom_kill;
  if (oom || oomKills) Object.assign(trial, { status: 'oom', cause: `cgroup memory.events: oom +${oom}, oom_kill +${oomKills}; ${trial.cause ?? 'startup completed'}` });
  if (!before || !after) return trial;
  const cpuTimeMs = (after.cpu.usage_usec - before.cpu.usage_usec) / 1000;
  return Object.assign(trial, { telemetry: {
    before, after, elapsedWallMs, cpuTimeMs, averageCores: cpuTimeMs / elapsedWallMs,
    sampledPeakMiB: peak / MIB, throttledPeriods: after.cpu.nr_throttled - before.cpu.nr_throttled,
    throttledUsec: after.cpu.throttled_usec - before.cpu.throttled_usec,
  } });
}

function rng(seed) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 2 ** 32;
  };
}

const quantile = (sorted, p) => sorted.length ? sorted[Math.ceil(p * sorted.length) - 1] : null;

export function summarize(trials, plan) {
  return plan.map(({ mode, blocks }) => {
    const arms = {};
    for (const control of ['stock', 'minimal']) {
      const fcp = trials.filter(t => t.mode === mode && t.control === control && t.status === 'ok')
        .map(t => t.fcp_ms).sort((a, b) => a - b);
      arms[control] = { valid: fcp.length, p50Ms: quantile(fcp, 0.5), p95Ms: quantile(fcp, 0.95), p99Ms: quantile(fcp, 0.99) };
    }
    const pairs = new Map();
    for (const t of trials) {
      if (t.mode !== mode || t.status !== 'ok') continue;
      if (!pairs.has(t.pair)) pairs.set(t.pair, {});
      pairs.get(t.pair)[t.control] = t.fcp_ms;
    }
    const pairedDifferencesMs = [...pairs].filter(([, pair]) => Number.isFinite(pair.stock) && Number.isFinite(pair.minimal))
      .map(([pair, { stock, minimal }]) => ({ pair, minimalMinusStockMs: minimal - stock }));
    const n = pairedDifferencesMs.length;
    let medianDifferenceCi95Ms = null;
    if (n >= PAIRS) {
      const random = rng(SEED);
      const boot = Array.from({ length: 5_000 }, () => {
        const blockSample = Array.from({ length: n }, () => pairedDifferencesMs[Math.floor(random() * n)].minimalMinusStockMs);
        return quantile(blockSample.sort((a, b) => a - b), 0.5);
      }).sort((a, b) => a - b);
      medianDifferenceCi95Ms = [quantile(boot, 0.025), quantile(boot, 0.975)];
    }
    return { mode, plannedPairs: blocks.length, arms, p99: 'descriptive', pairedDifferencesMs, medianDifferenceCi95Ms,
      decision: 'inconclusive: control runs do not establish a regression threshold' };
  });
}

export async function recordBaseline(session, checkQuiet) {
  const random = rng(SEED);
  const plan = ['cold', 'warm'].map(mode => ({ mode, blocks: Array.from({ length: PAIRS }, (_, i) => ({
    pair: i + 1, order: random() < 0.5 ? ['stock', 'minimal'] : ['minimal', 'stock'],
  })) }));
  const trials = [];
  await withTemplate(session, 'stock', stock => withTemplate(session, 'minimal', async minimal => {
    for (const { mode, blocks } of plan) {
      for (const { pair, order } of blocks) {
        await checkQuiet();
        for (const name of order) trials.push(await trial(session, name === 'stock' ? stock : minimal, mode, pair, name));
      }
    }
  }));
  return { plan, trials, summary: summarize(trials, plan), warmups: WARMUPS,
    samplingPeriodMs: SAMPLE_PERIOD_MS, kernelPeakScope: 'cumulative container, including setup; not a per-trial peak',
    accountingWindow: 'new tab in a verified browser; driver, launch setup and warm-ups excluded',
    osPageCache: 'uncontrolled', imageAndGpuMemory: 'unavailable: not isolated' };
}
