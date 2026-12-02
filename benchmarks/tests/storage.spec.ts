import { test, expect, chromium } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { readFile, mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

const driver = process.env.LUNIVO_DRIVER || readFileSync(path.resolve(__dirname, '../../.superpowers/sdd/phase-0/driver-path'), 'utf8').trim();
const deps = process.env.T7_DEPS || '/dev/shm/lunivo-t7-deps';
const root = path.resolve(__dirname, '../storage');
const output = path.resolve(__dirname, '../reports/phase0-functional/storage');
let server: Server, base: string;

test.beforeAll(async () => {
  await mkdir(output, {recursive:true});
  server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost').pathname;
    const files: Record<string,string> = {'/storage.js':path.join(root,'storage.js'), '/idb.js':path.join(deps,'node_modules/idb/build/index.js')};
    for (const size of ['hd','4k','8k']) files[`/${size}.png`] = path.join(driver,'images',`${size}.png`);
    if (url === '/') { res.writeHead(200, {'Content-Type':'text/html'}).end('<!doctype html><title>T7</title>'); return; }
    if (!files[url]) { res.writeHead(404).end(); return; }
    try { res.writeHead(200, {'Content-Type':url.endsWith('.js') ? 'text/javascript':'image/png'}).end(await readFile(files[url])); } catch { res.writeHead(500).end(); }
  });
  const listening = Promise.withResolvers<void>(); server.listen(0,'127.0.0.1',listening.resolve); await listening.promise;
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.afterAll(async () => { const closed = Promise.withResolvers<void>(); server.close(closed.resolve); await closed.promise; });

test('real stores: deduplication, eviction, failures, recovery and restart', async () => {
  test.setTimeout(180000);
  const profile = await mkdtemp('/dev/shm/lunivo-t7-profile-');
  const launch = () => chromium.launchPersistentContext(profile, {executablePath:process.env.LUNIVO_CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium-1228/chrome-linux64/chrome`, headless:true, chromiumSandbox:true});
  let context = await launch();
  const records: Record<string,{
    saved: string;
    collectionSaves: {hash:string; collection:string; saved:boolean}[];
    injectedOrphanRecovery: boolean;
    imports: number;
    checks: string[];
  }> = {};
  try {
    let page = await context.newPage(); await page.goto(base);
    const secondTab = await context.newPage(); await secondTab.goto(base);
    await page.exposeFunction('runInSecondTab', (mode: string, save?: {source:string; collection:string; saved:boolean}) =>
      secondTab.evaluate(async ({mode, save}) => {
        // The module is served to this tab, not resolvable by the Node test runner.
        const {openStore} = await import('/storage.js');
        const store = await openStore(mode);
        try {
          if (save) return await store.import(new Blob([save.source]), save.collection, {saved:save.saved});
          await store.recover();
        } finally { store.close(); }
      }, {mode, save}));
    for (const mode of ['native','wrapper','opfs','cache']) {
      const result = await page.evaluate(async mode => {
        // The module is served to the browser, not resolvable by the Node test runner.
        const {openStore} = await import('/storage.js');
        const store = await openStore(mode);
        const blob = (s: string) => new Blob([s], {type:'text/plain'});
        const check = (v: unknown, message: string) => { if (!v) throw new Error(`${mode}: ${message}`); };
        const image = await (await fetch('/hd.png')).blob();
        const bitmap = await createImageBitmap(image, {resizeWidth:320, resizeHeight:180});
        const canvas = new OffscreenCanvas(320,180); canvas.getContext('2d')!.drawImage(bitmap,0,0); bitmap.close();
        const thumbnail = await canvas.convertToBlob({type:'image/webp',quality:0.85});
        const saved = await store.import(image, 'one', {saved:true, thumbnail});
        check(await store.import(image, 'two') === saved, 'duplicate hash');
        check((await store.physicalKeys()).length === 1, 'duplicate physical bytes');
        const first = (await store.all())[0];
        check(first.collections.join(',') === 'one,two' && first.thumbnail.size === thumbnail.size, 'collection references and separate thumbnail');
        const pending = [
          {source:'temporary to save', collection:'Saved collection', saved:true},
          {source:'temporary to add', collection:'Added collection', saved:false},
        ];
        const collectionSaves = await Promise.all(pending.map(async (entry, i) => ({
          ...entry, hash:await store.import(blob(entry.source), null, {temporary:true,last:i}),
        })));
        const promoted = await store.import(blob('old'), null, {temporary:true,last:2});
        const evicted = await store.import(blob('next'), null, {temporary:true,last:3});
        const later = await store.import(blob('later'), null, {temporary:true,last:4});
        const runInSecondTab = (window as Window & {
          runInSecondTab: (mode:string, save?:typeof pending[number]) => Promise<string | undefined>;
        }).runInSecondTab;
        const eviction = await store.evict(4, async candidate => {
          const entry = collectionSaves.find(entry => entry.hash === candidate.hash);
          if (entry) {
            check(await runInSecondTab(mode, entry) === candidate.hash, 'second-tab save reuses selected hash');
          } else if (candidate.hash === promoted) {
            await store.promote(promoted);
          }
        });
        check(eviction.deleted.length === 1 && eviction.deleted[0] === evicted, 'promotion and LRU');
        const more = await store.evict(100);
        check(more.deleted.length === 1 && more.deleted[0] === later && more.paused && more.shortage > 0, 'protected-only pause and shortage');
        check((await store.read(saved)).size === image.size, 'saved survives eviction');
        const rows = await store.all();
        for (const {hash, source, collection, saved} of collectionSaves) {
          const row = rows.find(row => row.hash === hash);
          check(row?.collections.join(',') === collection && row.saved === saved && !row.temporary, `${collection} survives eviction as protected metadata`);
          check(await (await store.read(hash))?.text() === source, `${collection} source survives eviction`);
        }
        for (const fail of ['quota','cancel']) {
          try { await store.import(blob(`failed-${fail}`), null, {fail}); throw new Error('injection did not fail'); } catch (e) { check((e as Error).name === (fail === 'quota' ? 'QuotaExceededError' : 'AbortError'), `injected ${fail}`); }
        }
        check((await store.all()).length === 4 && (await store.physicalKeys()).length === 4, 'failure leaves no publication or blob');
        let injectedOrphanRecovery = false;
        if (mode === 'opfs' || mode === 'cache') {
          try { await store.import(blob('crash'), null, {fail:'crash'}); throw new Error('injection did not fail'); } catch (e) { check((e as Error).message === 'injected crash after blob', 'crash injection'); }
          check((await store.physicalKeys()).length === 5 && (await store.all()).length === 4, 'orphan before recovery');
          await store.recover(); check((await store.physicalKeys()).length === 4, 'orphan cleanup'); injectedOrphanRecovery = true;
        }
        const imports = Array.from({length:100}, (_,i) => store.import(new Blob([image, String(i)], {type:'image/png'}), null, {temporary:true,last:100+i,thumbnail}));
        await Promise.all([...imports, runInSecondTab(mode)]);
        check((await store.all()).length === 104, '100 imports during startup');
        check((await store.read(saved)).size === image.size, 'saved after startup');
        for (const size of ['4k','8k']) {
          const original = await (await fetch(`/${size}.png`)).blob();
          const small = await createImageBitmap(original, {resizeWidth:320, resizeHeight:180});
          const surface = new OffscreenCanvas(320,180); surface.getContext('2d')!.drawImage(small,0,0); small.close();
          const thumb = await surface.convertToBlob({type:'image/webp',quality:0.85});
          const hash = await store.import(original, 'large', {saved:true,thumbnail:thumb});
          const recovered = await store.read(hash);
          const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await recovered.arrayBuffer())), b => b.toString(16).padStart(2,'0')).join('');
          check(digest === hash, `${size} source integrity`);
        }
        store.close();
        return {
          saved, collectionSaves:collectionSaves.map(({hash, collection, saved}) => ({hash, collection, saved})),
          injectedOrphanRecovery, imports:100,
          checks:['dedup','second-tab save and collection add before LRU recheck','promotion before deletion','LRU','quota pause','injected quota','injected cancellation','second-tab recovery during imports'],
        };
      }, mode);
      records[mode] = result;
    }
    await context.close(); context = await launch(); page = await context.newPage(); await page.goto(base);
    await page.evaluate(() => import('/storage.js')); await context.setOffline(true);
    for (const mode of ['native','wrapper','opfs','cache']) {
      const {saved, collectionSaves} = records[mode];
      expect(await page.evaluate(async ({mode,saved,collectionSaves}) => {
        // The browser loads this module from the fixture origin.
        const {openStore} = await import('/storage.js'); const store = await openStore(mode);
        const digest = async (data: Blob | null) => data && Array.from(
          new Uint8Array(await crypto.subtle.digest('SHA-256', await data.arrayBuffer())),
          b => b.toString(16).padStart(2,'0'),
        ).join('');
        const rows = await store.all();
        const row = rows.find(x => x.hash === saved); const thumb = await createImageBitmap(row.thumbnail);
        const dimensions = [thumb.width,thumb.height]; thumb.close();
        const retained = await Promise.all(collectionSaves.map(async ({hash}) => {
          const row = rows.find(x => x.hash === hash);
          return {digest:await digest(await store.read(hash)), collections:row?.collections, saved:row?.saved, temporary:row?.temporary};
        }));
        const original = await digest(await store.read(saved));
        store.close();
        return {original,dimensions,retained};
      }, {mode,saved,collectionSaves}), mode).toEqual({
        original:saved, dimensions:[320,180],
        retained:collectionSaves.map(({hash, collection, saved}) => ({digest:hash, collections:[collection], saved, temporary:false})),
      });
    }
    await context.setOffline(false);
    const capability = await page.evaluate(async () => {
      const source = await (await fetch('/hd.png')).blob(); const bitmap = await createImageBitmap(source, {resizeWidth:320, resizeHeight:180});
      const canvas = new OffscreenCanvas(320,180); canvas.getContext('2d')!.drawImage(bitmap,0,0); bitmap.close();
      const formats: Record<string,unknown> = {};
      for (const type of ['image/jpeg','image/webp','image/avif']) { try { const encoded = await canvas.convertToBlob({type,quality:0.85}); const decoded = await createImageBitmap(encoded); formats[type] = {actual:encoded.type, bytes:encoded.size, width:decoded.width, height:decoded.height}; decoded.close(); } catch (e) { formats[type] = {error:(e as Error).name}; } }
      return {formats, estimate:await navigator.storage.estimate(), persist:await navigator.storage.persist()};
    });
    await writeFile(path.join(output,'record.json'), JSON.stringify({chrome:await context.browser()?.version(), modes:records, offlineRestart:true, image:capability},null,2)+'\n');
  } finally { await context.close(); await rm(profile,{recursive:true,force:true}); }
});
