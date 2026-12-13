import {expect,it,vi} from 'vitest';
import {gmBattle} from '../features/map/gm-battle.js';
import {readGmStepBoard} from '../features/map/kandra-step.js';
import {liveTravel} from '../features/map/adventure-live.js';

const args={p_combatant_id:'hero',p_from_q:-1,p_from_r:6,p_path:[{q:0,r:6},{q:1,r:6}]};
const move={id:'hero',q:1,r:6,movement_remaining:8,interrupted:false};

function fixture(options={}){
  const context={gm:true,separateBattle:true,active:true,presented:true,id:'battle',
    scope:'campaign_id=eq.c&map_id=eq.m&session_id=eq.s',...options.context};
  const fight={id:'battle',campaign_id:'c',map_id:'m',session_id:'s',active_actor_id:'hero',
    status:'active',round_number:3,phase:'movement',settings:{origin:'adventure',position_scope:'battle'}};
  const row={...fight,actors:[{...move},{id:'next'}],actions:[],hexes:[],objects:[],triggers:[],
    effects:[],areas:[],log:[],indicators:[],ammo:[]};
  const get=vi.fn(async()=>[row]),load=vi.fn(async(id,options)=>options?.gmStepBoard?.fight);
  const state={user:'gm',fight,simple:true};
  const travel=options.travel||{move:vi.fn(()=>true),clear:vi.fn()};
  const battle=gmBattle({environment:'development',current:()=>state.fight,owner:()=>state.user,
    simple:()=>state.simple,read:current=>readGmStepBoard(get,context,current),load,travel,...options,context});
  return {battle,context,state,travel,get,load,row};
}

it('leaves LIVE, players, Kandra step trials and exploration maps on their own paths',()=>{
  for(const options of [{environment:'live'},{environment:undefined},{trial:true},
    {context:{gm:false}},{context:{separateBattle:false}}])expect(fixture(options).battle).toBeNull();
});

it('requires the current user, actor, map, session and ordinary movement at send and acknowledgement',()=>{
  for(const change of [
    f=>f.context.presented=false,f=>f.context.active=false,f=>f.state.simple=false,
    f=>f.state.fight.session_id='elsewhere',f=>f.state.fight.map_id='elsewhere',
    f=>f.state.fight.campaign_id='elsewhere',f=>f.state.fight.settings.position_scope='exploration',
    f=>f.state.fight.status='paused',f=>f.state.user=null,f=>f.state.fight.phase='initiative',
    f=>f.state.fight.active_actor_id='next'
  ]){
    const f=fixture(),confirm=f.battle.prepare(args);
    change(f);
    expect(f.battle.prepare(args)).toBeNull();
    expect(confirm(move)).toBe(false);
    expect(f.travel.move).not.toHaveBeenCalled();
  }
  expect(fixture().battle.prepare({...args,p_combatant_id:'next'})).toBeNull();
});

it('only animates the complete confirmed path once, before the read, and keeps elapsed time on redraw',async()=>{
  let t=10;
  const travel=liveTravel({now:()=>t,motion:()=>80});
  const token=()=>({animate:vi.fn(()=>({cancel:vi.fn(),finished:new Promise(()=>{})}))});
  const a=token(),b=token(),grid={xPitch:20,rowPitch:16};
  travel.render([{id:'hero',token:a,cell:[-1,6]}],grid);
  const {battle,get,load,row}=fixture({travel});
  expect(battle.keepOrigin).toBe(true);
  const confirm=battle.prepare(args);
  for(const invalid of [null,{...move,id:'next'},{...move,q:0},{...move,r:5},{...move,interrupted:true}]){
    expect(confirm(invalid)).toBe(false);
  }
  expect(a.animate).not.toHaveBeenCalled();
  expect(confirm(move)).toBe(true);
  expect(confirm(move)).toBe(true);
  expect(a.animate).toHaveBeenCalledTimes(1);
  expect(a.animate.mock.calls[0][0].map(x=>x.transform)).toEqual([
    'translate(0px,0px)','translate(20px,0px)','translate(40px,0px)']);
  expect(battle.played(move)).toBe(true);
  expect(battle.played({...move})).toBe(false);
  expect(get).not.toHaveBeenCalled();
  row.actions.push({id:'full-move'});
  row.triggers.push({id:'trigger'});
  await battle.reload('battle',{actor:'hero',move});
  expect(get).toHaveBeenCalledTimes(1);
  expect(get.mock.calls[0][0]).toContain('id=eq.battle&campaign_id=eq.c&map_id=eq.m&session_id=eq.s');
  expect(load.mock.calls[0][1].gmStepBoard).toMatchObject({actions:row.actions,triggers:row.triggers});
  t+=150;
  travel.render([{id:'hero',token:b,cell:[1,6]}],grid);
  expect(b.animate.mock.results[0].value.currentTime).toBe(150);
});

