import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {it,expect,vi} from 'vitest';

const code=readFileSync(new URL('../legacy/app.js',import.meta.url),'utf8');
const block=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)));
const A='campaign-A',B='campaign-B',ID='object-A',OTHER='object-B';
const row={id:ID,campaign_id:A,name:'A',image_path:A+'/image',combat_icon_path:A+'/icon'};
const other={...row,id:OTHER,campaign_id:B};
const readers={
  campaign_npcs:'deleteCampaignNpc',campaign_monsters:'deleteCampaignMonster',
  campaign_sites:'deleteCampaignSite',campaign_locations:'deleteCampaignLocation',campaign_maps:'deleteCampaignMap'
};
function fixture(){
  const ctx=createContext({
    centralCampaignId:A,activeUser:()=>({id:ctx.supabaseSession.user.id}),supabaseSession:{user:{id:'old'}},
    canManageCampaignMaps:()=>true,askConfirm:vi.fn(async()=>true),dbJson:vi.fn(async()=>[row]),
    campaignNpcs:[row,other],campaignMonsters:[row,other],campaignSites:[row,other],
    campaignLocations:[row,other],campaignMaps:[row,other],campaignActiveMapId:null,
    deleteNpcPortraitAsset:vi.fn(async()=>{}),deleteCombatIconAsset:vi.fn(async()=>{}),
    mapStorageFetch:vi.fn(async()=>({ok:true})),revokeMapImageUrls:vi.fn(),
    renderAdminCampaignContent:vi.fn(),renderAdminOverviewCounts:vi.fn(),renderAdminMaps:vi.fn(),
    loadCampaignContentData:async()=>{},loadCampaignPlaceData:async()=>{},loadCampaignMaps:async()=>{},
    alert:vi.fn(),console:{warn:vi.fn()}
  });
  const blocks=[
    block('const legacyCampaignDeletionFields=', 'function editCampaignMonster'),
    block('async function deleteCampaignMonster(id){','let activatingCampaignMap='),
    block('async function deleteCampaignSite(id){','function locationAmbienceOptions'),
    block('async function deleteCampaignLocation(id){','let mapAreaEditMap='),
    block('async function deleteCampaignMap(id){','function normalizeSiteKey')
  ];
  runInContext(blocks.join('\n'),ctx);
  return ctx;
}
it('has no mutation for other campaign rows or stale account confirmations',async()=>{
  for(const name of Object.values(readers)){
    const ctx=fixture();
    await ctx[name](OTHER);
    expect(ctx.askConfirm).not.toHaveBeenCalled();
    ctx.askConfirm.mockImplementation(async()=>{ctx.supabaseSession={user:{id:'new'}};return true;});
    await ctx[name](ID);
    expect(ctx.dbJson).not.toHaveBeenCalled();
    expect(ctx.deleteNpcPortraitAsset).not.toHaveBeenCalled();
    expect(ctx.deleteCombatIconAsset).not.toHaveBeenCalled();
    expect(ctx.mapStorageFetch).not.toHaveBeenCalled();
  }
});
it('confirms exact-campaign deletes by table and scope without cleaning any assets',async()=>{
  for(const [table,name] of Object.entries(readers)){
    const ctx=fixture();await ctx[name](ID);
    const [url,opts]=ctx.dbJson.mock.calls[0];
    expect(url).toContain(table+'?campaign_id=eq.'+A+'&id=eq.'+ID);
    expect(opts.method).toBe('DELETE');
    expect(opts.headers.Prefer).toBe('return=representation');
    expect(ctx.deleteNpcPortraitAsset).not.toHaveBeenCalled();
    expect(ctx.deleteCombatIconAsset).not.toHaveBeenCalled();
    expect(ctx.mapStorageFetch).not.toHaveBeenCalled();
  }
});
it('does not purge files when the delete is unconfirmed or the recorded path is outside scope',async()=>{
  const ctx=fixture();
  ctx.dbJson.mockResolvedValueOnce([]);
  await ctx.deleteCampaignNpc(ID);
  expect(ctx.deleteNpcPortraitAsset).not.toHaveBeenCalled();
  ctx.dbJson.mockResolvedValueOnce([{...row,image_path:B+'/image',combat_icon_path:B+'/icon'}]);
  await ctx.deleteCampaignMonster(ID);
  expect(ctx.deleteNpcPortraitAsset).not.toHaveBeenCalled();
  expect(ctx.deleteCombatIconAsset).not.toHaveBeenCalled();
  expect(ctx.mapStorageFetch).not.toHaveBeenCalled();
});
