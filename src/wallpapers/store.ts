import { pickWallpaper, shouldRotate, type Cause, type Rotation } from './rotation.js';

export const signal = 'lunivo:wallpapers';
const mib = 1024 * 1024;
export type Asset = { id: string; name: string; width: number; height: number; bytes: number; originalBytes: number; added: number; favorite: boolean; collections: string[] };
export type Files = { id: string; original: Blob; display: Blob; compact: Blob; thumbnail: Blob };
export type State = {
  key: 'library'; selected: string; seen: string[]; last: number; bytes: number; limit: number;
  rotation: Rotation; collections: { id: string; name: string }[];
  look: { dim: number; fit: 'cover' | 'contain'; position: 'center' | 'top' | 'bottom'; fade: boolean };
};
const defaults = (): State => ({ key: 'library', selected: '', seen: [], last: 0, bytes: 0, limit: 250 * mib,
  rotation: { mode: 'manual', minutes: 15, order: 'shuffle', source: 'library', collections: [], sync: true },
  collections: [], look: { dim: 48, fit: 'cover', position: 'center', fade: true } });

export function result<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
let opening: Promise<IDBDatabase> | undefined;
function database(): Promise<IDBDatabase> {
  if (opening) return opening;
  const request = indexedDB.open('lunivo-wallpapers', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('state', { keyPath: 'key' });
    request.result.createObjectStore('assets', { keyPath: 'id' });
    request.result.createObjectStore('files', { keyPath: 'id' });
  };
  opening = result(request).then(db => {
    db.onversionchange = () => { db.close(); opening = undefined; };
    return db;
  }, error => { opening = undefined; throw error; });
  return opening;
}

export async function transact<T>(mode: IDBTransactionMode, names: string[], run: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  const tx = (await database()).transaction(names, mode);
  const completed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Wallpaper operation canceled'));
  });
  try {
    const [value] = await Promise.all([run(tx), completed]);
    return value;
  } catch (error) {
    try { tx.abort(); } catch { /* Already ended. */ }
    throw error;
  }
}
export async function snapshot(tx: IDBTransaction): Promise<State> {
  return (await result(tx.objectStore('state').get('library'))) ?? defaults();
}
type ChangeKind = 'manual' | 'auto' | 'library';
function announce(kind: ChangeKind) {
  const token = `${kind}:${crypto.randomUUID()}`;
  localStorage.setItem(signal, token);
  window.dispatchEvent(new CustomEvent(signal, { detail: token }));
}
export function readState(): Promise<State> {
  return transact('readonly', ['state'], snapshot);
}
export function readFiles(id: string): Promise<Files | undefined> {
  return transact('readonly', ['files'], tx => result(tx.objectStore('files').get(id)));
}
export async function change(run: (state: State, assets: IDBObjectStore, files: IDBObjectStore) => boolean | Promise<boolean>, kind: ChangeKind = 'library') {
  // Set a monotone availability hint before the first transaction; it never stores a selection.
  if (localStorage.getItem(signal) === null) localStorage.setItem(signal, '');
  const changed = await transact('readwrite', ['state', 'assets', 'files'], async tx => {
    const state = await snapshot(tx);
    if (!await run(state, tx.objectStore('assets'), tx.objectStore('files'))) return false;
    await result(tx.objectStore('state').put(state));
    return true;
  });
  if (changed) announce(kind);
  return changed;
}
export function rotate(cause: Cause | 'manual') {
  return change(async (state, assets) => {
    const now = Date.now();
    if (cause !== 'manual' && !shouldRotate(state.rotation, cause, state.last, now)) return false;
    const items: Asset[] = await result(assets.getAll());
    const ids = items.filter(item => {
      if (state.rotation.source === 'favorites') return item.favorite;
      if (state.rotation.source === 'collections') return item.collections.some(id => state.rotation.collections.includes(id));
      return true;
    }).sort((a, b) => a.added - b.added).map(item => item.id);
    if (ids.length) Object.assign(state, pickWallpaper(ids, state.selected, state.seen, state.rotation.order));
    state.last = now;
    return true;
  }, cause === 'manual' ? 'manual' : 'auto');
}
