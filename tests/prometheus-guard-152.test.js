import {afterEach,expect,it,vi} from 'vitest';
import {guardTakes} from '../features/map/prometheus/guard-take.js';
import {magicStage} from '../features/map/prometheus/magic-stage.js';
import {impactClock} from '../features/map/prometheus/impact-clock.js';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

function setup(model='evalin',outcome='hit'){
  vi.useFakeTimers();
  vi.stubGlobal('CSS',{escape:s=>s});
  vi.stubGlobal('document',{hidden:false,addEventListener:vi.fn()});
  const actor={id:'g',side:'enemies',source_type:'monster',name_snapshot:'Skelettvakt 3',
    visible_to_players:true,status:'active',current_kp:6,q:1,r:0};
  const victim={id:'v',side:'heroes',status:'active',q:0,r:0,current_kp:6,visible_to_players:true,
    source_type:model==='fire'?'npc':'character',name_snapshot:model==='evalin'?'Evalin Hugger':'Lyra Gråväv',
    state:model==='fire'?{summon_template_key:'eldsalamander_frammanad',effect_grade:1}:{}};
  const nodes={};
  for(const a of [actor,victim]){
    const visual={isConnected:true,dataset:{x:50*a.q,y:0,size:36},querySelector:()=>({querySelector:()=>true})};
    nodes[a.id]={isConnected:true,querySelector:()=>visual};
  }
  const map={querySelector:q=>nodes[q.match(/data-token-id="(.*?)"/)?.[1]]};
  const s={actors:[actor,victim],actions:[],viewer:'p',enabled:true,motion:true,
    fight:{id:'f',round_number:1,active_actor_id:'g',campaign_id:'game'},
    cameraVisible:()=>true,visibleFire:()=>true,root:{querySelector:()=>map},
    evalinKit:()=>({key:'spear',armed:true,mirror:true})};
  const result={attack_mode:'melee',weapon_name:'Kortsvärd',resolution_id:'strike',
    hit_resolved:true,awaiting_parry:false,success:outcome!=='miss',
    outcome:outcome==='miss'?'fail':'success'};
  if(outcome==='parry')Object.assign(result,{parry_decision:'parried',parry:{success:true}});
  if(outcome==='hit')result.damage={kp_before:8,kp_after:6,net_damage:2,defeated:false};
  const row={id:'a',round_number:1,action_type:'attack',status:'resolved',combatant_id:'g',
    target_combatant_id:'v',player_visible:true,result,combat_id:'f'};
  const clock=impactClock(()=>s),guard=guardTakes(clock),fx=vi.fn();
  const stage=magicStage({view:()=>s,clock,mode:'max3d'});
  const now=performance.now();
  stage.sync(true);guard.observe(s);
  stage.share(stage.idleActors(s,now)[0].owner,true);
  const handles=()=>stage.handles(actor,victim,'Kortsvärd','melee',true);
  function resolve(){
    s.actions=[row];guard.observe(s);stage.sync(true);
  }
  function frame(dt,change,lensOnly=false){
    const a={id:'g',model:'guard',column:1,row:0,r:36,x:50,y:0,shown:true};
    const b={...stage.idleActors(s,now+dt)[0],column:0,row:0,r:36,x:0,y:0,shown:true};
    change?.(a,b);
    const take=guard.frame(s,[a,b],now+dt,false,lensOnly);
    return {take,a,b};
  }
  return {s,clock,stage,guard,actor,victim,fx,row,result,handles,resolve,frame};
}

it.each([
  ['evalin','hit','hit',.36],['evalin','parry','block',.36],
  ['fire','hit',5,.78],['fire','parry',4,.90],['lyra','hit','idle',null]
])('starts the swing while %s reacts to a %s, with one submitted contact',(model,outcome,clip,phase)=>{
  const {s,clock,stage,guard,actor,victim,fx,row,result,handles,resolve,frame}=setup(model,outcome);
  expect(handles()).toBe(true);
  expect(clock.reserve(s,actor,victim,row,handles())).toBe(true);
  resolve();
  expect(clock.impact(row,result,fx)).toBe(true);
  expect(frame(0).a.incoming).toBe(true);
  for(let t=50;t<800;t+=50){
    const {take,a,b}=frame(t);
    expect(a.t).toBeGreaterThan(0);
    expect(a.t).toBeLessThan(1.30);
    guard.painted(take,[a,b]);
  }
  const {a,b,take}=frame(800);
  expect(a.t).toBe(1.30);
  expect(b.t).toBe(a.t);
  expect(b.data.clip).toBe(clip);
  if(phase)expect(model==='evalin'?b.data.u:b.data.t).toBeCloseTo(phase);
  if(model==='evalin')expect(b.data).toMatchObject({armed:true,mirror:true});
  guard.painted(take,[a]);
  expect(fx).not.toHaveBeenCalled();
  guard.painted(take,[a,b]);guard.painted(take,[a,b]);
  expect(fx).toHaveBeenCalledOnce();
  for(let t=850;t<2100;t+=50)frame(t);
  resolve();
  expect(frame(2100).take).toBeUndefined();
  stage.stop();
});

