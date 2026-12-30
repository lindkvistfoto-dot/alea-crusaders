import {expect,it,vi} from 'vitest';
import {secondCamera} from '../features/map/prometheus/second-camera.js';
import {secondImpact} from '../features/map/prometheus/second-impact.js';
import {duelPose} from '../features/map/prometheus/duel-pose.js';
import {presentationCounts} from '../features/map/prometheus/combat-presentation.js';

function setup(first='astrid',other='guard',failed=true){
  const [a,b]=[first,other].map((model,index)=>({model,id:index?'defender':'attacker',
    x:Math.sqrt(3)*36*index,r:36,y:0,shown:true,angle:0,t:0,kit:'left-dual',
    data:['lyra','fire','evalin'].includes(model)?{clip:model==='lyra'?'idle':0}:undefined}));
  const feed={clientWidth:320,clientHeight:240,append(c){c.parentNode=this;}};
  const label={};
  const section={dataset:{view:'camera',battleId:'fight'},
    querySelector:q=>q==='.combat-camera-feed'?feed:label};
  const canvas={setAttribute(){},remove(){canvas.parentNode=null;}};
  const scene={name:'WebGPU',canvas,limit:2048,canDraw:vi.fn(()=>true),draw:vi.fn(items=>items)};
  const counts=presentationCounts();
  const meter={secondSample:()=>({}),secondFrame(){},stage(){},drawn:counts.draw};
  const camera=secondCamera(async()=>scene,meter);
  const s={actors:[a,b],enabled:true,motion:true,viewer:'u',focus:b.id,cameraVisible:()=>true,visibleFire:()=>true,
    root:{querySelector:()=>section},fight:{id:'fight',round_number:1,active_actor_id:a.id,status:'active'}};
  const row={id:'event-one',combatant_id:a.id,target_combatant_id:b.id,action_type:'attack',
    result:{resolution_id:'resolution-one'}};
  const cue={row,kind:failed?'hit':'parry',beat:1.3,attemptedParry:failed,incoming:first==='guard',
    defense:failed?null:'shield',parryItem:failed?'weapon':undefined};
  function pair(t){
    cue.t=t;
    return [duelPose({...a},cue),duelPose({...b},cue)];
  }
  function draw(now,t){
    const items=pair(t);
    counts.draw('map',cue,items);
    camera.update(s,items,cue,now,false,true);
    return items;
  }
  return {a,b,cue,section,scene,s,feed,camera,pair,draw,counts};
}

it.each([true,false])('keeps the guard and contact through lens pressure without slowing the board (failed %s)',async failed=>{
  const {scene,draw,counts}=setup('guard','astrid',failed);
  draw(0,0);await Promise.resolve();
  draw(40,.4);
  scene.canDraw.mockReturnValue(false);
  draw(470,1.10);draw(596,1.30);draw(720,1.52);
  scene.canDraw.mockReturnValue(true);
  // A background model arriving first cannot discharge either checkpoint.
  scene.draw.mockImplementationOnce(items=>[items[0]]);
  draw(750,1.6);
  expect(counts.snapshot().parries[0].camera.complete).toBe(0);
  const current=draw(790,1.65);
  expect(current.map(p=>p.t)).toEqual([1.65,1.65]);
  const last=()=>scene.draw.mock.lastCall[0].map(p=>p.t);
  expect(last()).toEqual([1.1,1.1]);
  draw(809,1.7);
  expect(last()).toEqual([1.30,1.30]);
  draw(830,1.73);
  expect(last()).toEqual([1.73,1.73]);
  const report=counts.snapshot();
  expect(report.parries).toEqual([{failed,total:1,map:{raised:1,contact:1,complete:1,recovered:0},
    camera:{raised:1,contact:1,complete:1,recovered:1}}]);
  expect(JSON.stringify(report)).not.toContain('event-one');
});

