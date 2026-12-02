import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { CHROME, CONTAINER_FIXTURES, CONTAINER_PROFILES, DELAY_MS, DISPLAY, FIXTURE_ROOT, FIXTURES,
  FLAGS, FRAMEBUFFER, LANG, REFRESH_HZ, SEED, VIEWPORT } from './config.mjs';
import { fromTemplate, recordBaseline, withTemplate } from './baseline.mjs';
import { qualifyCalibration } from './calibration.mjs';
import { checkNewTab, inspectChrome, newTabSample, until } from './chrome.mjs';
import { assertQuietHost, browserImage, docker, dockerHost, withContainer } from './isolation.mjs';
import { assertChromeCgroup, assertVersionCli, fixturePath, readMemoryEvents } from './preflight.mjs';
import { beginTrace, traceEvidence } from './trace.mjs';

function fixtureFiles(name) {
  const dir = fixturePath(name);
  return Object.fromEntries(readdirSync(dir).sort().map(file => [file,
    createHash('sha256').update(readFileSync(join(dir, file))).digest('hex')]));
}

async function qualifyControls(session, cli) {
  const { group } = session;
  const controls = [];
  for (const name of FIXTURES) {
    controls.push(await withTemplate(session, name, template => fromTemplate(session, name, template, async cdp => {
      const chrome = await inspectChrome(cdp, cli, group);
      const url = await checkNewTab(cdp, name);
      const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
      assertChromeCgroup(processInfo, group);
      return { name, url, chrome, fixtureSha256: name === 'stock' ? undefined : fixtureFiles(name) };
    })));
  }
  return controls;
}

async function calibrate(session) {
  const { group } = session;
  const name = 'known-event';
  return withTemplate(session, name, async template => {
    const measure = (delayMs, trace = false) => fromTemplate(session, name, template, async cdp => {
      assertChromeCgroup((await cdp.send('SystemInfo.getProcessInfo')).processInfo, group);
      const sample = await newTabSample(cdp, name, { delayMs,
        startDiagnostics: trace ? (client, tab) => beginTrace(client, tab, group) : undefined });
      const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
      assertChromeCgroup(processInfo, group);
      return sample;
    });
    const plain = await measure(0);
    const delayed = await measure(DELAY_MS);
    const repeat = await measure(0);
    const traceProofs = [];
    for (const delay of [0, DELAY_MS]) traceProofs.push(await traceEvidence(await measure(delay, true), delay === DELAY_MS));
    const verdict = qualifyCalibration(plain, delayed, repeat, traceProofs);
    return { ...verdict, fixtureSamples: { plain, delayed, repeat }, traceProofs };
  });
}

function assertNoOom(before, after) {
  for (const event of ['oom', 'oom_kill']) {
    if (after[event] !== before[event]) throw new Error(`cgroup memory.events ${event} changed during qualification`);
  }
}

export async function runBaseline(mode) {
  const host = dockerHost();
  const image = browserImage();
  await assertQuietHost();
  const profiles = await mkdtemp('/dev/shm/lunivo-profiles-');
  try {
    return await withContainer({
      image,
      executable: '/usr/bin/Xvfb',
      args: [DISPLAY, '-screen', '0', FRAMEBUFFER, '-nolisten', 'tcp'],
      executables: [CHROME.path, '/opt/chrome-linux64/chrome_crashpad_handler'],
      setup: ['--tmpfs', '/tmp:rw,size=64m,mode=1777', '--env', 'HOME=/tmp', '--env', `DISPLAY=${DISPLAY}`,
        '--mount', `type=bind,source=${profiles},target=${CONTAINER_PROFILES}`,
        '--mount', `type=bind,source=${FIXTURE_ROOT},target=${CONTAINER_FIXTURES},readonly`],
    }, async (group, id) => {
      const cli = docker(['exec', id, CHROME.path, '--version']);
      assertVersionCli(cli);
      await until(() => {
        try { return docker(['exec', id, 'xdpyinfo', '-display', DISPLAY]); }
        catch { return ''; }
      }, output => /dimensions:\s+1440x900 pixels/.test(output) && /depth of root window:\s+24 planes/.test(output), 'Xvfb display not ready');
      const before = readMemoryEvents(group);
      const session = { group, id, profiles };
      const checkQuiet = () => assertQuietHost(id);
      const controls = await qualifyControls(session, cli);
      const environment = {
        group, host, image, controls, browserPin: CHROME, launchFlags: FLAGS, locale: LANG, timeZone: 'UTC',
        display: { backend: 'Xvfb/X11', name: DISPLAY, framebuffer: FRAMEBUFFER, refreshTargetHz: REFRESH_HZ },
        viewport: VIEWPORT, seed: SEED, processLaunchToUsable: 'unavailable: Docker exec setup is not browser launch',
      };
      assertNoOom(before, readMemoryEvents(group));
      await checkQuiet();
      if (mode === 'preflight') return { status: 'preflight-passed', environment };
      const calibration = await calibrate(session);
      assertNoOom(before, readMemoryEvents(group));
      await checkQuiet();
      if (mode === 'smoke') return { status: 'smoke-passed', environment,
        calibration: { passed: true, calibratedInThisContainer: true } };
      const baseline = await recordBaseline(session, checkQuiet);
      await checkQuiet();
      return { status: 'baseline-recorded', environment, calibration, ...baseline };
    });
  } finally { await rm(profiles, { recursive: true, force: true }); }
}

if (import.meta.main) {
  console.error('harness worker is not a container entrypoint; use the host runner');
  process.exitCode = 1;
}
