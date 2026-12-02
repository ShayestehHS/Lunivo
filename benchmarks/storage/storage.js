import { openDB } from '/idb.js';

const req = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const done = tx => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = tx.onerror = () => reject(tx.error || new Error('transaction aborted')); });

const isProtected = record => record.saved || record.favorite || record.collections.length > 0;
const isEvictable = record => record.temporary && !isProtected(record);

export async function openStore(mode) {
  const name = `t7-${mode}`;
  let db;
  if (mode === 'wrapper') {
    db = await openDB(name, 1, { upgrade(db) { db.createObjectStore('meta', { keyPath: 'hash' }); db.createObjectStore('bytes'); } });
  } else {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('meta', { keyPath: 'hash' }); request.result.createObjectStore('bytes'); };
    db = await req(request);
  }
  const wrap = mode === 'wrapper';
  const root = mode === 'opfs' ? await (await navigator.storage.getDirectory()).getDirectoryHandle(name, {create:true}) : null;
  const cache = mode === 'cache' ? await caches.open(name) : null;
  const key = hash => new URL(`/t7-blob/${hash}`, location.origin).href;
  async function all() {
    const tx = db.transaction('meta', 'readonly');
    const result = tx.objectStore('meta').getAll();
    return wrap ? await result : await req(result);
  }
  async function externalPut(hash, blob) {
    if (root) { const file = await root.getFileHandle(hash, {create:true}); const writer = await file.createWritable(); await writer.write(blob); await writer.close(); }
    else await cache.put(key(hash), new Response(blob));
  }
  async function externalDelete(hash) {
    if (root) await root.removeEntry(hash).catch(e => { if (e.name !== 'NotFoundError') throw e; });
    else await cache.delete(key(hash));
  }
  async function externalKeys() {
    if (root) { const keys = []; for await (const name of root.keys()) keys.push(name); return keys; }
    return (await cache.keys()).map(request => new URL(request.url).pathname.split('/').pop());
  }
  async function read(hash) {
    if (root) { try { return await (await root.getFileHandle(hash)).getFile(); } catch (e) { if (e.name === 'NotFoundError') return null; throw e; } }
    if (cache) { const response = await cache.match(key(hash)); return response ? await response.blob() : null; }
    const tx = db.transaction('bytes', 'readonly'); const result = tx.objectStore('bytes').get(hash); return (wrap ? await result : await req(result)) || null;
  }
  async function commit(record, blob, remove = false) {
    const tx = db.transaction(['meta', 'bytes'], 'readwrite');
    const finished = wrap ? tx.done : done(tx);
    const meta = tx.objectStore('meta'), bytes = tx.objectStore('bytes');
    if (remove) { meta.delete(record.hash); if (!root && !cache) bytes.delete(record.hash); }
    else { meta.put(record); if (blob && !root && !cache) bytes.put(blob, record.hash); }
    await finished;
  }
  const locked = fn => navigator.locks.request(name, fn);
  async function recoverUnlocked() {
    if (!root && !cache) return;
    const published = new Set((await all()).map(x => x.hash));
    for (const hash of await externalKeys()) if (!published.has(hash)) await externalDelete(hash);
  }
  return {
    close() { db.close(); }, all, read,
    recover: () => locked(recoverUnlocked),
    async import(blob, collection, options = {}) {
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), b => b.toString(16).padStart(2, '0')).join('');
      return locked(async () => {
        if (options.signal?.aborted) throw new DOMException('Import cancelled', 'AbortError');
        const existing = (await all()).find(x => x.hash === hash);
        if (existing) {
          if (collection != null && !existing.collections.includes(collection)) existing.collections.push(collection);
          existing.saved ||= !!options.saved;
          existing.favorite ||= !!options.favorite;
          existing.temporary &&= !isProtected(existing);
          await commit(existing);
          return hash;
        }
        const record = { hash, collections:collection == null ? [] : [collection], favorite:!!options.favorite, saved:!!options.saved, temporary:!!options.temporary, last:options.last ?? 0, size:blob.size, thumbnail:options.thumbnail || null };
        record.temporary &&= !isProtected(record);
        if (root || cache) {
          await externalPut(hash, blob);
          if (options.fail === 'crash') throw new Error('injected crash after blob');
          try {
            if (options.signal?.aborted || options.fail === 'cancel') throw new DOMException('Import cancelled', 'AbortError');
            if (options.fail === 'quota') throw new DOMException('Injected quota failure', 'QuotaExceededError');
            await commit(record);
          } catch (e) { await externalDelete(hash); throw e; }
        } else {
          if (options.fail === 'cancel') throw new DOMException('Import cancelled', 'AbortError');
          if (options.fail === 'quota') throw new DOMException('Injected quota failure', 'QuotaExceededError');
          await commit(record, blob);
        }
        return hash;
      });
    },
    async promote(hash) { return locked(async () => { const row = (await all()).find(x => x.hash === hash); row.favorite = true; await commit(row); }); },
    async evict(bytesNeeded, beforeDelete) {
      let freed = 0; const deleted = [];
      while (freed < bytesNeeded) {
        const candidate = (await all()).filter(isEvictable).sort((a,b) => a.last - b.last || a.hash.localeCompare(b.hash))[0];
        if (!candidate) return { deleted, freed, paused:true, shortage:bytesNeeded-freed };
        if (beforeDelete) await beforeDelete(candidate);
        await locked(async () => {
          const current = (await all()).find(x => x.hash === candidate.hash);
          if (!current || !isEvictable(current)) return;
          await commit(current, null, true);
          if (root || cache) await externalDelete(current.hash);
          deleted.push(current.hash); freed += current.size;
        });
      }
      return { deleted, freed, paused:false, shortage:0 };
    },
    async physicalKeys() { if (root || cache) return externalKeys(); const tx = db.transaction('bytes', 'readonly'); const r = tx.objectStore('bytes').getAllKeys(); return wrap ? await r : await req(r); },
  };
}