it('can miss only the clash and submit it once when the next lens slot opens',async()=>{
  const {scene,draw,counts}=setup('astrid','guard',false);
  draw(0,0);await Promise.resolve();
  draw(580,1.1);
  scene.canDraw.mockReturnValueOnce(false);
  draw(700,1.30);draw(717,1.33);draw(735,1.35);
  expect(scene.draw.mock.calls.map(([p])=>p[1].t)).toEqual([1.1,1.3,1.35]);
  expect(counts.snapshot().parries[0].camera.recovered).toBe(1);
});

it.each(['viewer','round','turn','resolution','kit','position','timeout','visibility','motion','room','action'])(
  'discards a missed pose on change of %s',reason=>{
    const lens=secondImpact(),{s,pair,cue}=setup();
    const room={};
    const first=pair(1.3);
    expect(lens.frame(s,first,cue,room,12,false)).toBeTruthy();
    const next=pair(2.1);
    if(reason==='viewer')s.viewer='other';
    if(reason==='round')s.fight.round_number++;
    if(reason==='turn')s.fight.active_actor_id='third';
    if(reason==='resolution')cue.row.result.resolution_id='next';
    if(reason==='kit')next[1].kit='right-weapon';
    if(reason==='position')next[0].x+=72;
    if(reason==='visibility')next[0].shown=false;
    const time=reason==='timeout'?1200:200;
    expect(lens.frame(s,next,reason==='action'?null:cue,reason==='room'?{}:room,time,reason==='motion')).toBeUndefined();
    expect(next[1].t).toBe(2.1);
    next[0].shown=true;
    expect(lens.frame(s,next,cue,room,time+20,false)).toBeUndefined();
  });

it('does not present a pending parry after a manual cut or lost discovery',async()=>{
  for(const cut of ['gallery','visibility']){
    const {scene,draw,section,s,counts}=setup();
    draw(0,0);await Promise.resolve();draw(200,.48);
    scene.canDraw.mockReturnValueOnce(false);draw(620,1.30);
    if(cut==='gallery')section.dataset.view='gallery';
    else s.cameraVisible=p=>p.id==='attacker';
    draw(660,1.35);
    section.dataset.view='camera';s.cameraVisible=()=>true;
    draw(780,1.62);
    expect(scene.draw.mock.lastCall[0][1].t).toBe(1.62);
    expect(counts.snapshot().parries[0].camera.contact).toBe(0);
  }
});

it.each(['lyra','fire','evalin'])('prepares %s on lens copies and keeps its contact pose during a late load',async model=>{
  const {a,b,s,cue,scene,camera,counts}=setup('guard',model);
  s.cinema={actor:a.id,target:b.id,phase:'defence'};
  const wait=t=>camera.update(s,[a,b],null,t,false,true);
  wait(0);await Promise.resolve();wait(50);wait(580);
  const [actors,rect]=scene.draw.mock.lastCall;
  expect(actors[1].data.brace).toBeGreaterThan(.8);
  expect(b.data.brace).toBeUndefined();
  expect(rect.shot).toBe('defence');
  const strike=(now,t)=>camera.update(s,[{...a,t,incoming:true},
    {...b,t,target:true,beat:1.3,kind:'hit',attemptedParry:true,data:{...b.data,t}}],cue,now,false,true);
  strike(640,.16);
  expect(scene.draw.mock.lastCall[0][1].data.brace).toBeGreaterThan(0);
  scene.draw.mockReturnValueOnce([]);
  strike(1330,1.30);strike(1400,1.41);
  expect(scene.draw.mock.lastCall[0][1].data.t).toBe(1.30);
  expect(counts.snapshot().parries[0].camera.recovered).toBe(1);
});

