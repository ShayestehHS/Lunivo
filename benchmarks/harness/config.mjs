import { fileURLToPath } from 'node:url';

export const CHROME = Object.freeze({
  path: '/opt/chrome-linux64/chrome',
  version: '158.0.8127.88',
  mainPosition: '1727472',
  revision: '0cefb18236a23db1ebb6b2bc040fbbaf8cbe759e',
});
export const IMAGE = 'lunivo-phase0';
export const MEMORY = 2 ** 31;
export const SHM = 512 * 2 ** 20;
export const SEED = 0x4c554e49;
export const DISPLAY = ':99';
export const FRAMEBUFFER = '1440x900x24';
export const REFRESH_HZ = 60;
export const VIEWPORT = Object.freeze({ width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
export const LANG = 'en-US';
export const DELAY_MS = 350;
export const FIXTURES = Object.freeze(['stock', 'minimal', 'known-event']);
export const FIXTURE_ROOT = fileURLToPath(new URL('../fixtures/', import.meta.url));
export const CONTAINER_FIXTURES = '/work/benchmarks/fixtures';
export const CONTAINER_PROFILES = '/run/lunivo-profiles';
export const FLAGS = Object.freeze([
  '--no-first-run', '--no-default-browser-check', '--enable-automation', '--remote-debugging-pipe',
  '--ozone-platform=x11', '--use-gl=angle', '--use-angle=swiftshader',
  '--window-position=0,0', '--window-size=1440,900', `--lang=${LANG}`, `--accept-lang=${LANG}`,
]);
