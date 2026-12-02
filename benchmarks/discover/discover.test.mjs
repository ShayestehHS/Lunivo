import test from 'node:test';
import assert from 'node:assert/strict';
import { createDiscover, presets } from './discover.mjs';
import { commons, cleveland, openverse } from './providers.mjs';

const rights = {id:'CC0-1.0', author:'Example author', source:'https://example.test/work', licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/'};
const row = (id, rest = {}) => ({id, width:3840,height:2160, safety:'sfw', category:'nature', color:'blue', rights,
  title:id, preview:`https://example.test/${id}.webp`, download:`https://example.test/${id}.jpg`, ...rest});
const provider = (id, search) => ({id, capabilities:{search:true, categories:['nature','space'], orders:['latest','popular','random','recommended'], color:true, pagination:true, preview:true, download:true, rights:true}, origins:['https://example.test'], search});

test('unauthorized providers are never queried, and unsupported options are not misrepresented', async () => {
  const p = provider('one', async () => assert.fail('network used without consent'));
  const d = createDiscover([p]);
  assert.deepEqual((await d.open([]).search()).items, []);
  assert.equal((await d.open([]).search()).availability.one, 'not-authorized');
  const bare = provider('bare', async query => { assert.equal(query.order, undefined); return {items:[]}; });
  bare.capabilities.orders = [];
  assert.equal((await createDiscover([bare]).open(['bare'],()=>true).search({order:'popular'})).availability.bare,'unsupported');
});

test('safe, licensed, large images only; pagination, local aspect, recommendation, color, and preview bounds', async () => {
  const p = provider('one', async ({cursor}) => ({next:cursor ? null : 'next', items:[
    row('unknown',{safety:'unknown'}),row('sketchy',{safety:'sketchy'}),row('nsfw',{safety:'nsfw'}),row('unlicensed',{rights:null}),
    row('small',{width:1919}),row('unclear',{rights:{...rights,id:'CC-BY-NC-4.0'}}),row('portrait',{width:2160,height:3840}),
    row('hotpink',{color:'pink'}),row('a'),row('repeat',{download:'https://example.test/a.jpg'}),row(cursor ? 'second' : 'first'),row('third'),
  ]}));
  const s = createDiscover([p]).open(['one'],()=>true);
  const opts = {preset:'4k', aspect:16/9, color:'blue', localPreferences:{categories:['nature'],colors:['blue']}};
  const first = await s.search(opts); assert.equal(first.hasMore,true); assert.deepEqual(first.items.map(x=>x.id),['a','first','third']);
  const next = await s.search(opts); assert.equal(next.hasMore,false); assert.deepEqual(next.items.map(x=>x.id),['second']);
  assert.deepEqual(Object.keys(presets),['full-hd','qhd','4k','ultrawide']);
  assert.equal(s.previews(first.items).length,2);
});

test('rate limits do not call the provider again before Retry-After; another authorized provider still works', async () => {
  let now=0,calls=0;
  const limited=provider('limited',async()=>{calls++; throw Object.assign(new Error('429'), {status:429,retryAfterMs:5000});});
  const other=provider('other',async()=>({items:[row('fallback')],next:null}));
  const s=createDiscover([limited,other],{now:()=>now}).open(['limited','other'],()=>true);
  const first=await s.search(); assert.equal(first.items[0].id,'fallback'); assert.equal(first.availability.limited,'rate-limited');
  await s.search(); assert.equal(calls,1); now=5000; await s.search(); assert.equal(calls,2);
});

test('save is explicit, bounded and content-deduplicated; rights survive alongside persisted bytes', async () => {
  const p=provider('one',async()=>({items:[row('a'),row('b'),row('c'),row('d')]}));
  let fetches=0; const saved=new Map();
  const bytes=new Uint8Array([255,216,255,1,2,3]);
  const fetch=async url => {fetches++; if(url.endsWith('/c.jpg'))return new Response('hello',{headers:{'content-type':'image/jpeg'}}); if(url.endsWith('/d.jpg'))return new Response(new Uint8Array(12),{headers:{'content-type':'image/jpeg'}}); return new Response(bytes,{headers:{'content-type':'image/jpeg'}});};
  const s=createDiscover([p],{fetch,save: async (hash, blob, provenance)=>saved.set(hash,{blob,provenance}),maxBytes:8}).open(['one'],()=>true);
  const {items}=await s.search(); assert.equal(fetches,0);
  await assert.rejects(s.save({...items[0],download:'https://example.test/other.jpg'}),/not discovered/);
  const first=await s.save(items[0]); const two=await s.save(items[1]);
  assert.equal(first,two); assert.equal(saved.size,1); assert.equal(saved.get(first).provenance.rights.author,'Example author');
  await assert.rejects(s.save(items[2]),/image bytes/); await assert.rejects(s.save(items[3]),/byte limit/); assert.equal(saved.size,1);
});

test('real adapter contracts do not equate license indexes with verified rights or automatic SFW', async () => {
  const responses=[{query:{pages:[{pageid:3,title:'File:A.jpg',imageinfo:[{url:'https://upload.wikimedia.org/A.jpg',thumburl:'https://upload.wikimedia.org/A-thumb.jpg',width:2000,height:1100,descriptionurl:'https://commons.wikimedia.org/wiki/File:A.jpg',extmetadata:{LicenseShortName:{value:'CC BY 4.0'},Artist:{value:'<b>Alice</b>'},LicenseUrl:{value:'https://creativecommons.org/licenses/by/4.0/'}}}]}]}}, {data:[{id:2,title:'A',share_license_status:'CC0',url:'https://clevelandart.org/art/2',creators:[{description:'Alice'}],images:{print:{width:'2000',height:'1100',url:'https://openaccess-cdn.clevelandart.org/A.jpg'},web:{url:'https://openaccess-cdn.clevelandart.org/A-thumb.jpg'}}}]}];
  const sha1='9c9268407dc3d35fad7e54e88e3893a5fe64da72';
  const page=responses[0].query.pages[0];
  page.imageinfo[0].sha1=sha1;
  responses[0].query.pages.push({...page,pageid:4,imageinfo:[{...page.imageinfo[0],sha1:'changed',url:'https://upload.wikimedia.org/B.jpg'}]});
  const fetch=async()=>Response.json(responses.shift());
  const c=commons(fetch,{reviewed:new Map([[3,{category:'nature',sha1}],[4,{category:'nature',sha1}]])});
  const m=cleveland(fetch,{reviewed:new Map()});
  const result=await createDiscover([c,m]).open(['commons','cleveland'],()=>true).search();
  assert.equal(result.items.length,1); assert.equal(result.items[0].rights.author,'Alice'); assert.equal(result.items[0].rights.id,'CC-BY-4.0');
});

test('Openverse uses current Commons rights and blocks changed file bytes', async () => {
  const approval={page:9,category:'mountains',sha1:'9c9268407dc3d35fad7e54e88e3893a5fe64da72'};
  const reviewed=new Map([['indexed',approval]]);
  const transport=async input=>{
    const url=new URL(input);
    if(url.hostname==='api.openverse.org') {
      assert.equal(url.searchParams.get('mature'),'false');
      return Response.json({page_count:1,results:[{id:'indexed',source:'wikimedia',license:'cc0',url:'https://unverified.test/',foreign_landing_url:'https://commons.wikimedia.org/w/index.php?curid=9'}]});
    }
    if(url.hostname==='commons.wikimedia.org') {
      assert.equal(url.searchParams.get('pageids'),'9');
      return Response.json({query:{pages:[{pageid:9,title:'File:A.jpg',imageinfo:[{
        url:'https://upload.wikimedia.org/A.jpg',thumburl:'https://thumb.wikimedia.org/A-thumb.jpg',width:2000,height:1100,
        sha1:approval.sha1,descriptionurl:'https://commons.wikimedia.org/wiki/File:A.jpg',
        extmetadata:{LicenseShortName:{value:'CC BY 3.0'},Artist:{value:'Alice'},LicenseUrl:{value:'https://creativecommons.org/licenses/by/3.0'}},
      }]}]}});
    }
    assert.equal(url.hostname,'upload.wikimedia.org');
    return new Response(new Uint8Array([255,216,255,1]),{headers:{'content-type':'image/jpeg'}});
  };
  const s=createDiscover([openverse(transport,{reviewed})],{fetch:transport,save:()=>assert.fail('wrong bytes persisted')}).open(['openverse'],()=>true);
  const {items}=await s.search();
  assert.equal(items[0].rights.id,'CC-BY-3.0');
  assert.equal(s.previews(items)[0],'https://thumb.wikimedia.org/A-thumb.jpg');
  await assert.rejects(s.save(items[0]),/source revision/);
});

test('revoking a source prevents metadata, previews and original requests', async () => {
  const allowed=new Set(['https://index.test','https://example.test']);
  let queries=0;
  const p={...provider('sample',async()=>{queries++;return {items:[row('item')]};}),searchOrigins:['https://index.test']};
  const s=createDiscover([p],{fetch:()=>assert.fail('download without host grant'),save:()=>assert.fail('persisted')})
    .open(['sample'],origin=>allowed.has(origin));
  const {items}=await s.search();
  assert.equal(queries,1); assert.equal(s.previews(items).length,1);
  allowed.clear();
  assert.equal((await s.search()).availability.sample,'not-authorized');
  assert.equal(s.previews(items).length,0);
  await assert.rejects(s.save(items[0]),/not authorized/);
});

test('local recommendation is observable, and does not transmit preferences or weaken 4K minima', async () => {
  const p=provider('one',async query=>{
    assert(!Object.hasOwn(query,'localPreferences'));
    return {items:[row('neutral'),row('not-4k',{width:3839}),row('favorite',{category:'space'})]};
  });
  const s=createDiscover([p]).open(['one'],()=>true);
  const {items}=await s.search({preset:'4k',localPreferences:{categories:['space']}});
  assert.deepEqual(items.map(i=>i.id),['favorite','neutral']);
});