it.each(['lyra','evalin','fire'])('tracks the continuous %s clip against a guard across a busy lens',async model=>{
  const {a,b,cue,s,scene,camera,counts}=setup(model,'guard',false);
  const clip={source:a.id,target:b.id,rowId:cue.row.id,resolution:cue.row.result.resolution_id,clip:model==='lyra'?'strike':3};
  function draw(now,t){
    const actors=[{...a,cue:clip,data:{...a.data,t}},{...b,t,target:true,kind:'parry',beat:1.3}];
    camera.update(s,actors,null,now,false,true);
  }
  draw(0,.1);await Promise.resolve();
  draw(500,1.102);
  scene.canDraw.mockReturnValueOnce(false);
  draw(640,1.319);draw(743,1.59);
  const [actors,rect]=scene.draw.mock.lastCall;
  expect(rect.shot).toBe('strike');
  expect(rect.blade).toBeUndefined();
  expect(actors[0].data.t).toBe(1.319);
  expect(actors[1].t).toBe(1.319);
  expect(counts.snapshot().parries[0].camera.complete).toBe(1);
});

it('carries contact across an HTML feed replacement with the same authorised strike',async()=>{
  const {s,camera,feed,scene,draw,section}=setup();
  draw(0,0);await Promise.resolve();draw(80,.2);
  scene.canDraw.mockReturnValueOnce(false);
  draw(700,1.30);
  const next={...feed};
  section.querySelector=q=>q==='.combat-camera-feed'?next:{};
  camera.recheck(s,s.actors);
  draw(780,1.43);
  expect(scene.canvas.parentNode).toBe(next);
  expect(scene.draw.mock.lastCall[0][1].t).toBe(1.30);
  draw(800,1.45);
  expect(scene.draw.mock.lastCall[0][1].t).toBe(1.45);
});

it.each([true,false])('advances the map at every pulse while the lens loses the entire parry window (failed %s)',async failed=>{
  const {draw,scene,counts}=setup('astrid','guard',failed);
  draw(0,0);await Promise.resolve();
  let time=0;
  for(let n=1;n<115;n++){
    const t=n===48?1.30:n*1.65/60;
    const available=t<.57||t>=2.26;
    scene.canDraw.mockReturnValue(available);
    const before=scene.draw.mock.calls.length;
    const items=draw(n*1000/60,t);
    expect(scene.draw.mock.calls.length-before).toBeLessThanOrEqual(available?1:0);
    expect(items[1].t).toBeGreaterThan(time);
    time=items[1].t;
  }
  expect(counts.snapshot().parries[0].camera).toEqual({raised:1,contact:1,complete:1,recovered:1});
  const times=scene.draw.mock.calls.map(([p])=>p[1].t);
  expect(times.filter(t=>t===1.30)).toHaveLength(1);
  expect(times).toEqual([...times].sort((a,b)=>a-b));
});

it('requires a current public summon and current discovery for the last defence after its light is gone',async()=>{
  const {fallenFireVisible}=await import('../features/map/prometheus/encounter-visibility.js');
  const {cameraSubjects}=await import('../features/map/prometheus/second-camera.js');
  const {s,a,b,cue}=setup('guard','fire');
  Object.assign(b,{status:'dead',current_kp:0,source_type:'npc',visible_to_players:true,fallingCompanion:true,
    combat_id:s.fight.id,state:{summoning_action_id:'conjure',summon_template_key:'eldsalamander_frammanad',summon_last_round:1}});
  s.visibleFire=()=>false;
  s.visibleFallenFire=id=>fallenFireVisible(s.fight,s.actors,id);
  const check=()=>cameraSubjects([a,b],s,cue).length;
  expect(check()).toBe(2);
  b.fallingCompanion=false;expect(check()).toBe(1);b.fallingCompanion=true;
  s.cameraVisible=p=>p.id!==b.id;expect(check()).toBe(1);s.cameraVisible=()=>true;
  for(const key of ['in_reserve','summon_expired','summon_dismissed']){
    b.state[key]=true;expect(check()).toBe(1);delete b.state[key];
  }
  b.visible_to_players=false;expect(check()).toBe(1);b.visible_to_players=true;
  b.combat_id='another';expect(check()).toBe(1);b.combat_id=s.fight.id;
  s.fight.round_number++;expect(check()).toBe(1);
});
