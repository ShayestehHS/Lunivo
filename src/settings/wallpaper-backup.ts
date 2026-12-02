import { prepareWallpaper } from '../wallpapers/import.js';
import { archiveSnapshot, replaceLibrary } from '../wallpapers/library.js';
import type { State } from '../wallpapers/store.js';

const mib = 1024 * 1024;
const invalid = 'This is not a valid Lunivo wallpaper archive.';

export async function exportWallpapers(): Promise<Blob> {
  const { state, assets, files } = await archiveSnapshot();
  const originals = new Map(files.map(file => [file.id, file.original]));
  const header = JSON.stringify({ version: 1, state, assets });
  const metadata = new TextEncoder().encode(header);
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, metadata.length);
  const parts: BlobPart[] = [size.buffer, metadata];
  for (const asset of assets) {
    const original = originals.get(asset.id);
    if (!original) throw Error('A wallpaper original is missing.');
    parts.push(original);
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error(invalid);
  return input as Record<string, unknown>;
}
function text(input: unknown, length: number): string {
  if (typeof input !== 'string' || !input || input.length > length) throw Error(invalid);
  return input;
}
function int(input: unknown, min: number, max: number): number {
  if (typeof input !== 'number' || !Number.isSafeInteger(input) || input < min || input > max) throw Error(invalid);
  return input;
}
function flag(input: unknown): boolean {
  if (typeof input !== 'boolean') throw Error(invalid);
  return input;
}
function choose<T extends string>(input: unknown, ...choices: T[]): T {
  if (!choices.includes(input as T)) throw Error(invalid);
  return input as T;
}
function array(input: unknown): unknown[] {
  if (!Array.isArray(input)) throw Error(invalid);
  return input;
}
function references(input: unknown, allowed: Set<string>): string[] {
  return [...new Set(array(input).map(id => text(id, 64)))].filter(id => allowed.has(id));
}

export async function restoreWallpapers(archive: File, signal: AbortSignal, progress: (done: number, total: number) => void): Promise<void> {
  if (archive.size < 5 || archive.size > 2001 * mib) throw Error(invalid);
  const size = new DataView(await archive.slice(0, 4).arrayBuffer()).getUint32(0);
  if (size === 0 || size > 4 * mib || 4 + size > archive.size) throw Error(invalid);
  const header = object(JSON.parse(await archive.slice(4, 4 + size).text()));
  if (header.version !== 1) throw Error(invalid);
  const state = object(header.state);
  const rotation = object(state.rotation);
  const look = object(state.look);
  const collections = array(state.collections).map(value => {
    const item = object(value);
    const id = text(item.id, 64);
    if (!/^[\da-f-]{36}$/.test(id)) throw Error(invalid);
    return { id, name: text(item.name, 64) };
  });
  const groupIds = new Set(collections.map(group => group.id));
  if (groupIds.size !== collections.length) throw Error(invalid);
  const assets = array(header.assets);
  const entries = [];
  const ids = new Set<string>();
  let offset = 4 + size;
  let bytes = 0;
  for (const [index, raw] of assets.entries()) {
    signal.throwIfAborted();
    const item = object(raw);
    const id = text(item.id, 64);
    const name = text(item.name, 255);
    const size = int(item.originalBytes, 1, 32 * mib);
    if (offset + size > archive.size || ids.has(id)) throw Error(invalid);
    const entry = await prepareWallpaper(new File([archive.slice(offset, offset + size)], name), signal);
    if (entry.asset.id !== id) throw Error('Archive does not match the saved image checksum.');
    entry.asset.added = int(item.added, 0, Number.MAX_SAFE_INTEGER);
    entry.asset.favorite = flag(item.favorite);
    entry.asset.collections = references(item.collections, groupIds);
    entries.push(entry);
    ids.add(id);
    offset += size;
    bytes += entry.asset.bytes;
    if (bytes > 2000 * mib) throw Error('The restored library exceeds 2,000 MiB.');
    progress(index + 1, assets.length);
  }
  if (offset !== archive.size) throw Error(invalid);
  const next: State = {
    key: 'library', selected: typeof state.selected === 'string' && ids.has(state.selected) ? state.selected : '',
    seen: references(state.seen, ids), last: int(state.last, 0, Number.MAX_SAFE_INTEGER), bytes, limit: int(state.limit, mib, 2000 * mib), collections,
    rotation: { mode: choose(rotation.mode, 'manual', 'new-tab', 'startup', 'minute', 'interval', 'daily', 'weekly'), minutes: int(rotation.minutes, 1, 1440),
      order: choose(rotation.order, 'sequential', 'random', 'shuffle'), source: choose(rotation.source, 'library', 'favorites', 'collections'),
      collections: references(rotation.collections, groupIds), sync: flag(rotation.sync) },
    look: { dim: int(look.dim, 25, 90), fit: choose(look.fit, 'cover', 'contain'), position: choose(look.position, 'center', 'top', 'bottom'), fade: flag(look.fade) },
  };
  await replaceLibrary(next, entries, signal);
}
