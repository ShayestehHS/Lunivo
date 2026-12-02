import { ConfigError, isThemeMode, type Config } from '../core/config.js';
import { PreferenceError, readPreferences, saveTheme, watchPreferences } from '../storage/preferences.js';

performance.mark('lunivo:startup');

const root = document.documentElement;
const control = document.querySelector<HTMLSelectElement>('#theme')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
let revision = 0;
let changes = 0;
let pending = false;

function render(value: Config | Error): void {
  const theme = value instanceof Error ? 'system' : value.theme;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
  control.value = theme;

  if (value instanceof Error) {
    root.dataset.storage = 'unavailable';
    status.textContent = value instanceof ConfigError && value.code === 'future'
      ? 'These settings need a newer version of Lunivo.'
      : 'Theme settings could not be read.';
  } else {
    revision = value.revision;
    root.dataset.storage = 'ready';
    status.textContent = '';
  }
  control.disabled = pending || value instanceof Error;
}

async function refresh(): Promise<void> {
  const observed = changes;
  let value: Config | Error;
  try {
    value = await readPreferences();
  } catch (error) {
    value = error as Error;
  }
  if (observed === changes) render(value);
}

control.addEventListener('change', async () => {
  const theme = control.value;
  if (pending || !isThemeMode(theme)) return;
  const observed = changes;
  pending = control.disabled = true;
  try {
    const value = await saveTheme(theme, revision);
    if (observed === changes) render(value);
  } catch (error) {
    await refresh();
    if (root.dataset.storage === 'ready') {
      status.textContent = error instanceof PreferenceError && error.code === 'conflict'
        ? 'Another tab changed the theme. Choose again to override it.'
        : 'Theme could not be saved.';
    }
  } finally {
    pending = false;
    control.disabled = root.dataset.storage !== 'ready';
  }
});

watchPreferences(value => {
  changes++;
  render(value);
});

await refresh();
performance.mark('lunivo:ready');
performance.measure('lunivo:startup-to-ready', 'lunivo:startup', 'lunivo:ready');
