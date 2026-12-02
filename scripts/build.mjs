import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const output = 'dist/unpacked';
await rm(output, { recursive: true, force: true });
execFileSync(process.execPath, ['node_modules/typescript/bin/tsc'], { stdio: 'inherit' });

const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const { version } = await readJson('package.json');
const manifest = { ...await readJson('src/manifest.json'), version };
await mkdir(`${output}/newtab`, { recursive: true });
await Promise.all([
  writeFile(`${output}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`),
  copyFile('src/newtab/index.html', `${output}/newtab/index.html`),
  copyFile('src/newtab/newtab.css', `${output}/newtab/newtab.css`),
  copyFile('src/settings/editor.css', `${output}/settings/editor.css`),
  copyFile('src/newtab/glacier.webp', `${output}/newtab/glacier.webp`),
]);
