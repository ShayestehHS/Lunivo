import { decodeConfig, type Config } from '../core/config.js';

export const preferenceKey = 'preferences';

export async function readPreferences(): Promise<Config> {
  return decodeConfig((await chrome.storage.local.get(preferenceKey))[preferenceKey]);
}

export function watchPreferences(onChange: (value: Config | Error) => void): void {
  chrome.storage.local.onChanged.addListener(changes => {
    const change = changes[preferenceKey];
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
