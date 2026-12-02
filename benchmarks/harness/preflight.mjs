import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, posix } from 'node:path';
import { CHROME, CONTAINER_FIXTURES, FIXTURE_ROOT, LANG, MEMORY, VIEWPORT } from './config.mjs';

const read = (file) => readFileSync(file, 'utf8').trim();
const require = (condition, message) => { if (!condition) throw new Error(message); };
const uint = (value) => /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : NaN;

function cpuEquivalents(value) {
  const [quota, period, ...extra] = value.split(/\s+/);
  if (extra.length || !(uint(period) > 0)) return NaN;
  return quota === 'max' ? Infinity : uint(quota) / Number(period);
}

function cpuCount(value) {
  let count = 0;
  let last = -1;
  for (const range of value.split(',')) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(range);
    if (!match) return NaN;
    const start = uint(match[1]);
    const end = uint(match[2] ?? match[1]);
    if (!(start > last && end >= start)) return NaN;
    count += end - start + 1;
    last = end;
  }
  return count;
}

const enoughMemory = value => value === 'max' || (/^\d+$/.test(value) && BigInt(value) >= BigInt(MEMORY));

export function assertCgroup(root, path) {
  require(path?.startsWith('/') && path !== '/' && posix.normalize(path) === path,
    `nested or hidden cgroup hierarchy: ${path}`);
  const dir = join(root, path);
  const limits = Object.fromEntries(['cpu.max', 'memory.max', 'memory.swap.max', 'memory.high', 'cpuset.cpus.effective']
    .map(file => [file, read(join(dir, file))]));
  const cpu = cpuEquivalents(limits['cpu.max']);
  require(cpu === 2, `cpu.max must be exactly 2 CPU-equivalents; got ${limits['cpu.max']}`);
  require(limits['memory.max'] === String(MEMORY), `memory.max must be ${MEMORY}; got ${limits['memory.max']}`);
  require(limits['memory.swap.max'] === '0', `memory.swap.max must be 0; got ${limits['memory.swap.max']}`);
  require(enoughMemory(limits['memory.high']), `memory.high is tighter than ${MEMORY}: ${limits['memory.high']}`);
  require(cpuCount(limits['cpuset.cpus.effective']) >= 2, `cpuset.cpus.effective has fewer than 2 CPUs: ${limits['cpuset.cpus.effective']}`);
  const ancestors = [];
  for (let ancestor = dirname(dir); ancestor !== root; ancestor = dirname(ancestor)) {
    const cpu = read(join(ancestor, 'cpu.max'));
    require(cpuEquivalents(cpu) >= 2, `ancestor ${ancestor} cpu.max is tighter than 2 CPUs: ${cpu}`);
    for (const file of ['memory.max', 'memory.high']) {
      const limit = read(join(ancestor, file));
      require(enoughMemory(limit), `ancestor ${ancestor} ${file} is tighter than ${MEMORY}: ${limit}`);
    }
    ancestors.push({ path: ancestor.slice(root.length), 'cpu.max': cpu });
  }
  return { dir, path, limits, ancestors, cpuEquivalents: cpu };
}

export function processCgroup(pid, procRoot = '/proc') {
  const lines = read(join(procRoot, String(pid), 'cgroup')).split('\n');
  require(lines.length === 1 && lines[0].startsWith('0::/'), `PID ${pid} is not in a unified cgroup v2 hierarchy`);
  return lines[0].slice(3);
}

export class IsolationError extends Error {}

function statusOf(pid, procRoot = '/proc') {
  return Object.fromEntries(read(join(procRoot, String(pid), 'status')).split('\n').map(row => row.split(/:\s*/, 2)));
}

export function assertDedicatedCgroup(group, procRoot = '/proc') {
  try {
    const driver = processCgroup('self', procRoot);
    require(driver !== group.path && !driver.startsWith(`${group.path}/`),
      `CDP driver shares the browser cgroup: ${driver}`);
    require(read(join(group.dir, 'cgroup.type')) === 'domain', 'Docker cgroup is not a domain');
    require(!readdirSync(group.dir, { withFileTypes: true }).some(entry => entry.isDirectory()),
      'nested groups in the browser cgroup');
    const members = () => read(join(group.dir, 'cgroup.procs')).split(/\s+/).filter(Boolean).map(uint);
    const leader = statusOf(group.leaderPid, procRoot).NSpid?.split(/\s+/).map(uint);
    require(leader?.length >= 2 && leader[0] === group.leaderPid && leader.at(-1) === 1,
      'Docker leader PID is not visible in a separate PID namespace');
    const pids = new Map();
    for (const pid of members()) {
      try {
        const status = statusOf(pid, procRoot);
        const ids = status.NSpid?.split(/\s+/).map(uint);
        const inner = ids?.[leader.length - 1];
        require(ids?.[0] === pid && inner > 0 && !pids.has(inner) && processCgroup(pid, procRoot) === group.path,
          `cannot map PID ${pid} to the browser cgroup and PID namespace`);
        const argv0 = readFileSync(join(procRoot, String(pid), 'cmdline'), 'utf8').split('\0', 1)[0];
        const expected = pid === group.leaderPid ? [group.leaderExecutable] : group.executables;
        const knownZombie = !argv0 && status.State?.startsWith('Z') &&
          expected.some(executable => basename(executable).slice(0, 15) === status.Name);
        require(expected.includes(argv0) || knownZombie,
          `unexpected process in the browser cgroup: PID ${pid} (${argv0 || status.Name})`);
        pids.set(inner, pid);
      } catch (error) {
        if (!['ENOENT', 'ESRCH'].includes(error.code) || members().includes(pid)) throw error;
      }
    }
    require(pids.get(1) === group.leaderPid, 'Docker leader is missing from the browser cgroup');
    return pids;
  } catch (error) {
    throw new IsolationError(error.message, { cause: error });
  }
}

