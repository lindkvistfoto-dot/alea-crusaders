import {afterEach,expect,it,vi} from 'vitest';
import {combatRollPublisher} from '../features/map/combat-roll-publisher.js';
import {combatCues} from '../features/audio/combat-cues.js';

afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();});
const attack={kind:'attack',attackMode:'melee',roller:{id:'a'},target:{id:'b'}};
const faces=()=>[{sides:20,value:7}];
const drain=()=>new Promise(resolve=>setImmediate(resolve));
function setup(combine=true,send=vi.fn()){
  const fight={id:'fight',active:true};
  const publish=combatRollPublisher(fight,send,combine);
  // Mirror the real async boundary at the end of combatRollDice.
  async function roll(d=attack){
    const dice=faces();
    publish(d,'result',dice);
    return dice;
  }
  return {fight,publish,roll,calls:()=>send.mock.calls.map(([r])=>r)};
}
it.each(['attack','parry','shield','magic','antimagic','body'])('joins only the settled %s faces and verdict',async kind=>{
  const {publish,roll,calls}=setup();
  const d={...attack,kind},outcome=kind==='body'?'left_arm':'success';
  publish(d,'rolling');
  const dice=await roll(d);
  publish(d,'outcome',[],outcome,dice);
  await drain();
  expect(calls().map(c=>c.p_stage)).toEqual(['rolling','result']);
  expect(calls()[1]).toMatchObject({p_actor:'a',p_target:'b',p_outcome:outcome,p_faces:[[20,7]],p_kind:kind==='attack'?'melee':kind});
});
it('does not delay a result while waiting for confirmation',async()=>{
  const {publish,roll,calls}=setup();
  await roll();
  await drain();
  expect(calls()[0].p_outcome).toBeNull();
  const confirm={...attack,confirmation:true};
  publish(confirm,'rolling');
  const dice=await roll(confirm);
  publish(attack,'outcome',[],'perfect',dice);
  await drain();
  expect(calls().map(c=>[c.p_stage,c.p_confirmation,c.p_outcome])).toEqual([
    ['result',false,null],['rolling',true,null],['result',true,'perfect']]);
});
it.each(['legacy','stale','different','late','actor','target','kind','invalid'])('preserves independent messages for %s',async reason=>{
  const {publish,roll,calls}=setup(reason!=='legacy');
  const dice=await roll();
  if(reason==='late')await drain();
  const d={...attack};
  if(reason==='actor')d.roller={id:'other'};
  if(reason==='target')d.target={id:'other'};
  if(reason==='kind')d.kind='magic';
  publish(d,'outcome',[],reason==='invalid'?'unknown':'fail',reason==='stale'?undefined:reason==='different'?faces():dice);
  await drain();
  expect(calls().map(c=>c.p_stage)).toEqual(['result','outcome']);
  expect(calls()[0].p_outcome).toBeNull();
});
it('drops hidden rolls and stops queued DEV deliveries when leaving the encounter',async()=>{
  const {fight,publish,roll,calls}=setup();
  for(const key of ['roller','target'])await roll({...attack,[key]:{id:'secret',visible_to_players:false}});
  await drain();
  expect(calls()).toEqual([]);
  publish(attack,'rolling');
  fight.active=false;
  await drain();
  expect(calls()).toEqual([]);
});
it('keeps order through a slow or failed rolling notification without holding up local dice',async()=>{
  vi.spyOn(console,'warn').mockImplementation(()=>{});
  let fail;
  const send=vi.fn().mockImplementationOnce(()=>new Promise((_,reject)=>{fail=reject;}));
  const {publish,roll,calls}=setup(true,send);
  publish(attack,'rolling');
  const dice=await roll();
  publish(attack,'outcome',[],'fail',dice);
  await drain();
  expect(calls()).toHaveLength(1);
  fail(Error('offline'));
  await drain();
  expect(calls()[1]).toMatchObject({p_stage:'result',p_outcome:'fail'});
});
const row=(cue,id)=>({campaign_id:'local',created_by:'gm',cue_key:cue,id});
it('bundles simultaneous sounds in order without dropping repeated cues or blocking a later task',async()=>{
  vi.useFakeTimers();
  let resolve;
  const write=vi.fn().mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));
  const add=combatCues(()=>true,write);
  const a=add(row('dice.land',1));
  await Promise.resolve();
  const b=add(row('melee.miss',2)),c=add(row('melee.miss',3));
  await vi.runAllTimersAsync();
  expect(write.mock.calls).toEqual([[[row('dice.land',1),row('melee.miss',2),row('melee.miss',3)]]]);
  const next=add(row('dice.roll',4));
  await vi.runAllTimersAsync();
  expect(await next).toBe(true);
  expect(write.mock.calls[1]).toEqual([row('dice.roll',4)]);
  resolve();
  expect(await Promise.all([a,b,c])).toEqual([true,true,true]);
});
it.each(['campaign_id','created_by'])('prevents batches across changed %s and checks access on flush',async field=>{
  const write=vi.fn(),allowed=vi.fn(()=>true);
  const add=combatCues(allowed,write);
  const next={...row('dice.land',2),[field]:'other'};
  expect(await Promise.all([add(row('dice.roll',1)),add(next)])).toEqual([false,true]);
  expect(write.mock.calls).toEqual([[next]]);
  allowed.mockReturnValue(false);
  expect(await add(row('dice.roll',3))).toBe(false);
  expect(write).toHaveBeenCalledTimes(1);
});
it('reports a failed sound batch once and never retries ambiguous writes',async()=>{
  vi.spyOn(console,'warn').mockImplementation(()=>{});
  const write=vi.fn().mockRejectedValue(Error('offline')),add=combatCues(()=>true,write);
  expect(await Promise.all([add(row('dice.roll',1)),add(row('dice.land',2))])).toEqual([false,false]);
  expect(write).toHaveBeenCalledTimes(1);
});

it('separates time queued behind a slow roll from time awaiting the server',async()=>{
  let t=100;
  vi.spyOn(performance,'now').mockImplementation(()=>t);
  const measure=vi.fn();
  let resolve;
  const send=vi.fn().mockImplementationOnce(()=>new Promise(r=>{resolve=r}))
    .mockImplementationOnce(async()=>{t+=50;});
  const publish=combatRollPublisher({id:'f',active:true},send,true,measure);
  publish(attack,'rolling');await drain();
  t+=100;publish(attack,'result',faces());await drain();
  expect(send).toHaveBeenCalledTimes(1);
  t+=400;resolve();await drain();
  expect(measure.mock.calls).toEqual([[0,500],[400,50]]);
});
