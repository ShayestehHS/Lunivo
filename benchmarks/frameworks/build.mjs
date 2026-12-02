import { build } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import react from '@vitejs/plugin-react';
import solid from 'vite-plugin-solid';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const output = process.env.LUNIVO_FW_OUT || resolve('dist');
const candidates = ['vanilla', 'svelte', 'solid', 'preact', 'lit', 'react'];
for (const name of candidates) {
  const outDir = resolve(output, name);
  await build({ configFile: false, root: resolve('src'), base: './', plugins: name === 'svelte' ? [svelte()] : name === 'solid' ? [solid()] : name === 'react' ? [react()] : [], build: { outDir, emptyOutDir: true, target: 'chrome120', minify: 'esbuild', assetsInlineLimit: 0, rollupOptions: { input: resolve('src', `${name}.html`) } } });
  await copyFile(resolve(outDir, `${name}.html`), resolve(outDir, 'index.html'));
  await writeFile(resolve(outDir, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: `Lunivo ${name} benchmark`, version: '1.0.0', chrome_url_overrides: { newtab: 'index.html' } }, null, 2));
}
await mkdir(output, { recursive: true });
