import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {it,expect,vi} from 'vitest';

const code=readFileSync(new URL('../legacy/app.js',import.meta.url),'utf8');
const block=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b));
const A='campaign-A',B='campaign-B',P='place-A',Q='place-B',E='event-A';
function run(){
  const nodes=new Map();
  const element=key=>{
    if(!nodes.has(key))nodes.set(key,{classList:{contains:()=>false,remove:()=>{}},
      value:key==='lcPlayerText'?'Spelartext':'',isConnected:true,checked:true,replaceChildren:()=>{}});
    return nodes.get(key);
  };
  const ctx=createContext({
    centralCampaignId:A,supabaseSession:{user:{id:'account-1'}},activeUser:()=>({id:ctx.supabaseSession.user.id}),adventurePlayerPreview:false,
    campaignEvents:[{id:E,campaign_id:A,name:'A'}, {id:'event-B',campaign_id:B,name:'Only B'}],
    currentLocationContentId:null,currentLocationAssets:[],canManageCampaignMaps:()=>true,window:{},
    $:element,escAttr:s=>s,document:{querySelectorAll:()=>[{dataset:{locationEvent:E}}]},
    alert:vi.fn(),renderLocationAssetList:vi.fn(),loadCampaignPlaceData:async()=>{},mapSelectedAreaId:null,
    renderAdminMaps:vi.fn(),renderAdminCampaignContent:vi.fn(),closeAdminEditor:vi.fn(),showBackupToast:vi.fn(),
    askConfirm:async()=>true,locationAssetStorageFetch:vi.fn(async()=>({ok:true})),
    locationAssetUrlCache:new Map()
  });
  const fixtures=[{id:P,campaign_id:A,name:'Place A'},{id:Q,campaign_id:B,name:'Place B'}];
  ctx.dbJson=vi.fn(async path=>path.startsWith('campaign_locations?')?fixtures:
    path.startsWith('campaign_location_player_texts?')?[{campaign_id:A,location_id:P,player_description:'Own player text'}]:
    path.startsWith('campaign_location_gm_notes?')?[{campaign_id:A,location_id:P,gm_description:'Own SL note'},{campaign_id:B,location_id:Q,gm_description:'Foreign SL note'}]:
    path.startsWith('campaign_location_assets?')?[{campaign_id:A,location_id:P,id:'assetA',storage_path:A+'/image'},
      {campaign_id:A,location_id:P,id:'assetWrongPath',storage_path:B+'/image'},
      {campaign_id:B,location_id:Q,id:'assetB',storage_path:B+'/image'}]:[]);
  runInContext([block('let locationEditorScope=', 'async function locationAssetStorageFetch'),
    block('async function toggleLocationAssetVisibility(id){','async function deleteCampaignLocation(id){')].join('\n'),ctx);
  return {ctx,element};
}
it('requires a location in the exact current campaign before requesting child content',async()=>{
  const {ctx}=run();
  await ctx.editLocationContent(Q);
  expect(ctx.dbJson.mock.calls.map(([path])=>path)).toEqual([
    'campaign_locations?campaign_id=eq.'+A+'&id=eq.'+Q+'&select=id,campaign_id,location_key,name&limit=1']);
  expect(ctx.currentLocationContentId).toBeNull();
});
it('loads and saves own place, event links and assets only',async()=>{
  const {ctx,element}=run();await ctx.editLocationContent(P);
  for(const [path] of ctx.dbJson.mock.calls.slice(1)){
    expect(path).toContain('campaign_id=eq.'+A+'&location_id=eq.'+P);
  }
  expect(element('adminEditorBody').innerHTML).toContain('Own SL note');
  expect(element('adminEditorBody').innerHTML).not.toContain('Foreign SL note');
  expect(element('adminEditorBody').innerHTML).not.toContain('Only B');
  expect(ctx.currentLocationAssets.map(asset=>asset.id)).toEqual(['assetA']);
  await ctx.saveLocationContent(P);
  expect(ctx.closeAdminEditor).toHaveBeenCalledOnce();
  const writes=ctx.dbJson.mock.calls.filter(([,opts])=>opts?.method);
  expect(writes).toHaveLength(3);
  const payloads=writes.flatMap(([,opts])=>JSON.parse(opts.body));
  expect(payloads.every(item=>item.campaign_id===A&&item.location_id===P)).toBe(true);
});
it('does not render late results or start follow-up writes after an account or campaign change',async()=>{
  const {ctx,element}=run();
  const delegate=ctx.dbJson.getMockImplementation();let respond;
  ctx.dbJson.mockImplementation(path=>path.startsWith('campaign_location_gm_notes?')
    ?new Promise(resolve=>{respond=resolve;}):delegate(path));
  const pending=ctx.editLocationContent(P);
  await vi.waitFor(()=>expect(respond).toBeTypeOf('function'));
  ctx.supabaseSession={user:{id:'account-2'}};
  respond([{campaign_id:A,location_id:P,gm_description:'Late SL note'}]);await pending;
  expect(element('adminEditorBody').innerHTML).toBeUndefined();
  await ctx.saveLocationContent(P);
  expect(ctx.dbJson.mock.calls.filter(([,opts])=>opts?.method)).toHaveLength(0);
  ctx.dbJson.mockImplementation(delegate);
  await ctx.editLocationContent(P);
  ctx.askConfirm=async()=>{ctx.centralCampaignId=B;return true;};
  await ctx.deleteLocationAsset('assetA');
  expect(ctx.locationAssetStorageFetch).not.toHaveBeenCalled();
  expect(ctx.dbJson.mock.calls.filter(([,opts])=>opts?.method)).toHaveLength(0);
});
