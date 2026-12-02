import { ConfigError, decodeConfig, type Config } from '../core/config.js';
import { readPreferences, saveDashboard, watchPreferences } from '../storage/preferences.js';
import type { Editor } from '../settings/editor.js';
import { dashboard } from './dashboard.js';

performance.mark('lunivo:startup');
const root = document.documentElement;
const open = document.querySelector<HTMLButtonElement>('#settings')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const render = dashboard(document.querySelector<HTMLElement>('#dashboard')!);
const wallpapers = document.querySelector<HTMLButtonElement>('#wallpapers')!;
const wallpaperSignal = 'lunivo:wallpapers';
let wallpaperLoaded = false;
async function loadWallpaper(newTab = false) {
  if (wallpaperLoaded) return;
  wallpaperLoaded = true;
  try {
    // Keep image storage and rotation off the startup path of tabs without a library.
    const { mountWallpaper } = await import('../wallpapers/view.js');
    mountWallpaper(document.querySelector<HTMLElement>('#wallpaper')!, newTab);
  } catch { wallpaperLoaded = false; }
}
window.addEventListener(wallpaperSignal, () => { void loadWallpaper(); });
window.addEventListener('storage', event => { if (event.key === wallpaperSignal && event.newValue) void loadWallpaper(); });
if (localStorage.getItem(wallpaperSignal) !== null) void loadWallpaper(true);
wallpapers.addEventListener('click', async () => {
  wallpapers.disabled = true;
  try {
    // The import worker and library controls are only needed after an explicit click.
    const { openWallpapers } = await import('../settings/wallpapers.js');
    await openWallpapers();
  } catch { status.textContent = 'The wallpaper library could not be opened.'; }
  finally { wallpapers.disabled = false; }
});
let committed: Config | undefined;
let editor: Editor | undefined;
let changes = 0;
let opening = false;

function receive(value: Config | Error): void {
  committed = value instanceof Error ? undefined : value;
  root.dataset.storage = committed ? 'ready' : 'unavailable';
  status.textContent = value instanceof Error
    ? value instanceof ConfigError && value.code === 'future' ? 'These settings need a newer version of Lunivo.' : 'Dashboard settings could not be read.'
    : '';
  open.disabled = !committed || opening;
  if (!editor) render(committed ?? decodeConfig(undefined));
}

open.addEventListener('click', async () => {
  if (editor) { editor.close(); return; }
  if (opening || !committed) return;
  opening = open.disabled = true;
  try {
    // The settings UI must stay off the new-tab startup path.
    const { loadEditorStyles, openEditor } = await import('../settings/editor.js');
    await loadEditorStyles();
    if (!committed) return;
    editor = openEditor(committed, {
      preview: render,
      async apply(base, draft) {
        const saved = await saveDashboard(base, draft);
        if (!committed || committed.revision <= saved.revision) receive(saved);
      },
      close() {
        editor = undefined;
        open.setAttribute('aria-expanded', 'false');
        render(committed ?? decodeConfig(undefined));
        open.focus();
      },
    });
    open.setAttribute('aria-expanded', 'true');
  } catch {
    status.textContent = 'Settings could not be opened.';
  } finally {
    opening = false;
    open.disabled = !committed;
  }
});

watchPreferences(value => { changes++; receive(value); });
const observed = changes;
let initial: Config | Error;
try { initial = await readPreferences(); } catch (error) { initial = error as Error; }
if (changes === observed) receive(initial);
performance.mark('lunivo:ready');
performance.measure('lunivo:startup-to-ready', 'lunivo:startup', 'lunivo:ready');
