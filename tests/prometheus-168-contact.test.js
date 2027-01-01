import {expect,it,vi} from 'vitest';
import {presentationCounts} from '../features/map/prometheus/combat-presentation.js';
import {duelPose,duelTime} from '../features/map/prometheus/duel-pose.js';
import {evalinFrame} from '../features/map/prometheus/evalin-events.js';
import {guardTakes} from '../features/map/prometheus/guard-take.js';
import {flameFrame,mageFrame} from '../features/map/prometheus/magic-events.js';
import {cameraSubjects} from '../features/map/prometheus/second-camera.js';
import {companionImpact,secondImpact} from '../features/map/prometheus/second-impact.js';
import {guardContact,stageFacing} from '../features/map/prometheus/stage-facing.js';

function encounter(model='evalin',outcome='hit',clip=1){
  const failed=outcome!=='parry',down=outcome==='down';
  const row={id:'strike',action_type:'attack',player_visible:true,status:'resolved',
    combatant_id:'a',target_combatant_id:'b',combat_id:'fight',round_number:1,
    result:{resolution_id:'roll',attack_mode:'melee',hit_resolved:true,awaiting_parry:false,
      success:true,parry_decision:failed?'failed':'parried',parry:{item_kind:'shield',success:!failed},
      damage:failed?{net_damage:3,kp_before:down?3:6,kp_after:down?0:3,defeated:down}:undefined}};
  const actor={q:0,r:0,visible_to_players:true,status:'active',current_kp:3};
  const s={enabled:true,motion:true,viewer:'u',cameraVisible:()=>true,actions:[row],
    fight:{id:'fight',round_number:1,active_actor_id:'a'},
    actors:[{...actor,id:'a',side:'heroes'},{...actor,id:'b',q:1,side:'enemies',
      status:down?'dead':'active',current_kp:down?0:3}]};
  const cue=Object.freeze({source:'a',target:'b',clip,rowId:'strike',resolution:'roll',angle:0,
    start:0,end:model==='evalin'?1560:model==='lyra'?2350:1480});
  const fall=down?{solo:true,victim:'b',source:'a',kind:'down',bearing:0}:null;
  const beat=guardContact({model,cue});
  const orient=stageFacing();
  function frame(offset){
    const now=beat+offset;
    const data=model==='evalin'?evalinFrame(now,0,cue,{armed:true,mirror:false}):
      model==='lyra'?mageFrame(now,0,null,cue):flameFrame(now,0,cue);
    const a={id:'a',model,x:0,y:0,r:1,shown:true,data,cue};
    const b={id:'b',model:'guard',x:1,y:0,r:1,shown:true,kit:'right-dual',kind:'miss'};
    if(down)Object.assign(b,{kind:'down',target:true,t:1.30+offset*.00165,beat:1.30});
    return orient([a,b],s,fall,now);
  }
  return {s,frame,fall,beat};
}

it.each([
  ['evalin','hit',1,'u',0],['evalin','down',9,'u',0],['evalin','parry',5,'u',0],
  ['fire','parry',3,'t',1.36],['lyra','hit','strike','t',1.18]
])('submits the real %s %s contact on both views after a gap', (model,kind,clip,key,value)=>{
  const {s,frame,fall,beat}=encounter(model,kind,clip);
  const board=companionImpact(),lens=secondImpact(),meter=presentationCounts();
  const raised=frame(-85);
  const submit=(items,now)=>{
    const point=board.frame(s,items,fall,'room',now);
    board.painted(point,items);
    meter.draw('map',fall,items);
    return cameraSubjects(items,s,fall);
  };
  const pair=submit(raised,beat-85);
  lens.frame(s,pair,fall,'room',beat-85).sent=true;
  meter.draw('camera',fall,pair);
  const late=frame(125),raw=late[0].data;
  expect(late[1].t-late[1].beat).toBeGreaterThan(.10);
  const contact=submit(late,beat+125);
  expect(raw[key]).toBeGreaterThan(value);
  expect(contact[0].data).toEqual({...raw,[key]:value});
  expect(contact[1].t).toBe(contact[1].beat);
  // The lens misses the board's contact submission, then catches up once.
  expect(lens.frame(s,contact,fall,'room',beat+125)).toBeTruthy();
  const next=frame(202),retry=submit(next,beat+202);
  const point=lens.frame(s,retry,fall,'room',beat+202);
  expect(next[1].t-next[1].beat).toBeGreaterThan(.10);
  expect(retry[0].data[key]).toBe(value);
  expect(retry[1].t).toBe(retry[1].beat);
  point.sent=true;
  meter.draw('camera',fall,retry,null,true);
  expect(lens.frame(s,frame(230),fall,'room',beat+230)).toBeUndefined();
  const complete={raised:1,contact:1,complete:1};
  expect(meter.snapshot().parries).toMatchObject([{failed:kind!=='parry',total:1,
    map:complete,camera:{...complete,recovered:1}}]);
});

