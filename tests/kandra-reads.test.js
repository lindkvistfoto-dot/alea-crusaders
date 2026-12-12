import {expect,it,vi} from 'vitest';
import {kandraReads} from '../features/map/kandra-reads.js';

function stalled(read){
  const release=[];
  const requests=Array.from({length:3},()=>read('campaign_images?select=id',{},
    ()=>new Promise(resolve=>release.push(resolve))));
  return async()=>{release.forEach(f=>f());await Promise.all(requests);};
}

it('keeps combat and writes immediate while the Kandra host reads panels',async()=>{
  const read=kandraReads(()=>1),finish=stalled(read);
  const background=vi.fn(async()=>42);
  const result=read('rpc/messenger_overview',{method:'POST'},background);
  for(const [path,method] of [['rpc/kandra_end_turn','POST'],['combat_instances','GET'],
    ['rpc/encounter_sync','POST'],['campaign_images','PATCH'],['campaign_journal_entries','POST']]){
    expect(await read(path,{method},async()=>'ok')).toBe('ok');
  }
  expect(background).not.toHaveBeenCalled();
  await finish();
  expect(await result).toBe(42);
  expect(background).toHaveBeenCalledOnce();
});

it('drops queued work on abort or a new identity and never caches another caller’s result',async()=>{
  let owner='first';
  const read=kandraReads(()=>owner),finish=stalled(read);
  const start=vi.fn(async()=>owner);
  const controller=new AbortController();
  const aborted=read('campaign_images',{signal:controller.signal},start);
  controller.abort();
  await expect(aborted).rejects.toMatchObject({name:'AbortError'});
  const stale=read('campaign_images',{},start);
  owner='second';
  const next=read('campaign_images',{},start);
  await finish();
  await expect(stale).rejects.toMatchObject({name:'AbortError'});
  expect(await next).toBe('second');
  expect(start).toHaveBeenCalledOnce();
});

it('releases the slot on failure and leaves other campaigns alone',async()=>{
  let owner='test';
  const read=kandraReads(()=>owner),finish=stalled(read);
  const failed=read('campaign_images',{},()=>{throw Error('offline');});
  const next=read('campaign_images',{},async()=>7);
  owner=null;
  expect(await read('campaign_images',{},async()=>8)).toBe(8);
  owner='test';
  await finish();
  await expect(failed).rejects.toThrow('offline');
  expect(await next).toBe(7);
});

it('bounds login catalogues separately so rules, panels and combat cannot block each other',async()=>{
  const read=kandraReads(()=>1),finish=stalled(read);
  const backlog=vi.fn(async()=>2);
  const panel=read('campaign_monsters?select=id',{},backlog);
  const release=[];
  const rules=['rule_magic_schools','rule_skills','rule_spells','rule_stands'].map(table=>
    read(table+'?select=id',{},()=>new Promise(resolve=>release.push(resolve))));
  expect(release).toHaveLength(3);
  expect(backlog).not.toHaveBeenCalled();
  for(const [path,method] of [['rule_skills','PATCH'],['campaign_npcs','POST'],['rpc/encounter_board','POST'],
    ['campaign_members','GET'],['rpc/read_adventure_live','POST'],['combatants','GET']]){
    expect(await read(path,{method},async()=>'ready')).toBe('ready');
  }
  await finish();
  expect(await panel).toBe(2);
  release[1]();
  await rules[1];
  expect(release).toHaveLength(4);
  release.forEach(resolve=>resolve());
  await Promise.all(rules);
});
