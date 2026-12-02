import { decodeConfig, type Config, type ThemeMode } from '../core/config.js';

const key = 'preferences';

export class PreferenceError extends Error {
  constructor(readonly code: 'conflict' | 'exhausted') {
    super(code === 'conflict' ? 'Preferences changed in another tab' : 'Preferences reached their revision limit');
  }
}

export async function readPreferences(): Promise<Config> {
  return decodeConfig((await chrome.storage.local.get(key))[key]);
}

export function watchPreferences(onChange: (value: Config | Error) => void): void {
  chrome.storage.local.onChanged.addListener(changes => {
    const change = changes[key];
    if (!change) return;
    let next: Config | Error;
    try {
      next = decodeConfig(change.newValue);
    } catch (error) {
      next = error as Error;
    }
    onChange(next);
  });
}

export async function saveTheme(theme: ThemeMode, expectedRevision: number): Promise<Config> {
  return navigator.locks.request('lunivo:preferences', async () => {
    const current = await readPreferences();
    if (current.revision !== expectedRevision) throw new PreferenceError('conflict');
    if (current.theme === theme) return current;
    if (current.revision === Number.MAX_SAFE_INTEGER) throw new PreferenceError('exhausted');
    const next = decodeConfig({ version: 1, revision: current.revision + 1, theme });
    await chrome.storage.local.set({ [key]: next });
    return next;
  });
}