it('waits for the final decision and never steals a move or another reaction',()=>{
  const {resolve,result,frame,stage}=setup();
  result.awaiting_parry=true;result.hit_resolved=false;
  resolve();
  expect(frame(0).take).toBeUndefined();
  result.awaiting_parry=false;result.hit_resolved=true;
  resolve();
  expect(frame(10,(_,b)=>{b.moving=true;}).take).toBeUndefined();
  expect(frame(20,(_,b)=>{b.cue={...b.cue,resolution:'other'};}).take).toBeUndefined();
  expect(frame(30).take.kind).toBe('hit');
  stage.stop();
});

it.each(['confirmed','hidden','wrong actor','late'])('checks the referenced parry, including a split read (%s)',reason=>{
  const {s,resolve,frame,result,stage}=setup('evalin','parry');
  result.parry_action_id='shield';
  resolve();
  const first=frame(0);
  expect(first.take).toBeUndefined();
  expect(first.b.data.clip).toBe(0);
  s.actions.push({id:'shield',combat_id:'f',round_number:1,combatant_id:reason==='wrong actor'?'x':'v',
    target_combatant_id:'g',action_type:'parry',player_visible:reason!=='hidden',status:'resolved',
    result:{success:true,reaction_to_action_id:'a'}});
  expect(!!frame(reason==='late'?4100:100).take).toBe(reason==='confirmed');
  stage.stop();
});

it('keeps a miss visible without inventing a hit and cancels on discovery loss',()=>{
  const {s,resolve,frame,handles,stage}=setup('fire','miss');
  s.cameraVisible=p=>p.id!=='g';
  expect(handles()).toBe(false);
  s.cameraVisible=()=>true;
  resolve();
  expect(frame(0).take.kind).toBe('miss');
  expect(frame(50).b.data.clip).toBe(0);
  s.visibleFire=()=>false;
  expect(frame(100).take).toBeUndefined();
  s.visibleFire=()=>true;resolve();
  expect(frame(150).take).toBeUndefined();
  stage.stop();
});

it('waits for the matching KP before starting, then stops if the target leaves the active roster',()=>{
  const {resolve,frame,victim,stage}=setup();
  victim.current_kp=8;
  resolve();
  expect(frame(0).take).toBeUndefined();
  victim.current_kp=6;
  expect(frame(3800).take.kind).toBe('hit');
  expect(frame(4100).take.t).toBeGreaterThan(0);
  victim.state.in_reserve=true;
  expect(frame(4150).take).toBeUndefined();
  stage.stop();
});

it.each(['hidden','turn','viewer','weapon','target'])('drops a revoked %s without replay',changed=>{
  const {s,resolve,frame,row,stage}=setup();
  resolve();
  expect(frame(0).take).toBeTruthy();
  if(changed==='hidden')row.player_visible=false;
  if(changed==='turn')s.fight.active_actor_id='v';
  if(changed==='viewer')s.viewer='next';
  if(changed==='weapon')row.result.weapon_name='Långbåge';
  if(changed==='target')row.target_combatant_id='another';
  expect(frame(50).take).toBeUndefined();
  stage.stop();
});

it('holds a lens-only strike just before contact and waits for both submitted poses',()=>{
  const {s,clock,stage,guard,actor,victim,fx,row,result,handles,resolve,frame}=setup();
  clock.reserve(s,actor,victim,row,handles());
  resolve();clock.impact(row,result,fx);
  frame(0);
  for(let t=50;t<=950;t+=50)expect(frame(t,null,true).a.t).toBeLessThan(1.3);
  const first=frame(1000);
  expect(first.a.t).toBe(1.3);
  guard.painted(first.take,[first.a]);
  expect(fx).not.toHaveBeenCalled();
  const next=frame(1050);
  expect(next.a.t).toBe(1.3);
  guard.painted(next.take,[next.a,next.b]);
  expect(fx).toHaveBeenCalledOnce();
  expect(frame(1100).a.t).toBeGreaterThan(1.3);
  stage.stop();
});

it('leaves a strike already assigned to the fallback animation alone',()=>{
  const {s,clock,actor,victim,row,stage,resolve,frame}=setup();
  clock.reserve(s,actor,victim,row,false);
  resolve();
  expect(frame(0).take).toBeUndefined();
  stage.stop();
});

it.each(['fail','fumble'])('keeps a confirmed %s while discarding leftover wound data from the pose',outcome=>{
  const {result,resolve,frame,stage}=setup('evalin','miss');
  Object.assign(result,{outcome,hit_location:{key:'abdomen'},
    damage:{kp_before:8,kp_after:4,net_damage:4,defeated:false}});
  resolve();
  const {take,b}=frame(0);
  expect(take.kind).toBe('miss');
  expect(b.hitZone).toBeUndefined();
  expect(take.row.result.damage).toBeUndefined();
  expect(take.contact.delta).toBeUndefined();
  expect(result.damage.net_damage).toBe(4);
  stage.stop();
});
