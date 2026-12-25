import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { it, expect, vi } from 'vitest';

const source = readFileSync(new URL('../legacy/app.js', import.meta.url), 'utf8');
const block=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
const code=[block('async function readCentralCampaign(', 'async function switchKandraPerspective('),
  block('async function readCampaignPlayerProfiles(', 'function storeSession('),
  block("let mapRoleScope=''",'async function loadCampaignDayState(')].join('\n');
const A='campaign-A', B='campaign-B';
function makeRuntime() {
  const calls=[];
  let select=B, account='owner', get;
  const runtime = createContext({
    chars:[{_dbId:'previous-hero',identity:{namn:'A Hero'}}],
    centralCampaignId:A,centralReady:true,centralCampaignRole:'gm',centralSaveTimer:null,
    campaignPlayerProfiles:[],centralCharacterSnapshots:new Map(),window:{},document:{getElementById:()=>null},
    activeUser:()=>({id:account,admin:true}),requestedPlayCampaign:()=>null,kandraRoute:()=>false,KANDRA_CAMPAIGN:'kandra',
    clearTimeout,setTimeout,ensureEquipmentState:()=>{},refreshEquippedWeaponGrip:()=>false,
    syncCalculated:()=>{},preloadCharacterCombatIcons:()=>{},localStorage:{setItem:vi.fn()},
    canEditCharacter:()=>true,canManageCharacters:()=>true,supabaseSession:{user:{id:account}},
    ALEA_SCHEMA_VERSION:1,cleanCharacterForDb:()=>({}),
    dbJson:async(url,params)=>{calls.push({url,params});return get?get(url,params):fallback(url);}
  });
  const fallback=url=>url.startsWith('campaigns?')?[{id:select}]:[];
  runInContext(code,runtime);
  return {runtime,calls,select:(id)=>{select=id;},changeAccount:(id)=>{account=id;runtime.supabaseSession={user:{id}};},
    get:(fn)=>{get=(url,params)=>fn(url,params)??fallback(url);}};
}
it('loads a truly empty central campaign without inserting any previous local figures',async()=>{
  const {runtime,calls}=makeRuntime();
  await runtime.loadCentralData();
  expect(runtime.chars).toHaveLength(0);
  expect(runtime.centralReady).toBe(true);
  expect(calls.map(x=>x.params?.method||'GET')).toEqual(['GET','GET','GET','GET']);
  expect(runtime.localStorage.setItem).not.toHaveBeenCalled();
});
it('does not accept a wrong-campaign row or a response from an earlier selected campaign',async()=>{
  const {runtime,get,select}=makeRuntime();
  let resolveFirst;
  get(url=>url.startsWith('characters?')?(url.includes(B)?new Promise(resolve=>{resolveFirst=resolve;}):[{id:'hero-A',campaign_id:A,data:{}}]):undefined);
  const first=runtime.loadCentralData();
  await vi.waitFor(()=>expect(resolveFirst).toBeTypeOf('function'));
  select(A);await runtime.loadCentralData();
  resolveFirst([{id:'hero-B',campaign_id:B,data:{}}]);await first;
  expect(runtime.chars.map(x=>x._dbId)).toEqual(['hero-A']);
  get(url=>url.startsWith('characters?')?[{id:'foreign',campaign_id:B,data:{}}]:undefined);
  await runtime.loadCentralData();expect(runtime.chars).toHaveLength(0);
});
it('does not apply an earlier campaign lookup across account replacement',async()=>{
  const {runtime,get,select,changeAccount,calls}=makeRuntime();
  let deferred,lookups=0;
  get(url=>url.startsWith('campaigns?')&&++lookups===1?new Promise(resolve=>{deferred=resolve;}):undefined);
  const first=runtime.loadCentralData();
  await vi.waitFor(()=>expect(deferred).toBeTypeOf('function'));
  changeAccount('new-account');select(A);await runtime.loadCentralData();
  deferred([{id:B}]);await first;
  expect(runtime.centralCampaignId).toBe(A);
  expect(runtime.centralReady).toBe(true);
  expect(calls.filter(x=>x.url.includes(B))).toHaveLength(0);
});
it('does not apply earlier role or profile responses after a new account selects a campaign',async()=>{
  const {runtime,get,select,changeAccount}=makeRuntime();
  let oldRole,oldProfiles,profileReads=0;
  get(url=>url.startsWith('campaign_members?')?(url.includes(B)?new Promise(resolve=>{oldRole=resolve;}):[{role:'player'}]):
    url.startsWith('profiles?')?(++profileReads===1?new Promise(resolve=>{oldProfiles=resolve;}):[{id:'new-account'}]):undefined);
  const first=runtime.loadCentralData();
  await vi.waitFor(()=>expect(oldProfiles).toBeTypeOf('function'));
  changeAccount('new-account');select(A);await runtime.loadCentralData();
  oldRole([{role:'gm'}]);oldProfiles([{id:'old-account'}]);await first;
  expect(runtime.centralCampaignId).toBe(A);
  expect(runtime.centralCampaignRole).toBe('player');
  expect(runtime.campaignPlayerProfiles).toEqual([{id:'new-account'}]);
});
it('creates an explicitly saved new actor in the current campaign and never moves an edited actor',async()=>{
  const {runtime,calls,get}=makeRuntime();
  get((url,params)=>params?.method==='POST'?[{id:'new-hero'}]:undefined);
  await runtime.loadCentralData();
  await runtime.syncCharacterToCentral({identity:{namn:'new'}});
  await runtime.syncCharacterToCentral({_dbId:'previous-hero',identity:{namn:'edited'}});
  const [post,patch]=calls.filter(x=>x.params);
  expect(JSON.parse(post.params.body).campaign_id).toBe(B);
  expect(patch.url).toBe('characters?campaign_id=eq.'+B+'&id=eq.previous-hero');
  expect(JSON.parse(patch.params.body)).not.toHaveProperty('campaign_id');
});

it('links to Bystrid from DEV only for a visible campaign without changing the default or adding reads',async()=>{
  const {runtime,calls,get}=makeRuntime();
  const id='8cc37c85-5b1a-4fea-805f-9b9862e698dc';
  const link={removeAttribute(name){delete this[name];}};
  runtime.document.getElementById=key=>key==='devBystridLink'?link:null;
  runtime.window.ALEA_SUPABASE_CONFIG={name:'development'};
  const rows=[{id},{id:A,name:'Skelettbyns Hemlighet'}];
  get(url=>url.startsWith('campaigns?')?rows:null);
  await runtime.loadCentralData();
  expect(runtime.centralCampaignId).toBe(A);
  expect(calls.filter(c=>c.url.startsWith('campaigns?'))).toHaveLength(1);
  expect(link.hidden).toBe(false);
  expect(link.href).toBe('?campaign='+id+'&view=adventure');
  runtime.window.ALEA_SUPABASE_CONFIG.name='production';
  await runtime.loadCentralData();
  expect(link.hidden).toBe(true);
  expect(link.href).toBeUndefined();
  runtime.window.ALEA_SUPABASE_CONFIG.name='development';
  rows.shift();
  await runtime.loadCentralData();
  expect(link.hidden).toBe(true);
  expect(link.href).toBeUndefined();
});
