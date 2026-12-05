import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createContext,Script} from 'node:vm';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const lib=read('features/material/campaign-images.js');
// Test the actual classic script's shared data path before its UI bindings.
const testCode=lib.replace('window.openPlaceImageAuthoring=openImageAuthoring;',
 'window.authorTest={imageTarget,uploadPrivateImage,linkPrivateImage};');
function setup(){
 const dbJson=vi.fn(async (url,options)=>{
  if(url==='campaign_images')return [{id:'library-image'}];
  if(url.startsWith('campaign_image_links?campaign_id'))return [];
  return [];
 });
 const locationAssetStorageFetch=vi.fn(async()=>({ok:true}));
 const ctx=createContext({
  window:{},activeUser:()=>({id:'sl'}),canManageCampaignMaps:()=>true,
  adventurePlayerPreview:false,centralCampaignId:'campaign-a',dbJson,
  locationAssetStorageFetch,encodeStoragePath:s=>s,crypto:{randomUUID:()=> 'upload-id'},
 });
 new Script(testCode).runInContext(ctx);
 return {ctx,dbJson,locationAssetStorageFetch,api:ctx.window.authorTest};
}
describe('contextual place images',()=>{
 it('attaches a slow upload to the original room and creates only a private library link',async()=>{
  const {api,dbJson,locationAssetStorageFetch}=setup();
  let resolve;
  locationAssetStorageFetch.mockImplementation(()=>new Promise(r=>{resolve=r;}));
  let room='room-a';
  const write=api.uploadPrivateImage(api.imageTarget('place',room),{name:'bild.jpg',type:'image/jpeg',size:10});
  room='room-b';
  resolve({ok:true});
  await expect(write).resolves.toBe(true);
  expect(locationAssetStorageFetch.mock.calls[0][0]).toContain('/campaign-a/library/');
  expect(dbJson.mock.calls[1][0]).toContain('object_id=eq.room-a');
  expect(JSON.parse(dbJson.mock.calls[2][1].body)).toMatchObject({
   campaign_id:'campaign-a',object_type:'place',object_id:'room-a',player_visible:false,image_id:'library-image'
  });
  expect(room).toBe('room-b');
  expect(dbJson.mock.calls.every(([url])=>!url.includes('campaign_location_assets'))).toBe(true);
 });
 it('reuses an existing image without upload and skips an identical existing link',async()=>{
  const {api,dbJson,locationAssetStorageFetch}=setup();
  dbJson.mockResolvedValueOnce([{image_id:'present'}]).mockResolvedValueOnce([{image_id:'present',sort_order:10}]);
  const ctx=api.imageTarget('place','room-a');
  await expect(api.linkPrivateImage(ctx,'present')).resolves.toBe(false);
  await expect(api.linkPrivateImage(ctx,'somewhere-else')).resolves.toBe(true);
  expect(locationAssetStorageFetch).not.toHaveBeenCalled();
  expect(JSON.parse(dbJson.mock.calls[2][1].body)).toMatchObject({image_id:'somewhere-else',sort_order:11,is_primary:false,player_visible:false});
 });
 it('does not continue writes after campaign switch, and hides authoring in player preview',async()=>{
  const {api,ctx,dbJson,locationAssetStorageFetch}=setup();
  let resolve;
  locationAssetStorageFetch.mockImplementation(()=>new Promise(r=>{resolve=r;}));
  const pending=api.uploadPrivateImage(api.imageTarget('place','room-a'),{name:'bild.jpg',type:'image/jpeg',size:10});
  ctx.centralCampaignId='campaign-b';resolve({ok:true});
  await expect(pending).rejects.toThrow('ändrats');
  expect(dbJson).not.toHaveBeenCalled();
  ctx.adventurePlayerPreview=true;
  expect(api.imageTarget('place','room-a')).toBeNull();
 });
 it('routes both entry points through the same author instead of the legacy public uploader',()=>{
  const editor=read('legacy/app.js');
  const map=read('features/map/explorer-gallery.js');
  expect(editor).toContain('window.openPlaceImageAuthoring?.(id,label');
  expect(map).toContain('window.openPlaceImageAuthoring?.(target.location_id,target.name');
  expect(map).toContain('add.hidden=!(manage()&&area()?.location_id');
  expect(editor).not.toContain('function handleLocationAssetFile');
 });
});
