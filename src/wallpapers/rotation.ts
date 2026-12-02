export type Rotation = {
  mode: 'manual' | 'new-tab' | 'startup' | 'minute' | 'interval' | 'daily' | 'weekly';
  minutes: number;
  order: 'sequential' | 'random' | 'shuffle';
  source: 'library' | 'favorites' | 'collections';
  collections: string[];
  sync: boolean;
};
export type Cause = 'new-tab' | 'startup' | 'timer';

export function intervalOf({ mode, minutes }: Pick<Rotation, 'mode' | 'minutes'>): number {
  switch (mode) {
    case 'minute': return 60_000;
    case 'interval': return minutes * 60_000;
    case 'daily': return 86_400_000;
    case 'weekly': return 604_800_000;
    default: return 0;
  }
}

export function shouldRotate(settings: Pick<Rotation, 'mode' | 'minutes'>, cause: Cause, last: number, now: number): boolean {
  if (settings.mode === 'new-tab' || settings.mode === 'startup') return settings.mode === cause;
  const interval = intervalOf(settings);
  return interval > 0 && (now < last || now - last >= interval);
}

export function pickWallpaper(ids: readonly string[], selected: string, seen: string[], order: Rotation['order'], random = Math.random) {
  if (!ids.length) return { selected, seen: [] };
  if (order === 'sequential') return { selected: ids[(ids.indexOf(selected) + 1) % ids.length]!, seen: [] };
  const history = order === 'shuffle' ? new Set(seen) : null;
  if (history && selected) history.add(selected);
  let choices = ids.filter(id => id !== selected && !history?.has(id));
  if (!choices.length) {
    history?.clear();
    choices = ids.length > 1 ? ids.filter(id => id !== selected) : [...ids];
  }
  const next = choices[Math.floor(random() * choices.length)]!;
  if (history) history.add(next);
  return { selected: next, seen: history ? [...history] : [] };
}
