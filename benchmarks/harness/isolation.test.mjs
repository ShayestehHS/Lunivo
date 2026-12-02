import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import * as preflight from './preflight.mjs';

const path = `/system.slice/docker-${'a'.repeat(64)}.scope`;
const chrome = '/opt/chrome-linux64/chrome';
const display = '/usr/bin/Xvfb';

function procFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'lunivo-isolation-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const procRoot = join(root, 'proc');
  const dir = join(root, 'cgroup');
  mkdirSync(dir);
  writeFileSync(join(dir, 'cgroup.type'), 'domain\n');
  const group = { path, dir, leaderPid: 123, leaderExecutable: display, executables: [chrome] };
  const members = (pids) => writeFileSync(join(dir, 'cgroup.procs'), pids.join('\n'));
  const proc = (pid, cgroup, executable, nspid) => {
    const dir = join(procRoot, String(pid));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'cgroup'), `0::${cgroup}\n`);
    writeFileSync(join(dir, 'cmdline'), `${executable}\0`);
    writeFileSync(join(dir, 'status'), `Name:\t${executable.split('/').at(-1)}\nState:\tS (sleeping)\nNSpid:\t${nspid}\n`);
  };
  proc('self', '/user.slice/driver.scope', '/usr/bin/node', '100');
  proc(123, path, display, '123\t1');
  proc(124, path, chrome, '124\t22');
  proc(125, path, chrome, '125\t23\t1');
  members([123, 124, 125]);
  return { group, procRoot, members, proc };
}

test('resolves container CDP PIDs to host PIDs even with nested Chrome namespaces', t => {
  const { group, procRoot } = procFixture(t);
  const pids = preflight.assertDedicatedCgroup(group, procRoot);
  assert.equal(pids.get(1), 123);
  assert.equal(pids.get(22), 124);
  assert.equal(pids.get(23), 125);
});

test('refuses equal and nested driver cgroups, subgroups, and unexpected members', t => {
  const { group, procRoot, members, proc } = procFixture(t);
  for (const driverGroup of [path, `${path}/driver`]) {
    proc('self', driverGroup, '/usr/bin/node', '100');
    assert.throws(() => preflight.assertDedicatedCgroup(group, procRoot), /driver shares the browser cgroup/);
  }
  proc('self', '/system.slice/driver.scope', '/usr/bin/node', '100');
  assert.equal(preflight.assertDedicatedCgroup(group, procRoot).get(1), 123);
  proc(126, path, '/usr/bin/node', '126\t24');
  members([123, 124, 125, 126]);
  assert.throws(() => preflight.assertDedicatedCgroup(group, procRoot), /unexpected.*126.*node/);
  members([123, 124, 125]);
  mkdirSync(join(group.dir, 'unexpected.scope'));
  assert.throws(() => preflight.assertDedicatedCgroup(group, procRoot), /nested/);
});

test('refuses a shared daemon and sustained host load even on a many-core host', async () => {
  const { assertNoOtherContainers, assertQuietCpu } = await import('./isolation.mjs');
  assert.throws(() => assertNoOtherContainers(['owned', 'other'], 'owned'), /busy host/);
  assertNoOtherContainers(['owned'], 'owned');
  const snapshot = (user, idle) => `cpu  ${user} 0 0 ${idle} 0 0 0 0 0 0\n` +
    Array.from({ length: 8 }, (_, cpu) => `cpu${cpu}  0 0 0 0`).join('\n');
  assert.throws(() => assertQuietCpu(snapshot(100, 800), snapshot(200, 1500)), /busy host/);
  assertQuietCpu(snapshot(100, 800), snapshot(120, 1580));
  assert.throws(() => assertQuietCpu('not /proc/stat', snapshot(200, 1500)), /CPU accounting/);
});

test('the common CLI refuses an unimplemented suite before creating an output directory', t => {
  const path = new URL('./run.mjs', import.meta.url);
  const dir = mkdtempSync(join(tmpdir(), 'lunivo-cli-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const out = join(dir, 'output');
  const result = spawnSync(process.execPath, [path.pathname, '--suite', 'frameworks', '--mode', 'smoke', '--out', out], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /suite not implemented: frameworks/);
  assert.equal(result.stdout, '');
  assert.equal(existsSync(out), false);
});

const probeImage = process.env.LUNIVO_TOPOLOGY_PROBE_IMAGE;
test('cached Debian: dedicated cgroup and offline bidirectional stdio', { skip: !probeImage }, async () => {
  const { docker, pipeCommand, withContainer } = await import('./isolation.mjs');
  assert.match(probeImage, /^sha256:[a-f0-9]{64}$/);
  let owned;
  await withContainer({ image: probeImage, executable: '/bin/sleep', args: ['30'], executables: [] }, async (group, id) => {
    owned = id;
    assert.deepEqual([...preflight.assertDedicatedCgroup(group)], [[1, group.leaderPid]]);
    const config = JSON.parse(docker(['inspect', id]))[0];
    assert.equal(config.HostConfig.Privileged, false);
    assert.equal(config.HostConfig.NetworkMode, 'none');
    assert.equal(config.Config.User, `${process.getuid()}:${process.getgid()}`);
    assert.equal(Object.keys(config.HostConfig.PortBindings ?? {}).length, 0);
    assert.equal(config.HostConfig.ReadonlyRootfs, true);
    assert.deepEqual(config.HostConfig.CapDrop, ['ALL']);
    assert.equal(config.Mounts.length, 0);
    assert.ok(config.HostConfig.SecurityOpt.some(option => option.startsWith('no-new-privileges')));
    assert.ok(config.HostConfig.SecurityOpt.some(option => option.startsWith('seccomp=')));
    const command = pipeCommand(id, '/bin/sh', ['-c', 'exec /bin/cat <&3 >&4']);
    const payload = Buffer.from('one\0two\0');
    const result = spawnSync(command[0], command.slice(1), { input: payload, timeout: 3_000 });
    assert.equal(result.status, 0, String(result.stderr));
    assert.deepEqual(result.stdout, payload);
    assert.deepEqual([...preflight.assertDedicatedCgroup(group)], [[1, group.leaderPid]]);
    console.log(JSON.stringify({ probeImage, cgroup: group.path, limits: group.limits,
      processPid: group.leaderPid, driverCgroup: preflight.processCgroup('self'), shmBytes: group.shmBytes }));
  });
  assert.equal(docker(['container', 'ls', '--all', '--quiet', '--filter', `id=${owned}`]), '');
});
