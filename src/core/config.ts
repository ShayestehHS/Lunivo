export type ThemeMode = 'system' | 'light' | 'dark';
export const widgetKinds = ['clock', 'date', 'search', 'bookmarks'] as const;
export type WidgetKind = typeof widgetKinds[number];
export type Bookmark = Readonly<{ id: string; title: string; url: string }>;
export type Widget = Readonly<{
  id: string; version: 1; kind: WidgetKind; title: string; hidden: boolean;
  width: 'normal' | 'wide'; surface: 'inherit' | 'plain' | 'glass';
  links: readonly Bookmark[]; presentation: 'grid' | 'list';
}>;
export type Config = Readonly<{
  version: 2; revision: number; theme: ThemeMode;
  spacing: 'compact' | 'relaxed'; accent: 'sage' | 'sky' | 'amber';
  surface: 'plain' | 'glass'; typeface: 'serif' | 'system'; locked: boolean;
  widgets: readonly Widget[];
}>;

export class ConfigError extends Error {
  constructor(readonly code: 'invalid' | 'future') {
    super(code === 'future' ? 'Unsupported configuration version' : 'Invalid configuration');
  }
}

export class PreferenceError extends Error {
  constructor(readonly code: 'conflict' | 'exhausted', readonly field?: string) {
    super(code === 'conflict' ? 'Preferences changed in another tab' : 'Preferences reached their revision limit');
  }
}

export const labels: Record<WidgetKind, string> = { clock: 'Clock', date: 'Date', search: 'Search', bookmarks: 'Bookmarks' };
const starters: readonly Bookmark[] = [
  { id: 'wikipedia', title: 'Wikipedia', url: 'https://www.wikipedia.org/' },
  { id: 'github', title: 'GitHub', url: 'https://github.com/' },
  { id: 'maps', title: 'Maps', url: 'https://www.google.com/maps' },
  { id: 'archive', title: 'Internet Archive', url: 'https://archive.org/' },
];

export function newWidget(kind: WidgetKind, id: string): Widget {
  return { id, kind, version: 1, title: labels[kind], hidden: false, width: 'normal', surface: 'inherit', links: [], presentation: 'grid' };
}

function defaults(theme: ThemeMode = 'system', revision = 0): Config {
  return { version: 2, revision, theme, spacing: 'relaxed', accent: 'sage', surface: 'plain', typeface: 'system', locked: false,
    widgets: widgetKinds.map(kind => ({ ...newWidget(kind, kind), width: kind === 'clock' || kind === 'date' ? 'wide' : 'normal',
      links: kind === 'bookmarks' ? starters : [] })) };
}

export function safeLink(input: string): string | undefined {
  if (!/^https?:\/\//i.test(input) || input.length > 4096) return;
  try {
    const url = new URL(input);
    if (!url.username && !url.password) return url.href;
  } catch { /* Invalid URL. */ }
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new ConfigError('invalid');
  return value as Record<string, unknown>;
}

function oneOf<T extends string>(value: unknown, ...choices: T[]): T {
  if (!choices.includes(value as T)) throw new ConfigError('invalid');
  return value as T;
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max || !value.trim()) throw new ConfigError('invalid');
  return value;
}

function flag(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new ConfigError('invalid');
  return value;
}

function entries<T extends { id: string }>(value: unknown, max: number, parse: (raw: unknown) => T): T[] {
  if (!Array.isArray(value) || value.length > max) throw new ConfigError('invalid');
  const ids = new Set<string>();
  return value.map(raw => {
    const entry = parse(raw);
    if (ids.has(entry.id)) throw new ConfigError('invalid');
    ids.add(entry.id);
    return entry;
  });
}

export function decodeConfig(raw: unknown): Config {
  if (raw === undefined) return defaults();
  const source = record(raw);
  const { version, revision, theme } = source;
  if (typeof version === 'number' && Number.isSafeInteger(version) && version > 2) throw new ConfigError('future');
  const mode = oneOf(theme, 'system', 'light', 'dark');
  if (!Object.hasOwn(source, 'version') && !Object.hasOwn(source, 'revision')) return defaults(mode);
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) throw new ConfigError('invalid');
  if (version === 1) return defaults(mode, revision);
  if (version !== 2) throw new ConfigError('invalid');
  const widgets = entries(source.widgets, 32, rawWidget => {
    const w = record(rawWidget);
    if (w.version !== 1) throw new ConfigError('invalid');
    const kind = oneOf(w.kind, ...widgetKinds);
    const links = entries(w.links, kind === 'bookmarks' ? 1000 : 0, rawLink => {
      const link = record(rawLink);
      const url = typeof link.url === 'string' && safeLink(link.url);
      if (!url) throw new ConfigError('invalid');
      return { id: text(link.id, 80), title: text(link.title, 160), url };
    });
    return { id: text(w.id, 80), version: 1, kind, title: text(w.title, 80), hidden: flag(w.hidden),
      width: oneOf(w.width, 'normal', 'wide'), surface: oneOf(w.surface, 'inherit', 'plain', 'glass'),
      links, presentation: oneOf(w.presentation, 'grid', 'list') } satisfies Widget;
  });
  return { version: 2, revision, theme: mode, widgets, spacing: oneOf(source.spacing, 'compact', 'relaxed'),
    accent: oneOf(source.accent, 'sage', 'sky', 'amber'), surface: oneOf(source.surface, 'plain', 'glass'),
    typeface: oneOf(source.typeface, 'serif', 'system'), locked: flag(source.locked) };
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
    surface: pick('surface'), locked: pick('locked'), widgets: mergeEntries(base.widgets, draft.widgets, current.widgets, 'widgets', (b, d, c) => {
      if (b.kind !== d.kind || b.kind !== c.kind) return merge(b, d, c, `${b.title}: widget type`);
      const value = <K extends keyof Widget>(key: K) => merge(b[key], d[key], c[key], `${b.title}: ${key}`);
      return { ...c, title: value('title'), hidden: value('hidden'), width: value('width'), surface: value('surface'),
        presentation: value('presentation'), links: mergeEntries(b.links, d.links, c.links, `${b.title}: links`, (before, edited, saved) => ({
          ...saved, title: merge(before.title, edited.title, saved.title, 'Bookmark title'), url: merge(before.url, edited.url, saved.url, 'Bookmark URL'),
        })) };
    }) };
}