export function assertVersionCli(cli) {
  require(cli === `Google Chrome for Testing ${CHROME.version}`, `expected Chrome for Testing ${CHROME.version}; got ${cli}`);
}

export function assertVersion(cli, cdp) {
  assertVersionCli(cli);
  require(cdp.product === `Chrome/${CHROME.version}`, `CDP browser version mismatch: ${cdp.product}`);
  require(cdp.revision === `@${CHROME.revision}`, `CDP Chromium revision mismatch: ${cdp.revision}`);
}

export const fixturePath = name => join(FIXTURE_ROOT, name);
export const extensionPath = name => posix.join(CONTAINER_FIXTURES, name);

export function assertTab(name, tab) {
  if (name === 'stock') {
    require(tab?.url === 'chrome://new-tab-page/' || tab?.url === 'chrome://newtab/',
      `stock new tab did not open a built-in Chrome page: ${tab?.url}`);
  } else {
    // Chromium's Linux unpacked extension ID hashes the absolute install path.
    const hash = createHash('sha256').update(extensionPath(name)).digest('hex').slice(0, 32);
    const id = hash.replace(/[0-9a-f]/g, digit => String.fromCharCode(97 + parseInt(digit, 16)));
    require(tab?.url === `chrome-extension://${id}/index.html` && tab.control === name,
      `missing ${name} new-tab override: ${tab?.url}`);
  }
  require(tab.width === VIEWPORT.width && tab.height === VIEWPORT.height && tab.dpr === VIEWPORT.deviceScaleFactor &&
    tab.language === LANG && tab.visible, `${name}: incorrect viewport, locale, or visibility: ${JSON.stringify(tab)}`);
}

export function assertSandbox(sandbox, processes, group) {
  require(sandbox.evaluation === 'You are adequately sandboxed.' && sandbox.rows['Layer 1 Sandbox'] === 'Namespace' &&
    ['PID namespaces', 'Network namespaces', 'Seccomp-BPF sandbox', 'Seccomp-BPF sandbox supports TSYNC']
      .every(label => sandbox.rows[label] === 'Yes'), `Chrome sandbox not adequate: ${JSON.stringify(sandbox.rows)}`);
  const hostProcesses = assertChromeCgroup(processes, group);
  const browserId = hostProcesses.find(p => p.type === 'browser')?.id;
  require(browserId, 'Chrome browser PID could not be verified');
  const browser = statusOf(browserId);
  require(browser.Seccomp === '2' && Number(browser.Seccomp_filters) > 0 && browser.NoNewPrivs === '1',
    'container seccomp/no-new-privileges not active or not observable');
  const renderers = hostProcesses.filter(p => p.type === 'renderer').map(p => statusOf(p.id));
  require(renderers.length && renderers.every(p => p.Seccomp === '2' && p.NoNewPrivs === '1' &&
    Number(p.Seccomp_filters) > Number(browser.Seccomp_filters) &&
    p.NSpid?.split(/\s+/).length > browser.NSpid?.split(/\s+/).length), 'renderer lacks separately observable Chrome sandbox filters or PID namespace');
}

export function assertChromeCgroup(processes, group) {
  const pids = assertDedicatedCgroup(group);
  if (!processes.length) throw new IsolationError('Chrome process cgroup membership is unavailable');
  return processes.map(process => {
    const id = pids.get(process.id);
    if (!id || id === group.leaderPid) {
      throw new IsolationError(`${process.type} PID ${process.id} is outside the measurement cgroup`);
    }
    return { ...process, id };
  });
}

const counters = (dir, file) => Object.fromEntries(read(join(dir, file)).split('\n')
  .map(line => { const [name, value] = line.split(' '); return [name, uint(value)]; }));
export const memoryCurrent = group => uint(read(join(group.dir, 'memory.current')));
export function readMemoryEvents(group) {
  const events = counters(group.dir, 'memory.events');
  require([events.oom, events.oom_kill].every(Number.isFinite), 'incomplete cgroup memory.events');
  return events;
}
export function readCounters(group) {
  const cpu = counters(group.dir, 'cpu.stat');
  const memoryEvents = readMemoryEvents(group);
  const memoryCurrentBytes = memoryCurrent(group);
  const kernelPeakBytes = uint(read(join(group.dir, 'memory.peak')));
  require([cpu.usage_usec, cpu.nr_throttled, cpu.throttled_usec,
    memoryCurrentBytes, kernelPeakBytes].every(Number.isFinite), 'incomplete cgroup accounting');
  return { cpu, memoryEvents, memoryCurrentBytes, kernelPeakBytes };
}