it('falls back to the full loader once for stale, incomplete, capped or unsupported responses',async()=>{
  for(const change of [
    f=>f.row.actors[0].q=4,f=>f.row.actors[0].movement_remaining=9,
    f=>f.row.session_id='different',f=>f.row.round_number++,f=>f.row.active_actor_id='next',
    f=>f.row.phase='initiative',f=>f.row.active_responder_id='next',
    f=>delete f.row.ammo,f=>f.row.actions=Array(60).fill({}),f=>f.row.areas.push({}),
    f=>f.row.effects.push({}),f=>f.get.mockRejectedValueOnce(Error('read failed'))
  ]){
    const f=fixture();
    f.battle.prepare(args)(move);
    change(f);
    await f.battle.reload('battle',{actor:'hero',move});
    expect(f.get).toHaveBeenCalledTimes(1);
    expect(f.load.mock.calls).toEqual([['battle']]);
    expect(f.travel.move).toHaveBeenCalledTimes(1);
  }
});

it('skips the combined query for special movement or an unconfirmed response',async()=>{
  const f=fixture();
  await f.battle.reload('battle',{actor:'hero',move});
  f.state.simple=false;
  expect(f.battle.keepOrigin).toBe(false);
  await f.battle.reload('battle',{actor:'next'});
  expect(f.get).not.toHaveBeenCalled();
  expect(f.load.mock.calls).toEqual([['battle'],['battle']]);
});

it('does not turn a missing animation into a failed write',async()=>{
  for(const animate of [()=>false,()=>{throw Error('SVG removed');}]){
    const {battle,load}=fixture({travel:{move:animate,clear:vi.fn()}});
    expect(battle.prepare(args)(move)).toBe(true);
    expect(battle.played(move)).toBe(false);
    await battle.reload('battle',{actor:'hero',move});
    expect(load.mock.calls[0][1].gmStepBoard.actors[0].q).toBe(1);
  }
});

it('discards late arrivals on switching view, account or board, including same-ID replacement',async()=>{
  for(const change of [f=>f.state.user='other',f=>f.context.active=false,
      f=>f.state.fight={...f.state.fight},f=>f.context.presented=false]){
    const f=fixture();
    f.battle.prepare(args)(move);
    const loading=f.battle.reload('battle',{actor:'hero',move});
    change(f);
    await loading;
    expect(f.load).not.toHaveBeenCalled();
  }
});

it('reads the new actor in the same round and never reuses a previous turn snapshot',async()=>{
  const f=fixture();
  f.row.active_actor_id='next';
  const next=await f.battle.reload('battle',{actor:'next'});
  expect(next.active_actor_id).toBe('next');
  f.row.active_actor_id='hero';
  expect((await f.battle.reload('battle',{actor:'hero'})).active_actor_id).toBe('hero');
  expect(f.get).toHaveBeenCalledTimes(2);
});

function attackFixture(){
  const f=fixture();
  const result={resolution_id:'roll',hit_resolved:true,parry_decision:'failed',parry_action_id:'parry'};
  const action={id:'attack',action_type:'attack',target_combatant_id:'next',combatant_id:'hero',round_number:3,status:'resolved'};
  f.row.actions=[{...action,result:{...result}},{id:'parry',action_type:'parry',status:'resolved',round_number:3,
    combatant_id:'next',result:{reaction_to_action_id:'attack'}}];
  return {...f,refresh:(preserve=false)=>f.battle.afterAttack({fight:f.state.fight,owner:'gm',action},result,preserve)};
}

it('reads the committed attack and reaction in one GM request without changing target selection',async()=>{
  for(const preserve of [true,false]){
    const f=attackFixture();
    await f.refresh(preserve);
    expect(f.get).toHaveBeenCalledTimes(1);
    expect(f.load).toHaveBeenCalledExactlyOnceWith('battle',{preserveSelectedTarget:preserve,
      gmStepBoard:expect.objectContaining({actions:f.row.actions})});
  }
});
it('does a normal read for missing, stale, unsupported or failed post-attack reads',async()=>{
  for(const change of [
    f=>f.row.actions=[],f=>f.row.actions.pop(),f=>f.row.actions[1].result.reaction_to_action_id='other',f=>f.row.actions[0].result.resolution_id='earlier',
    f=>delete f.row.actions[0].result.parry_decision,f=>f.row.actions[0].result.parry_action_id='other',
    f=>f.row.active_actor_id='next',f=>f.row.effects=[{}],f=>f.row.hexes=Array(60).fill({}),
    f=>f.get.mockRejectedValueOnce(Error('network')),f=>f.state.simple=false
  ]){
    const f=attackFixture();change(f);await f.refresh(true);
    expect(f.load).toHaveBeenCalledExactlyOnceWith(null,{preserveSelectedTarget:true});
  }
});
it('discards late attack reads after a user, view or encounter change',async()=>{
  for(const change of [f=>f.state.user='other',f=>f.context.presented=false,
      f=>f.state.fight={...f.state.fight},f=>f.context.active=false]){
    const f=attackFixture(),read=f.refresh();change(f);await read;
    expect(f.load).not.toHaveBeenCalled();
  }
});
