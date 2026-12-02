// Phase 0 experiment. No production imports, automatic downloads, or telemetry.
export const presets = Object.freeze({'full-hd':[1920,1080],qhd:[2560,1440],'4k':[3840,2160],ultrawide:[2560,1080]});
const licenseUrls = new Map([
  ['CC0-1.0','https://creativecommons.org/publicdomain/zero/1.0/'],
  ['CC-BY-4.0','https://creativecommons.org/licenses/by/4.0/'],
  ['CC-BY-3.0','https://creativecommons.org/licenses/by/3.0/'],
  ['CC-BY-SA-4.0','https://creativecommons.org/licenses/by-sa/4.0/'],
  ['CC-BY-SA-3.0','https://creativecommons.org/licenses/by-sa/3.0/'],
]);
const sizeLimit = 24 * 1024 * 1024;
const pageLimit = 8;
const hex = buffer => Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,'0')).join('');
export const knownLicense = (id,url) => licenseUrls.get(id) === url && licenseUrls.has(id);

function https(value, origins) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || (origins && !origins.includes(u.origin))) return null;
    u.hash = '';
    return u.href;
  } catch { return null; }
}

function eligible(item, options, provider) {
  const {preset, category, aspect, color} = options;
  const [width,height] = presets[preset];
  if (item.safety !== 'sfw' || !Number.isSafeInteger(item.width) || !Number.isSafeInteger(item.height) ||
    item.width < width || item.height < height || (preset === 'ultrawide' && item.width/item.height < 2.2) ||
    (category && item.category !== category) || (aspect && Math.abs(Math.log((item.width/item.height)/aspect)) > 0.12) ||
    (color && item.color !== color)) return null;
  const rights = item.rights;
  if (!rights?.author?.trim() || !https(rights.source) || !knownLicense(rights.id,rights.licenseUrl)) return null;
  const preview = https(item.preview,provider.previewOrigins ?? provider.origins), download = https(item.download,provider.origins);
  return preview && download && Object.freeze({...item,provider:provider.id,preview,download,rights:Object.freeze({...rights})});
}

export function retryDelay(value,now = Date.now()) {
  const seconds = /^\d+$/.test(value ?? '') ? Number(value)*1000 : Date.parse(value)-now;
  return Number.isFinite(seconds) ? Math.max(1000,seconds) : 60000;
}

const imageSignatures = {
  'image/jpeg': b => b[0]===255 && b[1]===216 && b[2]===255,
  'image/png': b => [137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v),
  'image/webp': b => b[0]===82 && b[1]===73 && b[2]===70 && b[3]===70 && b[8]===87 && b[9]===69 && b[10]===66 && b[11]===80,
};

