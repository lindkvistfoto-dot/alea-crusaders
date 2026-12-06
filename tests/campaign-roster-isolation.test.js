import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { it, expect, vi } from 'vitest';

const source = readFileSync(new URL('../legacy/app.js', import.meta.url), 'utf8');
const code = source.slice(source.indexOf('let centralRosterLoad=0;'), source.indexOf('function storeSession('));
const A='campaign-A', B='campaign-B';
function makeRuntime() {
  const calls=[];
  const old = [{_dbId:'previous-hero',identity:{namn:'A Hero'}}];
  let select = B;
  let get = async () => [];
  const runtime = createContext({
    chars:old,centralCampaignId:A,centralReady:true,centralCampaignRole:'gm',centralSaveTimer:null,
    centralCharacterSnapshots:new Map(),window:{},document:{getElementById:()=>null},activeUser:()=>({id:'owner',admin:true}),
    ensureCentralCampaign:async()=>({id:runtime.centralCampaignId=select}),clearTimeout,setTimeout,
    loadCampaignMapRole:()=>{},loadCampaignPlayerProfiles:()=>{},ensureEquipmentState:()=>{},refreshEquippedWeaponGrip:()=>false,
    syncCalculated:()=>{},preloadCharacterCombatIcons:()=>{},localStorage:{setItem:vi.fn()},
    canEditCharacter:()=>true,canManageCharacters:()=>true,supabaseSession:{user:{id:'owner'}},
    ALEA_SCHEMA_VERSION:1,cleanCharacterForDb:()=>({}),
    dbJson:async(url,params)=>{calls.push({url,params});return get(url,params);}
  });
  runInContext(code,runtime);
  return {runtime,calls,select:(id)=>{select=id;},get:(fn)=>{get=fn;},old};
}
it('loads a truly empty central campaign without inserting any previous local figures',async()=>{
  const {runtime,calls}=makeRuntime();
  await runtime.loadCentralData();
  expect(runtime.chars).toHaveLength(0);
  expect(runtime.centralReady).toBe(true);
  expect(calls.map(x=>x.params?.method||'GET')).toEqual(['GET']);
  expect(runtime.localStorage.setItem).not.toHaveBeenCalled();
});
it('does not accept a wrong-campaign row or a response from an earlier selected campaign',async()=>{
  const {runtime,get,select}=makeRuntime();
  let resolveFirst;
  get(url=>url.includes(B)?new Promise(resolve=>{resolveFirst=resolve;}):[{id:'hero-A',campaign_id:A,data:{}}]);
  const first=runtime.loadCentralData();
  await vi.waitFor(()=>expect(resolveFirst).toBeTypeOf('function'));
  select(A);await runtime.loadCentralData();
  resolveFirst([{id:'hero-B',campaign_id:B,data:{}}]);await first;
  expect(runtime.chars.map(x=>x._dbId)).toEqual(['hero-A']);
  get(async()=>[{id:'foreign',campaign_id:B,data:{}}]);
  await runtime.loadCentralData();expect(runtime.chars).toHaveLength(0);
});
it('creates an explicitly saved new actor in the current campaign and never moves an edited actor',async()=>{
  const {runtime,calls,get}=makeRuntime();
  get(async(url,params)=>params?.method==='POST'?[{id:'new-hero'}]:[]);
  await runtime.loadCentralData();
  await runtime.syncCharacterToCentral({identity:{namn:'new'}});
  await runtime.syncCharacterToCentral({_dbId:'previous-hero',identity:{namn:'edited'}});
  expect(JSON.parse(calls[1].params.body).campaign_id).toBe(B);
  expect(calls[2].url).toBe('characters?campaign_id=eq.'+B+'&id=eq.previous-hero');
  expect(JSON.parse(calls[2].params.body)).not.toHaveProperty('campaign_id');
});
