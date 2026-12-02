import { execFileSync } from 'node:child_process';
import { readFileSync, statfsSync } from 'node:fs';
import { cpus, release } from 'node:os';
import { basename } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { IMAGE, SHM } from './config.mjs';
import { assertCgroup, assertDedicatedCgroup, processCgroup } from './preflight.mjs';

const CGROUP_ROOT = '/sys/fs/cgroup';
const DOCKER = ['env', '-u', 'DOCKER_CONTEXT', 'docker', '--host', 'unix:///var/run/docker.sock'];
const SECCOMP = fileURLToPath(new URL('./seccomp.json', import.meta.url));
const IMAGE_ID = /^sha256:[a-f0-9]{64}$/;
const CONTAINER_ID = /^[a-f0-9]{64}$/;

export function docker(args) {
  try {
    return execFileSync(DOCKER[0], [...DOCKER.slice(1), ...args], {
      encoding: 'utf8', timeout: 8_000, stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (error) {
    throw new Error(error.stderr?.trim() || error.message, { cause: error });
  }
}

export function dockerHost() {
  if (process.platform !== 'linux' || process.arch !== 'x64' || process.getuid() === 0 ||
      statfsSync(CGROUP_ROOT).type !== 0x63677270) {
    throw new Error('run the driver as a non-root linux/amd64 host user with cgroup v2');
  }
  if (!readFileSync('/proc/self/mountinfo', 'utf8').split('\n').some(line => {
    const [mount, filesystem] = line.split(' - ');
    const [, , , root, target] = mount.split(' ');
    return root === '/' && target === CGROUP_ROOT && filesystem?.startsWith('cgroup2 ');
  })) throw new Error('the full host cgroup v2 hierarchy is not mounted');
  const host = JSON.parse(docker(['info', '--format', '{"name":{{json .Name}},"kernel":{{json .KernelVersion}},"os":{{json .OperatingSystem}},"architecture":{{json .Architecture}},"version":{{json .ServerVersion}},"cgroupVersion":{{json .CgroupVersion}}}']));
  if (host.cgroupVersion !== '2' || host.architecture !== 'x86_64' || host.kernel !== release()) {
    throw new Error('expected the local linux/amd64 Docker daemon with a visible cgroup v2 hierarchy');
  }
  return { ...host, cpuModel: cpus()[0]?.model };
}

export function browserImage() {
  let image;
  try { image = JSON.parse(docker(['image', 'inspect', IMAGE]))[0]; }
  catch (error) { throw new Error(`pinned browser image ${IMAGE} is not available locally (${error.message}); no image will be pulled`); }
  if (!IMAGE_ID.test(image.Id) || image.Os !== 'linux' || image.Architecture !== 'amd64') {
    throw new Error(`unknown browser image ID or platform for ${IMAGE}`);
  }
  return image.Id;
}

export function assertNoOtherContainers(ids, ownedId) {
  const others = ids.filter(id => id !== ownedId);
  if (others.length) throw new Error(`busy host: ${others.length} unrelated running Docker container(s)`);
  if (ownedId && !ids.includes(ownedId)) throw new Error('owned browser container is not running');
}

function cpuTicks(snapshot) {
  const lines = snapshot.split('\n');
  const aggregate = /^cpu\s+((?:\d+\s+){7}\d+)/.exec(lines[0]);
  const cores = lines.filter(line => /^cpu\d+\s/.test(line)).length;
  if (!aggregate || !cores) throw new Error('host CPU accounting unavailable');
  const ticks = aggregate[1].split(/\s+/).map(Number);
  return { cores, total: ticks.reduce((sum, n) => sum + n, 0), idle: ticks[3] };
}

export function assertQuietCpu(before, after) {
  const a = cpuTicks(before);
  const b = cpuTicks(after);
  const total = b.total - a.total;
  const idle = b.idle - a.idle;
  if (a.cores !== b.cores || !(total > 0 && idle >= 0 && idle <= total)) {
    throw new Error('host CPU accounting changed during quiet check');
  }
  const usedCores = (total - idle) * b.cores / total;
  if (usedCores > 0.5) throw new Error(`busy host: ${usedCores.toFixed(2)} non-idle CPU-equivalents (maximum 0.50)`);
}

export async function assertQuietHost(ownedId) {
  const checkContainers = () => assertNoOtherContainers(docker(['ps', '--no-trunc', '--quiet']).split(/\s+/).filter(Boolean), ownedId);
  checkContainers();
  const before = readFileSync('/proc/stat', 'utf8');
  await sleep(500);
  assertQuietCpu(before, readFileSync('/proc/stat', 'utf8'));
  checkContainers();
}

export function pipeCommand(id, executable, args) {
  // Docker transports stdin/stdout over its local socket. Chrome owns fd 3/4;
  // the setup shell is replaced before the browser accepts CDP.
  return [...DOCKER, 'exec', '-i', id, '/bin/sh', '-c',
    'exec "$@" 3<&0 4>&1 </dev/null >/dev/null', 'lunivo-cdp', executable, ...args];
}

export async function withContainer({ image, executable, args, executables, setup = [] }, run) {
  if (process.getuid() === 0) throw new Error('the browser container must run as non-root');
  if (!IMAGE_ID.test(image)) throw new Error('an immutable local image ID is required');
  const id = docker(['create', '--pull=never', '--platform=linux/amd64', '--cgroupns=private',
    '--network=none', '--cpus=2', '--memory=2g', '--memory-swap=2g', '--shm-size=512m', '--cap-drop=ALL',
    '--security-opt=no-new-privileges', `--security-opt=seccomp=${SECCOMP}`, '--read-only', '--log-driver=none',
    '--user', `${process.getuid()}:${process.getgid()}`, '--entrypoint', executable, ...setup, image, ...args]);
  if (!CONTAINER_ID.test(id)) throw new Error(`Docker did not return an owned container ID: ${id}`);
  let removed = false;
  const cleanup = () => {
    if (!removed) docker(['container', 'rm', '--force', id]);
    removed = true;
  };
  const stop = code => {
    process.exitCode = code;
    try { cleanup(); } catch (error) { console.error(`unable to remove owned container ${id}: ${error.message}`); }
  };
  const interrupt = () => stop(130);
  const terminate = () => stop(143);
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', terminate);
  try {
    docker(['start', id]);
    const leaderPid = Number(docker(['container', 'inspect', '--format', '{{.State.Pid}}', id]));
    if (!Number.isSafeInteger(leaderPid) || leaderPid <= 1) throw new Error('container leader PID unavailable on the host');
    const path = processCgroup(leaderPid);
    if (![id, `docker-${id}.scope`].includes(basename(path))) throw new Error(`cannot link Docker container to host cgroup: ${path}`);
    const group = { ...assertCgroup(CGROUP_ROOT, path), leaderPid, leaderExecutable: executable, executables };
    assertDedicatedCgroup(group);
    const shm = statfsSync(`/proc/${leaderPid}/root/dev/shm`);
    if (shm.type !== 0x1021994 || shm.bsize * shm.blocks !== SHM) throw new Error(`/dev/shm must be a ${SHM}-byte tmpfs`);
    return await run({ ...group, shmBytes: SHM }, id);
  } finally {
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', terminate);
    cleanup();
  }
}
