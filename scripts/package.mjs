import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const run = (command, args) => execFileSync(command, args, { encoding: 'utf8' }).trim();
const source = 'dist/unpacked';
const chrome = process.env.LUNIVO_CHROME ?? chromium.executablePath();
const browserVersion = run(chrome, ['--version']);
const sourcePaths = ['src', 'scripts', 'tests', 'package.json', 'package-lock.json', 'tsconfig.json', 'benchmarks/budgets.json', 'CHANGELOG.md'];
const provenance = () => ({
  gitCommit: run('git', ['rev-parse', 'HEAD']),
  workingTreeInputs: run('git', ['status', '--porcelain', '--untracked-files=normal', '--', ...sourcePaths]) !== '',
});
const buildSource = provenance();
for (const script of ['check', 'test']) {
  execFileSync(process.execPath, [process.env.npm_execpath, 'run', script], {
    env: { ...process.env, LUNIVO_CHROME: chrome }, stdio: 'inherit',
  });
}

async function files(dir, prefix = '') {
  const paths = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) paths.push(...await files(join(dir, entry.name), `${path}/`));
    else if (entry.isFile()) paths.push(path);
    else throw new Error(`Unexpected artifact type: ${path}`);
  }
  return paths.sort();
}

const paths = await files(source);
const sizes = { javascript: 0, wallpaperStartupJavaScript: 0, css: 0, deferredJavaScript: 0, deferredCss: 0 };
for (const path of paths) {
  if (path.endsWith('.js')) {
    const bucket = /^wallpapers\/(view|store|rotation)\.js$/.test(path) ? 'wallpaperStartupJavaScript'
      : /^(settings|wallpapers)\//.test(path) ? 'deferredJavaScript' : 'javascript';
    sizes[bucket] += (await readFile(join(source, path))).length;
  }
  if (path.endsWith('.css')) sizes[path.startsWith('settings/') ? 'deferredCss' : 'css'] += (await readFile(join(source, path))).length;
}
const budgets = JSON.parse(await readFile('benchmarks/budgets.json', 'utf8'));
if (sizes.javascript + sizes.wallpaperStartupJavaScript >= budgets.startup_uncompressed_javascript_bytes_exclusive || sizes.css >= budgets.startup_uncompressed_css_bytes_exclusive) {
  throw new Error(`Extension assets exceed the startup size limits: ${JSON.stringify(sizes)}`);
}

const { version } = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'));
const changelog = await readFile('CHANGELOG.md');
const latest = 'releases/latest';
await mkdir('releases', { recursive: true });
const workspace = await mkdtemp('releases/.lunivo-');
const stage = join(workspace, 'next');
const previous = join(workspace, 'previous');
let displaced = false;
try {
  await cp(source, join(stage, 'unpacked'), { recursive: true });
  execFileSync('python3', ['-c', `
from pathlib import Path
from sys import argv
from zipfile import ZipFile
out = Path(argv[1])
with ZipFile(out / 'lunivo.zip', 'w') as archive:
    for path in argv[2:]:
        archive.writestr(path, (out / 'unpacked' / path).read_bytes())
`, stage, ...paths], { stdio: 'inherit' });
  const info = {
    version, ...buildSource, buildDate: new Date().toISOString(), phase: 3,
    verification: { status: 'passed', commands: ['npm run check', 'npm test'], browserVersion, sizes },
    limitations: ['Unpacked test build; not a Chrome Web Store release.', 'Online Discover and advanced transitions are not included.', 'Absolute performance budgets have not been qualified.'],
  };
  await writeFile(join(stage, 'build-info.json'), `${JSON.stringify(info, null, 2)}\n`);
  await writeFile(join(stage, 'CHANGELOG.md'), changelog);
  const checksums = await Promise.all((await files(stage)).map(async path => {
    const digest = createHash('sha256').update(await readFile(join(stage, path))).digest('hex');
    return `${digest}  ${path}`;
  }));
  await writeFile(join(stage, 'SHA256SUMS'), `${checksums.join('\n')}\n`);

  try {
    await rename(latest, previous);
    displaced = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  try {
    await rename(stage, latest);
  } catch (error) {
    if (displaced) {
      await rename(previous, latest);
      displaced = false;
    }
    throw error;
  }
  displaced = false;
  console.log(`Verified ${latest}: ${sizes.javascript} bytes JS, ${sizes.css} bytes CSS; ${browserVersion}`);
} finally {
  // If rollback itself failed, keep the last verified build recoverable.
  if (!displaced) await rm(workspace, { recursive: true, force: true });
}
