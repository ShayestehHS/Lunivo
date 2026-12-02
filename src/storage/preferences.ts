import { decodeConfig, mergeDashboard, PreferenceError, type Config } from '../core/config.js';

const key = 'preferences';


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

export async function saveDashboard(base: Config, draft: Config): Promise<Config> {
  return navigator.locks.request('lunivo:preferences', async () => {
    const current = await readPreferences();
    const merged = mergeDashboard(base, draft, current);
    if (JSON.stringify(merged) === JSON.stringify(current)) return current;
    if (current.revision === Number.MAX_SAFE_INTEGER) throw new PreferenceError('exhausted');
    const next = decodeConfig({ ...merged, revision: current.revision + 1 });
    await chrome.storage.local.set({ [key]: next });
    return next;
  });
}
