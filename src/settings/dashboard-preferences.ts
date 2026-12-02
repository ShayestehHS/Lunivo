import { decodeConfig, type Config, type Widget } from '../core/config.js';
import { preferenceKey, readPreferences } from '../storage/preferences.js';

export class PreferenceError extends Error {
  constructor(readonly code: 'conflict' | 'exhausted', readonly field?: string) {
    super(code === 'conflict' ? 'Preferences changed in another tab' : 'Preferences reached their revision limit');
  }
}

const equal = (a: unknown, b: unknown): boolean => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

function merge<T>(base: T, draft: T, current: T, field: string): T {
  if (equal(base, draft)) return current;
  if (equal(base, current) || equal(draft, current)) return draft;
  throw new PreferenceError('conflict', field);
}

function mergeEntries<T extends { id: string }>(base: readonly T[], draft: readonly T[], current: readonly T[], field: string,
  combine: (base: T, draft: T, current: T) => T): T[] {
  const map = (items: readonly T[]) => new Map(items.map(item => [item.id, item]));
  const before = map(base), edited = map(draft), saved = map(current);
  const surviving = new Map<string, T>();
  for (const id of new Set([...before.keys(), ...edited.keys(), ...saved.keys()])) {
    const b = before.get(id), d = edited.get(id), c = saved.get(id);
    const value = b && d && c ? combine(b, d, c) : merge(b, d, c, field);
    if (value) surviving.set(id, value);
  }
  const ids = (items: readonly T[]) => items.map(item => item.id);
  const common = (id: string) => before.has(id) && edited.has(id) && saved.has(id);
  const order = merge(ids(base).filter(common), ids(draft).filter(common), ids(current).filter(common), `${field} order`);
  // Insert additions beside their nearest surviving predecessor, without changing the merged order of existing items.
  for (const items of [current, draft]) {
    let position = 0;
    for (const { id } of items) {
      if (!surviving.has(id)) continue;
      const previous = order.indexOf(id);
      if (previous >= 0) position = previous + 1;
      else { order.splice(position, 0, id); position++; }
    }
  }
  return order.map(id => surviving.get(id)!);
}

export function mergeDashboard(base: Config, draft: Config, current: Config): Config {
  const pick = <K extends keyof Config>(key: K) => merge(base[key], draft[key], current[key], key);
  return { ...current, theme: pick('theme'), spacing: pick('spacing'), accent: pick('accent'), typeface: pick('typeface'),
    clockFormat: pick('clockFormat'), clockSeconds: pick('clockSeconds'), clockSize: pick('clockSize'),
    dateFormat: pick('dateFormat'), alignment: pick('alignment'),
    surface: pick('surface'), locked: pick('locked'), widgets: mergeEntries(base.widgets, draft.widgets, current.widgets, 'widgets', (b, d, c) => {
      if (b.kind !== d.kind || b.kind !== c.kind) return merge(b, d, c, `${b.title}: widget type`);
      const value = <K extends keyof Widget>(key: K) => merge(b[key], d[key], c[key], `${b.title}: ${key}`);
      return { ...c, title: value('title'), hidden: value('hidden'), width: value('width'), surface: value('surface'),
        presentation: value('presentation'), links: mergeEntries(b.links, d.links, c.links, 'Bookmark title', (before, edited, saved) => ({
          ...saved, title: merge(before.title, edited.title, saved.title, 'Bookmark title'), url: merge(before.url, edited.url, saved.url, 'Bookmark URL'),
        })) };
    }) };
}

export async function saveDashboard(base: Config, draft: Config): Promise<Config> {
  return navigator.locks.request('lunivo:preferences', async () => {
    const current = await readPreferences();
    const merged = mergeDashboard(base, draft, current);
    if (JSON.stringify(merged) === JSON.stringify(current)) return current;
    if (current.revision === Number.MAX_SAFE_INTEGER) throw new PreferenceError('exhausted');
    const next = decodeConfig({ ...merged, revision: current.revision + 1 });
    await chrome.storage.local.set({ [preferenceKey]: next });
    return next;
  });
}
