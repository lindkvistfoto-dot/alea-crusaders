import {afterEach,expect,it,vi} from 'vitest';

const views=Array.from({length:6},(_,i)=>{
 const id='aa000000-0000-4000-8000-00000000000'+i;
 return {asset_key:'hermes-alea:'+id,asset_path:'trophy/'+id+'.webp',publication_status:'published'};
});
const visible=rows=>rows.map(r=>({image_asset_id:r.asset_key}));
async function setup(name='development'){
 vi.resetModules();
 const dbJson=vi.fn(async()=>views);
 const authFetch=vi.fn(async path=>Response.json({signedURL:path.replace('/storage/v1','')+'?token=abc.xyz'}));
 const env={name,url:'https://example.test'};
 vi.stubGlobal('ALEA_SUPABASE_CONFIG',env);
 vi.stubGlobal('window',{dbJson,authFetch,ALEA_SUPABASE_CONFIG:env});
 const resolver=(await import('../features/hermes-alea/asset-resolver.js')).default;
 return {resolver,dbJson,authFetch};
}
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();delete globalThis.aleaHermesAssetResolver;});

it('signs only an authorized needed catalogue image out of six and still supports full editor loads',async()=>{
 const {resolver,authFetch,dbJson}=await setup();
 let owner='a';
 await resolver.loadCatalogue(visible([views[0],views[0]]),()=>owner);
 expect(authFetch).toHaveBeenCalledTimes(1);
 expect(resolver.url(views[0].asset_key)).toContain(views[0].asset_path);
 expect(resolver.url(views[1].asset_key)).toBe('');
 owner='b';
 expect(resolver.url(views[0].asset_key)).toBe('');
 await resolver.load();
 expect(dbJson).toHaveBeenCalledTimes(2);
 expect(resolver.url(views[1].asset_key)).toContain(views[1].asset_path);
});
it('skips absent keys, unpublished art and nonmatching paths',async()=>{
 const {resolver,authFetch,dbJson}=await setup();
 await resolver.loadCatalogue([{}],()=>1);
 expect(dbJson).not.toHaveBeenCalled();
 dbJson.mockResolvedValue([{...views[0],asset_path:views[1].asset_path},{...views[2],publication_status:'draft'}]);
 await resolver.loadCatalogue(visible(views),()=>1);
 expect(authFetch).not.toHaveBeenCalled();
});
it('stops signing on a campaign switch and discards the in-flight response',async()=>{
 const {resolver,authFetch}=await setup();
 let owner=1;
 const sign=authFetch.getMockImplementation();
 authFetch.mockImplementation(async path=>{owner++;return sign(path);});
 await resolver.loadCatalogue(visible(views),()=>owner);
 expect(authFetch).toHaveBeenCalledTimes(1);
 expect(resolver.url(views[0].asset_key)).toBe('');
});
it('keeps signing sequential, expires catalogue URLs and retains the existing LIVE path',async()=>{
 const {resolver,authFetch}=await setup();
 let busy=0,peak=0;
 const sign=authFetch.getMockImplementation();
 authFetch.mockImplementation(async path=>{peak=Math.max(peak,++busy);await Promise.resolve();busy--;return sign(path);});
 vi.useFakeTimers();
 await resolver.loadCatalogue(visible(views),()=>1);
 expect(peak).toBe(1);
 expect(authFetch).toHaveBeenCalledTimes(6);
 vi.advanceTimersByTime(45*60000);
 expect(resolver.url(views[0].asset_key)).toBe('');
 const live=await setup('live');
 await live.resolver.loadCatalogue(visible([views[0]]),()=>1);
 expect(live.authFetch).toHaveBeenCalledTimes(6);
});
