import {expect, test, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app = readFileSync(new URL('../legacy/app.js',import.meta.url),'utf8');
const candidate = app.slice(app.indexOf('async function readCentralCampaign('),app.indexOf('function characterSyncPayload'));
const record = (campaign='A',id='remote-1')=>({
  id, campaign_id:campaign, name:'Evalin Hugger', is_npc:false,
  data:{identity:{namn:'possibly stale'},newsText:'Approved from this campaign',figureImages:{base:'data:image/png;base64,AAAA'}},
});
function setup(request,{admin=false}={}){
  const window={};
  const runtime={
    window, centralReady:true, centralCampaignId:'A', supabaseSession:{user:{id:'account-1'}},
    account:'account-1', chars:[{_dbId:'local-cache',figureImages:{base:'cached'}}],
    localStorage:{setItem:vi.fn()},centralSaveTimer:null,clearTimeout,
    activeUser:()=>({id:runtime.account,admin}),
    loadCampaignMapRole(){}, dbJson(query){
      if(query.startsWith('campaigns?'))return [{id:'A',name:'Skelettbyns Hemlighet'}];
      if(query.startsWith('profiles?'))return [];
      return request(query);
    },
    ensureEquipmentState(){},refreshEquippedWeaponGrip(){},isRetiredSpellName(){},
    syncCalculated(){},preloadCharacterCombatIcons(){},characterSyncFingerprint(){},scheduleCentralSave(){},
  };
  runInNewContext(candidate+'\nwindow.readCampaign=loadCentralData;',runtime);
  return runtime;
}

test('news only adopts rows from the campaign scoped central response',async()=>{
  const runtime=setup(async query=>{
    expect(query).toContain('characters?campaign_id=eq.A&');
    return [record(),record('B','wrong-campaign')];
  });
  const reader=runtime.window.aleaGetAuthorizedChronicleRoster;
  expect(reader()).toEqual([]);
  await runtime.window.readCampaign();
  expect(reader()).toEqual([{_dbId:'remote-1',identity:{namn:'Evalin Hugger'},isNpc:false,newsText:'Approved from this campaign',figureImages:{base:'data:image/png;base64,AAAA'}}]);
  runtime.centralCampaignId='B';
  expect(reader()).toEqual([]);
  runtime.centralCampaignId='A';
  runtime.account='account-2';
  expect(reader()).toEqual([]);
  runtime.supabaseSession=null;
  expect(reader()).toEqual([]);
});

test('empty or failed central read never authorizes a cached or locally imported hero',async()=>{
  const empty=setup(async()=>[],{admin:true});
  await empty.window.readCampaign();
  expect(empty.chars).toEqual([]);
  expect(empty.localStorage.setItem).not.toHaveBeenCalled();
  expect(empty.window.aleaGetAuthorizedChronicleRoster()).toEqual([]);
  const failed=setup(async()=>{throw new Error('unavailable')});
  await expect(failed.window.readCampaign()).rejects.toThrow('unavailable');
  expect(failed.chars).toEqual([]);
  expect(failed.localStorage.setItem).not.toHaveBeenCalled();
  expect(failed.window.aleaGetAuthorizedChronicleRoster()).toEqual([]);
});

test('starting a reload removes old art immediately and a late old request stays closed',async()=>{
  let first = true;
  const late=Promise.withResolvers();
  let requests=0;
  const runtime=setup(async()=>{requests++;return first?[record()]:requests===2?late.promise:[]});
  const read=runtime.window.readCampaign, current=runtime.window.aleaGetAuthorizedChronicleRoster;
  await read();
  expect(current()).toHaveLength(1);
  first=false;
  const old=read();
  expect(current()).toEqual([]);
  await vi.waitFor(()=>expect(requests).toBe(2));
  const newer=read();
  await newer;
  late.resolve([record()]);
  await old;
  expect(current()).toEqual([]);
});
