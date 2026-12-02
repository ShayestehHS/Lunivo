import { change, result, snapshot, transact, type Asset, type Files, type State } from './store.js';
import type { Rotation } from './rotation.js';

export function readLibrary(): Promise<{ state: State; assets: Asset[] }> {
  return transact('readonly', ['state', 'assets'], async tx => ({ state: await snapshot(tx), assets: await result(tx.objectStore('assets').getAll()) }));
}
export function insertWallpaper(meta: Asset, data: Files, abort: AbortSignal) {
  return change(async (state, assets, files) => {
    if (await result(assets.getKey(meta.id))) return false;
    abort.throwIfAborted();
    if (state.bytes + meta.bytes > state.limit) throw new DOMException('Library limit reached. Increase the limit or delete an image.', 'QuotaExceededError');
    await Promise.all([result(assets.add(meta)), result(files.add(data))]);
    state.bytes += meta.bytes;
    return true;
  });
}
export function selectWallpaper(id: string) {
  return change(async (state, assets) => {
    if (id && !await result(assets.getKey(id))) return false;
    state.selected = id;
    state.seen = id ? [id] : [];
    state.last = Date.now();
    return true;
  }, 'manual');
}
export function deleteWallpaper(id: string) {
  return change(async (state, assets, files) => {
    const item: Asset | undefined = await result(assets.get(id));
    if (!item) return false;
    assets.delete(id);
    files.delete(id);
    state.bytes -= item.bytes;
    state.seen = state.seen.filter(value => value !== id);
    if (state.selected === id) { state.selected = ''; state.last = 0; }
    return true;
  }, 'manual');
}
export function editAsset(id: string, edit: { favorite: boolean } | { collection: string; member: boolean }) {
  return change(async (state, assets) => {
    const item: Asset | undefined = await result(assets.get(id));
    if (!item) return false;
    if ('favorite' in edit) item.favorite = edit.favorite;
    else if (!state.collections.some(collection => collection.id === edit.collection)) return false;
    else item.collections = edit.member ? [...new Set([...item.collections, edit.collection])] : item.collections.filter(value => value !== edit.collection);
    await result(assets.put(item));
    return true;
  });
}
export function updateCollection(id: string, name: string) {
  return change(async (state, assets) => {
    const collection = state.collections.find(item => item.id === id);
    if (name) {
      if (collection) collection.name = name;
      else state.collections.push({ id, name });
    } else if (collection) {
      state.collections = state.collections.filter(item => item.id !== id);
      state.rotation.collections = state.rotation.collections.filter(value => value !== id);
      const items: Asset[] = await result(assets.getAll());
      for (const item of items) if (item.collections.includes(id)) {
        item.collections = item.collections.filter(value => value !== id);
        assets.put(item);
      }
    } else return false;
    return true;
  });
}
export function archiveSnapshot(): Promise<{ state: State; assets: Asset[]; files: Files[] }> {
  return transact('readonly', ['state', 'assets', 'files'], async tx => ({
    state: await snapshot(tx), assets: await result(tx.objectStore('assets').getAll()), files: await result(tx.objectStore('files').getAll()),
  }));
}
export async function replaceLibrary(next: State, entries: { asset: Asset; files: Files }[], abort: AbortSignal) {
  if (next.rotation.mode === 'startup') await chrome.storage.session.set({ wallpaperStartup: true });
  return change(async (state, assets, files) => {
    abort.throwIfAborted();
    await Promise.all([result(assets.clear()), result(files.clear())]);
    for (const entry of entries) { assets.add(entry.asset); files.add(entry.files); }
    Object.assign(state, next);
    return true;
  }, 'manual');
}
export async function saveLibrarySettings(patch: { limit?: number; rotation?: Rotation; look?: State['look'] }) {
  if (patch.rotation?.mode === 'startup') await chrome.storage.session.set({ wallpaperStartup: true });
  return change(async state => {
    if (patch.limit !== undefined) state.limit = patch.limit;
    if (patch.rotation) {
      state.rotation = { ...patch.rotation, collections: patch.rotation.collections.filter(id => state.collections.some(group => group.id === id)) };
      state.last = Date.now();
      state.seen = state.selected ? [state.selected] : [];
    }
    if (patch.look) state.look = patch.look;
    return true;
  });
}