it('retries an unsubmitted board sample and lets an independent lens cross without editing the board',()=>{
  const {s,frame,beat}=encounter();
  const board=companionImpact(),lens=secondImpact();
  board.frame(s,frame(-90),null,1,beat-90);
  lens.frame(s,frame(-90),null,1,beat-90).sent=true;
  const raw=frame(110),pair=raw.slice();
  const sent=lens.frame(s,pair,null,1,beat+110);
  expect(pair[0].data.u).toBe(0);
  expect(raw[0].data.u).toBeGreaterThan(0);
  expect(raw[1].t).toBeGreaterThan(pair[1].t);
  sent.sent=true;
  const blocked=board.frame(s,raw,null,1,beat+110);
  board.painted(blocked,[raw[0],{...raw[1],shown:false}]);
  const retry=frame(180),accepted=board.frame(s,retry,null,1,beat+180);
  expect(retry[0].data.u).toBe(0);
  board.painted(accepted,retry);
  const live=retry.slice();
  expect(lens.frame(s,live,null,1,beat+180)).toBeUndefined();
  expect(live[0].data.u).toBeGreaterThan(0);
  expect(live[1].t).toBeGreaterThan(live[1].beat);
  expect(retry[0].data.u).toBe(0);
  expect(board.frame(s,frame(220),null,1,beat+220)).toBeUndefined();
  expect(lens.frame(s,frame(220),null,1,beat+220)).toBeUndefined();
});

it.each(['hidden','revoked','turn','room','viewer','reset','moving','equipment','timeout','cold'])(
  'does not recreate a %s interception',reason=>{
    const {s,frame,beat}=encounter(),board=companionImpact();
    if(reason!=='cold')board.frame(s,frame(-90),null,1,beat-90);
    if(reason==='hidden')s.cameraVisible=p=>p.id!=='b';
    if(reason==='revoked')s.actions[0].player_visible=false;
    if(reason==='turn')s.fight.active_actor_id='b';
    if(reason==='viewer')s.viewer='other';
    if(reason==='reset')board.reset();
    const items=frame(135);
    if(reason==='moving')items[0].moving=true;
    if(reason==='equipment')items[0].data.mirror=true;
    const now=beat+(reason==='timeout'?780:135);
    expect(board.frame(s,items,null,reason==='room'?2:1,now)).toBeUndefined();
    expect(items[0].data.u).toBeGreaterThan(0);
  });

it.each(['parry','hit','down'])('pins both Astrid duel rigs on a late %s only until accepted',kind=>{
  for(const incoming of [false,true]){
    const cue={kind,incoming,beat:1.30,attemptedParry:kind!=='parry',row:{result:{}}};
    cue.t=duelTime(cue,1.96,true);
    for(const model of ['guard','astrid']){
      const pose=duelPose({model,angle:0,r:1},cue);
      expect(pose.t).toBe(pose.beat);
    }
    expect(duelTime(cue,2.1,false)).toBe(2.1);
    expect(duelTime(cue,2.9,true)).toBe(2.9);
    expect(duelTime({...cue,kind:'hit',attemptedParry:false},1.96,true)).toBe(1.96);
  }
});

it('holds the incoming guard strike across a partial draw and releases FX exactly once',()=>{
  const {s}=encounter(),row=s.actions[0];
  row.result.weapon_name='Kortsvärd';
  Object.assign(s.actors[0],{source_type:'monster',side:'enemies',name_snapshot:'Skelettvakt'});
  Object.assign(s.actors[1],{source_type:'character',side:'heroes',name_snapshot:'Evalin Hugger'});
  const clock={begin:vi.fn(()=>({})),contact:vi.fn()},guards=guardTakes(clock);
  guards.observe({...s,actions:[]});
  guards.observe(s);
  const items=s.actors.map(({id,q,r},i)=>({id,x:q,y:r,column:q,row:r,r:1,shown:true,
    model:i?'evalin':'guard',data:i?{clip:0}:undefined}));
  for(let n=0;n<16;n++)guards.frame(s,items,n*70,false);
  const first=guards.frame(s,items,1300,false);
  expect(first.t).toBe(first.beat);
  guards.painted(first,[items[0]],s);
  expect(clock.contact).not.toHaveBeenCalled();
  const retry=guards.frame(s,items,1650,false);
  expect(items[1].data.u).toBe(.36);
  guards.painted(retry,items,s);
  guards.painted(retry,items,s);
  expect(clock.begin).toHaveBeenCalledOnce();
  expect(clock.contact).toHaveBeenCalledOnce();
});
