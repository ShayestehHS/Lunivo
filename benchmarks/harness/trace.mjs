import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { assertChromeCgroup } from './preflight.mjs';

const MAX_TRACE_BYTES = 48 * 2 ** 20;
const CATEGORIES = 'loading,blink.user_timing,devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.screenshot,v8,disabled-by-default-v8.compile';

export async function beginTrace(cdp, tab, group) {
  // The page session attaches the screenshot consumer to this tab's compositor.
  await tab.call('Tracing.start', { categories: CATEGORIES, transferMode: 'ReturnAsStream' });
  return async () => {
    const completion = once(cdp, 'Tracing.tracingComplete', { signal: AbortSignal.timeout(10_000) });
    const [[{ stream, dataLossOccurred }, sessionId]] = await Promise.all([completion, tab.call('Tracing.end')]);
    if (sessionId !== tab.sessionId || !stream || dataLossOccurred) throw new Error('CDP trace unavailable or lost events');
    const chunks = [];
    let bytes = 0;
    try {
      for (;;) {
        const chunk = await tab.call('IO.read', { handle: stream, size: 2 ** 20 });
        const data = Buffer.from(chunk.data, chunk.base64Encoded ? 'base64' : 'utf8');
        bytes += data.length;
        if (bytes > MAX_TRACE_BYTES) throw new Error('CDP calibration trace exceeds 48 MiB');
        chunks.push(data);
        if (chunk.eof) break;
      }
    } finally {
      await tab.call('IO.close', { handle: stream });
    }
    const events = JSON.parse(Buffer.concat(chunks, bytes).toString()).traceEvents;
    const heap = await tab.call('Runtime.getHeapUsage');
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
    return { events, v8UsedHeapBytes: heap.usedSize, chromeProcessPssKiB: chromePss(assertChromeCgroup(processInfo, group)) };
  };
}

function chromePss(processes) {
  try {
    const values = processes.map(({ id, type }) => {
      const pss = /^Pss:\s+(\d+) kB$/m.exec(readFileSync(`/proc/${id}/smaps_rollup`, 'utf8'));
      if (!pss) throw new Error('missing PSS');
      return { id, type, pssKiB: Number(pss[1]) };
    });
    return { total: values.reduce((total, item) => total + item.pssKiB, 0), processes: values };
  } catch (error) {
    return { unavailable: error.code ?? error.message };
  }
}

function unionDuration(events) {
  let end = -Infinity;
  let microseconds = 0;
  for (const { ts, dur } of events.sort((a, b) => a.ts - b.ts)) {
    microseconds += Math.max(0, ts + dur - Math.max(ts, end));
    end = Math.max(end, ts + dur);
  }
  return microseconds / 1000;
}

export async function traceEvidence(sample, delayed) {
  const { events, ...telemetry } = sample.diagnostic;
  const mark = (name) => {
    const matches = events.filter(event => event.name === name && event.cat?.includes('blink.user_timing') && Number.isFinite(event.ts));
    if (matches.length !== 1) throw new Error(`trace missing unique ${name} fixture marker`);
    return matches[0];
  };
  const wallpaper = mark('wallpaper-presented');
  const usable = mark('dashboard-usable');
  if (wallpaper.pid !== usable.pid || wallpaper.tid !== usable.tid || usable.ts <= wallpaper.ts) {
    throw new Error('trace fixture markers do not identify one renderer timeline');
  }
  const navigationTs = wallpaper.ts - sample.wallpaper_ms * 1000;
  const eventsOnMain = events.filter(e => e.pid === wallpaper.pid && e.tid === wallpaper.tid && e.ph === 'X' &&
    Number.isFinite(e.dur) && e.ts >= navigationTs && e.ts + e.dur <= usable.ts);
  const groups = {
    scriptParseCompile: /^(?:v8\.compile.*|CompileScript|ParseScript)$/i,
    scriptExecute: /^(?:EvaluateScript|FunctionCall|RunMicrotasks|V8.Execute)$/i,
    styleLayout: /^(?:UpdateLayoutTree|RecalculateStyles|Layout)$/,
    paint: /^(?:PrePaint|Paint)$/,
  };
  const threadWorkMs = Object.fromEntries(Object.entries(groups).map(([group, pattern]) => {
    const work = eventsOnMain.filter(e => pattern.test(e.name));
    return [group, { eventCount: work.length, unionMs: work.length ? unionDuration(work) : null }];
  }));
  const { default: jpeg } = await import('jpeg-js');
  const screenshots = [];
  for (const event of events) {
    if (event.name !== 'Screenshot' || !event.args?.snapshot || event.ts < wallpaper.ts - 80_000 || event.ts > usable.ts + 80_000) continue;
    const image = jpeg.decode(Buffer.from(event.args.snapshot, 'base64'), { useTArray: true, maxResolutionInMP: 3 });
    const pixel = (x, y, color) => {
      const offset = (Math.floor(y * image.height) * image.width + Math.floor(x * image.width)) * 4;
      return color.every((channel, i) => Math.abs(image.data[offset + i] - channel) <= 24);
    };
    if (!pixel(0.55, 0.55, [24, 120, 120])) continue;
    const ready = pixel(0.8, 0.8, [224, 120, 40]);
    screenshots.push({ ts: event.ts, ready, jpeg: event.args.snapshot });
  }
  const wallShot = screenshots.find(s => Math.abs(s.ts - wallpaper.ts) <= 80_000 && (!delayed || !s.ready));
  const readyShot = screenshots.find(s => s.ready && Math.abs(s.ts - usable.ts) <= 80_000);
  if (!wallShot || !readyShot || (delayed && wallShot.ts >= readyShot.ts)) {
    throw new Error('trace screenshots do not corroborate wallpaper and visible readiness');
  }
  return { ...telemetry, threadWorkMs, rendererPid: wallpaper.pid, markersUs: { wallpaper: wallpaper.ts, usable: usable.ts },
    screenshots: { wallpaper: wallShot, usable: readyShot } };
}
