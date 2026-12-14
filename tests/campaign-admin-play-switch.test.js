import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { describe, it, expect, vi } from 'vitest';

const source=readFileSync(new URL('../legacy/app.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const block=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
const code=[
 block('const campaignIdPattern=', 'window.aleaKandraActive='),
 block('async function readCentralCampaign(', 'async function switchKandraPerspective('),
 block('let playCampaignPickerRead=', 'function closeAdminEditor(')
].join('\n');
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const A=id(1),B=id(2),K=id(3),C=id(4);
const campaigns=[{id:A,name:'Skelettbyns Hemlighet'},{id:B,name:'Provkampanj'},{id:K,name:'Kandra'},{id:C,name:'Arkiverad'}];
function setup({url='https://alea.test/alea/?view=adventure&map=old#old',env='development',admin=true,confirmed=true}={}){
 const location=new URL(url);
 location.assign=vi.fn();
 const nodes={
  admin:{classList:{contains:()=>false}},adminPlayCampaignStatus:{},adminPlayCampaignApply:{},
  adminPlayCampaign:{value:'',options:[],replaceChildren(){this.options=[];this.value='';},append(option){this.options.push(option);}}
 };
 const dbJson=vi.fn(async path=>path.startsWith('campaign_admin_archive?')?[{campaign_id:C}]:
   path.includes('&id=eq.')?campaigns.filter(row=>path.endsWith(row.id)):campaigns);
 const clear=vi.fn(),sync=vi.fn(),ask=vi.fn(async()=>confirmed);
 const runtime=createContext({
  window:{location,aleaRefreshLocation:{clear}},URL,URLSearchParams,dbJson,clearTimeout,
  kandraRoute:()=>location.searchParams.get('campaign')===K,KANDRA_CAMPAIGN:K,ALEA_SUPABASE_CONFIG:{name:env},
  activeUser:()=>({id:'SL',admin}),activeAdminSection:'overview',centralCampaignId:A,centralReady:true,
  centralSaveTimer:null,chars:[{_dbId:'old-hero'}],syncCharacterToCentral:sync,askConfirm:ask,
  $:id=>nodes[id],Option:function(text,value){Object.assign(this,{text,value});}
 });
 runInContext(code,runtime);
 return {runtime,location,dbJson,picker:nodes.adminPlayCampaign,status:nodes.adminPlayCampaignStatus,
  apply:nodes.adminPlayCampaignApply,clear,sync,ask};
}
describe('playing campaign from Administration',()=>{
 it('exposes an explicit action under Kampanjinnehåll, separate from legacy local records',()=>{
  expect(html.indexOf('id="adminPlayCampaign"')).toBeGreaterThan(html.indexOf('<h3>Kampanjinnehåll'));
  expect(html).toContain('onclick="applyPlayCampaign()"');
  expect(html).toContain('Lokal kampanjpost (byter inte spelkampanj)');
 });
 it('lists only other available campaigns and does not change anything on selection',async()=>{
  const {runtime,picker,location,apply,status,dbJson}=setup();
  await runtime.loadPlayCampaignPicker();
  expect(picker.options.map(o=>o.value)).toEqual(['',B,K]);
  expect(status.textContent).toContain('Skelettbyns Hemlighet');
  picker.value=B;runtime.updatePlayCampaignButton();
  expect(apply.disabled).toBe(false);
  expect(location.assign).not.toHaveBeenCalled();
  expect(dbJson.mock.calls.every(([,options])=>options===undefined)).toBe(true);
 });
 it('explicitly switches this tab after confirming and saving on the original campaign',async()=>{
  const {runtime,picker,location,clear,sync,ask}=setup();
  await runtime.loadPlayCampaignPicker();picker.value=B;await runtime.applyPlayCampaign();
  expect(ask).toHaveBeenCalledOnce();
  expect(runtime.centralCampaignId).toBe(A);
  expect(sync).toHaveBeenCalledWith({_dbId:'old-hero'});
  expect(sync.mock.invocationCallOrder[0]).toBeLessThan(location.assign.mock.invocationCallOrder[0]);
  expect(clear).toHaveBeenCalledOnce();
  expect(location.assign).toHaveBeenCalledWith('https://alea.test/alea/?campaign='+B);
 });
 it('never switches or writes when cancelled, no longer authorized, or saving fails',async()=>{
  for(const kind of ['cancel','archive','save error','not admin']){
   const {runtime,picker,location,dbJson,sync}=setup({confirmed:kind!=='cancel',admin:kind!=='not admin'});
   picker.value=B;
   if(kind==='archive')dbJson.mockResolvedValueOnce(campaigns).mockResolvedValueOnce([{campaign_id:B}]);
   if(kind==='save error')sync.mockRejectedValueOnce(Error('offline'));
   await runtime.applyPlayCampaign();
   expect(location.assign).not.toHaveBeenCalled();
   if(kind!=='save error')expect(sync).not.toHaveBeenCalled();
  }
 });
 it('loads the same explicit campaign for Tony without requiring administrator access',async()=>{
  const {runtime}=setup({url:'https://alea.test/?campaign='+B,env:'live',admin:false});
  expect(await runtime.readCentralCampaign()).toMatchObject({id:B});
 });
 it('does not silently switch to a different campaign after a malformed or inaccessible URL',async()=>{
  const denied=setup({url:'https://alea.test/?campaign='+id(99)});
  await expect(denied.runtime.readCentralCampaign()).rejects.toThrow('saknar åtkomst');
  expect(denied.dbJson).toHaveBeenCalledOnce();
  const invalid=setup({url:'https://alea.test/?campaign='});
  await expect(invalid.runtime.readCentralCampaign()).rejects.toThrow('ogiltig');
  expect(invalid.dbJson).not.toHaveBeenCalled();
 });
 it('retains the default and keeps Kandra out of LIVE',async()=>{
  const {runtime,picker}=setup({env:'live'});
  expect(await runtime.readCentralCampaign()).toMatchObject({id:A});
  await runtime.loadPlayCampaignPicker();
  expect(picker.options.map(o=>o.value)).toEqual(['',B]);
  const kandra=setup({env:'live',url:'https://alea.test/?campaign='+K});
  await expect(kandra.runtime.readCentralCampaign()).rejects.toThrow('kräver DEV');
 });
});
