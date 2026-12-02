// An explicit operator-run download. No provider traffic until this script is invoked.
import assert from 'node:assert/strict';
import { createDiscover } from './discover.mjs';
import { openverse } from './providers.mjs';
import replay from '../fixtures/provider-offline.cjs';

const reviewed=new Map([['4e410a41-53a6-40a3-b622-ae2db53c2269',{
  page:135809767,category:'mountains',sha1:'9c9268407dc3d35fad7e54e88e3893a5fe64da72',
}]]);
const hosts=[];
const transport=async (url,options)=>{
  const {hostname}=new URL(url);
  hosts.push(hostname);
  return fetch(url,{...options,headers:hostname==='commons.wikimedia.org'?{'Api-User-Agent':'LunivoPhaseZero/0.1 (manually invoked research probe)'}:undefined});
};
const allowed=new Set(['https://api.openverse.org','https://commons.wikimedia.org','https://upload.wikimedia.org','https://thumb.wikimedia.org']);
let result;
const session=createDiscover([openverse(transport,{reviewed})],{fetch:transport,save:async(hash,blob,item)=>{
  const credit={ title:item.title, author:item.rights.author, source:item.rights.source,
    originalUrl:item.download,license:{name:item.rights.id,url:item.rights.licenseUrl},testedVariantSha256:hash };
  result=await replay(Buffer.from(await blob.arrayBuffer()),credit,[item.width,item.height]);
}}).open(['openverse'],origin=>allowed.has(origin));
try {
  const {items,availability}=await session.search({query:'Gillespies Beach Southern Alps',category:'mountains'});
  assert.equal(availability.openverse,'available');
  assert.equal(items.length,1);
  assert.deepEqual(hosts,['api.openverse.org','commons.wikimedia.org']);
  const hash=await session.save(items[0]);
  assert.equal(result.hash,hash);
  assert.deepEqual(hosts,['api.openverse.org','commons.wikimedia.org','upload.wikimedia.org']);
  console.log(JSON.stringify({version:process.versions.node,hosts,previewCount:session.previews(items).length,
    sourceSha1:items[0].sourceSha1,...result},null,2));
} finally { session.close(); }
