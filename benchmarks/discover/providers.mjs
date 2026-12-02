// Phase 0 only: supplied reviewed IDs are curated SFW judgments, not API classifications.
import {knownLicense, retryDelay} from './discover.mjs';

const cc0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
const clean = value => String(value ?? '').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,400);
const categories = reviewed => [...new Set(reviewed.values())];
const capability = reviewed => ({search:true,categories:categories(reviewed),pagination:true,preview:true,download:true,rights:true,color:false,orders:[]});

async function json(fetch,url,signal,canAccess) {
  if (!canAccess(url.origin)) throw Object.assign(new Error('Provider origin is not authorized'),{status:403});
  const response=await fetch(url,{signal:AbortSignal.any([signal ?? new AbortController().signal,AbortSignal.timeout(10000)]),credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error(`Provider returned ${response.status}`),{status:response.status,retryAfterMs:retryDelay(response.headers.get('retry-after'))});
  }
  return response.json();
}

function commonsRecord(page,category) {
  const info=page.imageinfo?.[0];
  if (!info || !category) return null;
  const m=info.extmetadata;
  const id=clean(m?.LicenseShortName?.value).toUpperCase().replaceAll(' ','-').replace(/^CC0$/,'CC0-1.0');
  const licenseUrl=m?.LicenseUrl?.value?.replace(/\/?$/,'/');
  const rights=knownLicense(id,licenseUrl)?{id,licenseUrl,author:clean(m?.Artist?.value),source:info.descriptionurl}:null;
  return {id:String(page.pageid),title:page.title.replace(/^File:/,''),safety:'sfw',category,
    width:info.width,height:info.height,preview:info.thumburl,download:info.url,rights};
}

export function commons(fetch = globalThis.fetch,{reviewed=new Map()}={}) {
  const labels=new Map([...reviewed].map(([id,row])=>[id,row.category]));
  return {id:'commons',capabilities:{...capability(labels),orders:['latest','random']},
    searchOrigins:['https://commons.wikimedia.org'],
    origins:['https://upload.wikimedia.org'],previewOrigins:['https://upload.wikimedia.org','https://thumb.wikimedia.org'],
    async search({query,category,order,cursor,signal,canAccess}) {
      const url=new URL('https://commons.wikimedia.org/w/api.php');
      url.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',generator:'search',gsrnamespace:'6',gsrlimit:'24',
        gsrsearch:`${query || category || 'nature landscape'} filetype:bitmap`,prop:'imageinfo',iiprop:'url|size|sha1|extmetadata',
        iiextmetadatafilter:'LicenseShortName|LicenseUrl|Artist',iiurlwidth:'400',origin:'*',
        ...(order?{gsrsort:order==='latest'?'create_timestamp_desc':'random'}:{}),
        ...(cursor?{gsroffset:cursor.gsroffset,continue:cursor.continue}:{})});
      const result=await json(fetch,url,signal,canAccess);
      if (result.error) throw new Error('Commons API error');
      return {next:result.continue,items:(result.query?.pages ?? []).flatMap(page=>{
        const approval=reviewed.get(page.pageid);
        if (!approval?.sha1 || page.imageinfo?.[0]?.sha1!==approval.sha1) return [];
        return {...commonsRecord(page,approval.category),sourceSha1:approval.sha1};
      })};
    }};
}

// Index metadata and URLs never authorize a download. Only manually reviewed file
// revisions may enter this probe; validate current source bytes and rights at the origin.
export function openverse(fetch = globalThis.fetch,{reviewed=new Map()}={}) {
  const labels=new Map([...reviewed].map(([id,row])=>[id,row.category]));
  return {id:'openverse',capabilities:capability(labels),origins:['https://upload.wikimedia.org'],
    searchOrigins:['https://api.openverse.org','https://commons.wikimedia.org'],
    previewOrigins:['https://upload.wikimedia.org','https://thumb.wikimedia.org'],
    async search({query,category,cursor=1,signal,canAccess}) {
      const index=new URL('https://api.openverse.org/v1/images/');
      index.search=new URLSearchParams({q:query||category||'nature landscape',mature:'false',license_type:'commercial',
        size:'large',aspect_ratio:'wide',page_size:'12',page:cursor});
      const result=await json(fetch,index,signal,canAccess);
      const entries=new Map();
      for (const row of result.results ?? []) {
        if (row.source!=='wikimedia' || row.mature) continue;
        const approved=reviewed.get(row.id);
        if (approved && row.foreign_landing_url===`https://commons.wikimedia.org/w/index.php?curid=${approved.page}`) entries.set(approved.page,approved);
      }
      const next=cursor<result.page_count?cursor+1:null;
      if (!entries.size) return {next,items:[]};
      const origin=new URL('https://commons.wikimedia.org/w/api.php');
      origin.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',pageids:[...entries.keys()].join('|'),
        prop:'imageinfo',iiprop:'url|size|sha1|extmetadata',iiurlwidth:'400',origin:'*',
        iiextmetadatafilter:'LicenseShortName|LicenseUrl|Artist'});
      const metadata=await json(fetch,origin,signal,canAccess);
      if (metadata.error) throw new Error('Commons file verification failed');
      const items=(metadata.query?.pages ?? []).flatMap(page=>{
        const approval=entries.get(page.pageid);
        if (!approval || page.imageinfo?.[0]?.sha1!==approval.sha1) return [];
        const item=commonsRecord(page,approval.category);
        return {...item,sourceSha1:approval.sha1};
      });
      return {next,items};
    }};
}

export function cleveland(fetch = globalThis.fetch,{reviewed=new Map()}={}) {
  return {id:'cleveland',capabilities:capability(reviewed),origins:['https://openaccess-cdn.clevelandart.org'],
    searchOrigins:['https://openaccess-api.clevelandart.org'],
    async search({query,category,cursor=0,signal,canAccess}) {
      const url=new URL('https://openaccess-api.clevelandart.org/api/artworks/');
      url.search=new URLSearchParams({q:query||category||'landscape',cc0:'1',has_image:'1',skip:cursor,limit:'24'});
      const {data,info}=await json(fetch,url,signal,canAccess);
      const next=cursor+data.length;
      return {next:next>cursor && next<info?.total?next:null,items:data.flatMap(row=>{
        const category=reviewed.get(row.id),img=row.images?.print;
        if (!category || !img || row.share_license_status!=='CC0') return [];
        return [{id:String(row.id),title:row.title,safety:'sfw',category,width:Number(img.width),height:Number(img.height),
          preview:row.images.web?.url,download:img.url,rights:{id:'CC0-1.0',licenseUrl:cc0,source:row.url,author:row.creators?.map(a=>clean(a.description)).join('; ')}}];
      })};
    }};
}
