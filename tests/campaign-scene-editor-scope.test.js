import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {it,expect,vi} from 'vitest';

const code=readFileSync(new URL('../features/combat/admin-scenes.js',import.meta.url),'utf8');
const A='campaign-A',B='campaign-B',P='scene-A',Q='scene-B';
const scopeBlock=code.slice(code.indexOf('function captureCampaignSceneScope'),code.indexOf('async function deleteCombatSceneStoredImage'));
const saveBlock=code.slice(code.indexOf('async function saveEventCombatMapEditor'));
const row={id:P,campaign_id:A,name:'A',background_image_path:A+'/'+P+'/image.webp'};
function run(){
  const nodes=new Map();
  const element=key=>{
    if(!nodes.has(key))nodes.set(key,{classList:{contains:()=>false,remove:()=>{}},
      value:key==='ecSceneName'?'A':'',remove:()=>{}});
    return nodes.get(key);
  };
  const ctx=createContext({
    centralCampaignId:A,supabaseSession:{user:{id:'account-1'}},activeUser:()=>({id:ctx.supabaseSession.user.id}),
    campaignCombatScenes:[row,{id:Q,campaign_id:B,name:'B'}],canManageCampaignMaps:()=>true,
    $:element,escAttr:s=>s,document:{querySelector:()=>null},alert:vi.fn(),console:{error:vi.fn(),warn:vi.fn()},
    eventCombatEditorState:null,renderEventCombatMapEditor:vi.fn(),
    renderAdminCombatSceneList:vi.fn(),renderAdminOverviewCounts:vi.fn(),
    showBackupToast:vi.fn(),closeAdminEditor:vi.fn(),refreshAdminCombatScenes:vi.fn(),
    askConfirm:vi.fn(async()=>true),deleteCombatSceneStoredImage:vi.fn(async()=>{}),
    dbJson:vi.fn(async()=>[row]),combatSceneAvailableMaps:()=>[],eventCombatSettings:()=>({}),
    loadEventCombatCombatantIcons:async()=>{},loadEventCombatEditorBackgroundImage:async()=>{}
  });
  runInContext(scopeBlock+'\n'+saveBlock,ctx);return {ctx,element};
}
it('does not open a foreign scene or request its legacy hexes and figures',async()=>{
  const {ctx}=run();await ctx.openCampaignCombatSceneEditor(Q);
  expect(ctx.dbJson.mock.calls.map(([path])=>path)).toEqual([
    'campaign_combat_scenes?campaign_id=eq.'+A+'&id=eq.'+Q+'&select=*&limit=1']);
  expect(ctx.renderEventCombatMapEditor).not.toHaveBeenCalled();
});
it('deletes only an allowlisted current-campaign scene with a returned identity before storage cleanup',async()=>{
  const {ctx}=run();
  await ctx.deleteCampaignCombatScene(Q);
  expect(ctx.askConfirm).not.toHaveBeenCalled();
  expect(ctx.dbJson).not.toHaveBeenCalled();
  ctx.dbJson.mockResolvedValueOnce([]);
  await ctx.deleteCampaignCombatScene(P);
  expect(ctx.deleteCombatSceneStoredImage).not.toHaveBeenCalled();
  await ctx.deleteCampaignCombatScene(P);
  const [path,opts]=ctx.dbJson.mock.calls.at(-1);
  expect(path).toContain('campaign_id=eq.'+A+'&id=eq.'+P);
  expect(opts.method).toBe('DELETE');
  expect(ctx.deleteCombatSceneStoredImage).toHaveBeenCalledOnce();
  expect(ctx.deleteCombatSceneStoredImage).toHaveBeenCalledWith(row.background_image_path);
});
it('does not delete after the selected campaign changes while confirming',async()=>{
  const {ctx}=run();
  ctx.askConfirm.mockImplementation(async()=>{ctx.centralCampaignId=B;return true;});
  await ctx.deleteCampaignCombatScene(P);
  expect(ctx.dbJson).not.toHaveBeenCalled();
});
it('does not replace terrain or combatant rows when the current-campaign scene did not save',async()=>{
  const {ctx}=run();
  await ctx.openCampaignCombatSceneEditor(P);
  ctx.dbJson.mockClear();
  ctx.dbJson.mockResolvedValueOnce([]);
  await ctx.saveEventCombatMapEditor();
  expect(ctx.dbJson).toHaveBeenCalledTimes(1);
  const [path,opts]=ctx.dbJson.mock.calls[0];
  expect(path).toContain('campaign_id=eq.'+A+'&id=eq.'+P);
  expect(opts.method).toBe('PATCH');
  expect(JSON.parse(opts.body)).not.toHaveProperty('campaign_id');
});