async function imageBody(response, maxBytes) {
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const len = Number(response.headers.get('content-length'));
  if (!response.ok || !response.body || !Object.hasOwn(imageSignatures,type)) { await response.body?.cancel(); throw new Error('Unsupported image response'); }
  if (len > maxBytes) { await response.body.cancel(); throw new Error('Download exceeds byte limit'); }
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new Error('Download exceeds byte limit'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const blob = new Blob(chunks,{type});
  if (!imageSignatures[type](new Uint8Array(await blob.slice(0,12).arrayBuffer()))) throw new Error('Invalid image bytes');
  return blob;
}

export function createDiscover(providers, {fetch = globalThis.fetch, save: persist, now = Date.now, maxBytes = sizeLimit} = {}) {
  const cooldown = new Map();
  return {
    open(allowed, canAccess=()=>false) {
      const grants = new Set(allowed), accepted = new WeakSet(), saved = new Map();
      const lifetime = new AbortController();
      let pages = new Map(), seen = new Set(), key;
      const assertOpen = () => { if (lifetime.signal.aborted) throw new Error('Discover session closed'); };
      return {
        close() { lifetime.abort(); },
        async search({query='',preset='full-hd',category,aspect,color,order='recommended',localPreferences={},signal}={}) {
          assertOpen();
          if (!Object.hasOwn(presets,preset) || (aspect != null && !(aspect>0 && Number.isFinite(aspect)))) throw new Error('Invalid resolution or aspect');
          query=query.trim().slice(0,100);
          const searchKey=JSON.stringify([query,preset,category,aspect,color,order]);
          if (key !== searchKey) { key=searchKey; pages=new Map(); seen=new Set(); }
          const searchPages=pages, searchSeen=seen;
          const availability=Object.create(null), items=[];
          const cancel=signal ? AbortSignal.any([signal,lifetime.signal]) : lifetime.signal;
          for (const p of providers) {
            cancel.throwIfAborted();
            if (!grants.has(p.id) || p.searchOrigins?.some(origin=>!canAccess(origin))) { availability[p.id]='not-authorized'; continue; }
            if ((query && !p.capabilities.search) || (category && !p.capabilities.categories.includes(category)) ||
                (color && !p.capabilities.color) || (order !== 'recommended' && !p.capabilities.orders.includes(order))) { availability[p.id]='unsupported'; continue; }
            if ((cooldown.get(p.id) ?? 0)>now()) { availability[p.id]='rate-limited'; continue; }
            const previous=searchPages.get(p.id);
            if (previous && !previous.next) { availability[p.id]='exhausted'; continue; }
            try {
              const got=await p.search({query,category,color,order:order==='recommended'?undefined:order,cursor:previous?.next,signal:cancel,canAccess});
              cancel.throwIfAborted();
              const count=(previous?.count ?? 0)+1;
              searchPages.set(p.id,{count,next:count<pageLimit && JSON.stringify(got.next)!==JSON.stringify(previous?.next) ? got.next : null});
              availability[p.id]='available';
              for (const row of got.items.slice(0,24)) {
                const candidate=eligible(row,{preset,category,aspect,color},p);
                if (!candidate || searchSeen.has(candidate.download)) continue;
                searchSeen.add(candidate.download);
                accepted.add(candidate);
                items.push(candidate);
              }
            } catch (e) {
              if (cancel.aborted) throw cancel.reason;
              if (e.status===429) { cooldown.set(p.id, now()+(e.retryAfterMs ?? 60000)); availability[p.id]='rate-limited'; }
              else availability[p.id]=e.status===403?'not-authorized':'unavailable';
            }
          }
          if (order==='recommended') {
            const score = item => (localPreferences.categories?.includes(item.category) ? 2 : 0)+(localPreferences.colors?.includes(item.color) ? 1 : 0);
            items.sort((a,b)=>score(b)-score(a));
          }
          return {items,availability,hasMore:[...searchPages.values()].some(p=>!!p.next)};
        },
        previews(items) {
          assertOpen();
          return items.filter(item=>accepted.has(item) && canAccess(new URL(item.preview).origin)).slice(0,2).map(item=>item.preview);
        },
        async save(item,{signal}={}) {
          assertOpen();
          if (!accepted.has(item) || !persist) throw new Error('Item was not discovered in this session or no library is available');
          if (!canAccess(new URL(item.download).origin)) throw new Error('Download origin is not authorized');
          const cancel=AbortSignal.any([lifetime.signal,AbortSignal.timeout(20000),...(signal?[signal]:[])]);
          const response=await fetch(item.download,{signal:cancel,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
          const blob=await imageBody(response,maxBytes);
          const bytes=await blob.arrayBuffer();
          if (item.sourceSha1 && hex(await crypto.subtle.digest('SHA-1',bytes))!==item.sourceSha1) {
            throw new Error('Downloaded image differs from the reviewed source revision');
          }
          const hash=hex(await crypto.subtle.digest('SHA-256',bytes));
          cancel.throwIfAborted();
          if (!saved.has(hash)) {
            const committing=Promise.resolve().then(()=>persist(hash,blob,item));
            saved.set(hash,committing);
            committing.catch(()=>saved.delete(hash));
          }
          await saved.get(hash);
          return hash;
        },
      };
    },
  };
}
