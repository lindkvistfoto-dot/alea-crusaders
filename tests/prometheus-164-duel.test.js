import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {afterEach,expect,it,vi} from 'vitest';
import {observer} from '../features/map/prometheus/events.js';
import {duelPose} from '../features/map/prometheus/duel-pose.js';
import {stageFacing} from '../features/map/prometheus/stage-facing.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {presets} from '../features/map/prometheus/quality.js';
import {rig} from '../features/map/prometheus/renderer.js';

afterEach(()=>vi.unstubAllGlobals());

function encounter(incoming,item_kind='weapon',damage=2){
  const base={status:'active',current_kp:9,visible_to_players:true,r:0};
  const a={...base,id:'a',q:0,name_snapshot:'Astrid Eldhjärta',source_type:'character',side:'heroes'};
  const b={...base,id:'b',q:1,name_snapshot:'Skelettvakt',source_type:'monster',side:'enemies'};
  const [actor,target]=incoming?[b,a]:[a,b];
  target.current_kp=Math.max(0,9-damage);
  if(!target.current_kp)target.status='dead';
  const stamp={combat_id:'f',round_number:1,status:'resolved',player_visible:true};
  const parry={success:false,item_kind,item_key:item_kind+':hand'};
  const attack={...stamp,id:'attack',action_type:'attack',combatant_id:actor.id,target_combatant_id:target.id,
    result:{success:true,outcome:'success',resolution_id:'strike',attack_mode:'melee',hit_resolved:true,
      awaiting_parry:false,weapon_name:incoming?'Kortsvärd':'Dödsbringaren',weapon_key:'w',
      parry,parry_decision:'failed',parry_action_id:'p',hit_location:{key:'right_arm'},
      damage:{net_damage:damage,kp_before:9,kp_after:target.current_kp,defeated:!target.current_kp}}};
  const reaction={...stamp,id:'p',action_type:'parry',combatant_id:target.id,target_combatant_id:actor.id,
    result:{...parry,reaction_to_action_id:'attack'}};
  const s={actors:[a,b],actions:[attack,reaction],viewer:'player',
    fight:{id:'f',campaign_id:'game',round_number:1,active_actor_id:actor.id}};
  const read=observer();
  read({...s,actions:[]});
  return {s,attack,reaction,read:()=>read(s)};
}

it.each([true,false])('flags only the defender on confirmed hits, armour and falls (incoming=%s)',incoming=>{
  for(const item of ['weapon','shield'])for(const damage of [0,2,12]){
    const {read,s}=encounter(incoming,item,damage);
    const copy=structuredClone(s);
    const cue=read();
    expect(cue).toMatchObject({attemptedParry:true,parryItem:item,kind:damage===12?'down':'hit',
      defense:damage===0?'armor':null});
    const pose=model=>duelPose({model,angle:0,r:1},cue);
    expect(pose(incoming?'astrid':'guard')).toMatchObject({
      target:true,attemptedParry:true,parryItem:item,hitZone:'right_arm'
    });
    expect(pose(incoming?'guard':'astrid').attemptedParry).toBeUndefined();
    expect(read()).toBeNull();
    expect(s).toEqual(copy);
  }
});

it('waits for a matching public failed defence and never invents one for a declined or unavailable option',()=>{
  const {s,read,reaction}=encounter(true);
  s.actions.pop();
  expect(read()).toBeNull();
  s.actions.push(reaction);
  expect(read()?.attemptedParry).toBe(true);
  for(const change of [{player_visible:false},{target_combatant_id:'someone'},{round_number:2},
    {result:{...reaction.result,item_key:'weapon:other'}},{result:{...reaction.result,success:true}}]){
    const caseData=encounter(true);
    Object.assign(caseData.reaction,change);
    expect(caseData.read()).toBeNull();
  }
  for(const decision of ['declined','unavailable']){
    const {read,s,attack}=encounter(false);
    s.actions.pop();
    Object.assign(attack.result,{parry_decision:decision,parry:undefined,parry_action_id:undefined});
    const cue=read();
    expect(cue.kind).toBe('hit');
    expect(cue.attemptedParry).toBeUndefined();
  }
});

it('a claw strike can beat Astrid’s shield without arming the Gravgast',()=>{
  vi.stubGlobal('combatFootprintCells',p=>p.id==='b'?[p,{q:2,r:0},{q:1,r:1}]:[p]);
  for(const incoming of [true,false]){
    const {s,attack,read}=encounter(incoming,'shield');
    s.actors[1].name_snapshot='Gravgast';
    if(incoming)attack.result.weapon_name='Klo';
    const cue=read();
    expect(cue.kind).toBe('hit');
    expect(!!cue.attemptedParry).toBe(incoming);
  }
});

it.each([['lyra','strike'],['fire',3],['evalin',1]])(
  'shows a failed defence against %s without superseding the guard’s fall clock',(model,clip)=>{
    for(const fatal of [false,true]){
      const {s,reaction}=encounter(false,'shield',fatal?12:2);
      const orient=stageFacing();
      const attacker={model,id:'a',x:0,y:0,r:1,angle:0,cue:{
        rowId:'attack',source:'a',target:'b',resolution:'strike',clip,start:0,end:1600
      }};
      const solo=fatal?{solo:true,victim:'b',source:'a',bearing:0}:null;
      function frame(kit='left-dual'){
        const guard={model:'guard',id:'b',x:2,y:0,r:1,kit,angle:0,
          ...(fatal?{kind:'down',target:true,t:1.10,beat:1.30}:{})};
        orient([attacker,guard],s,solo,570);
        return guard;
      }
      expect(frame()).toMatchObject({target:true,kind:fatal?'down':'hit',attemptedParry:true,parryItem:'shield'});
      if(fatal)expect(frame().t).toBe(1.10);
      expect(frame('right-weapon').attemptedParry).toBeUndefined();
      reaction.player_visible=false;
      expect(frame().attemptedParry).toBeUndefined();
      reaction.player_visible=true;
      reaction.result.item_key='shield:wrong';
      expect(frame().attemptedParry).toBeUndefined();
    }
  });

function unpack(name){
  const data=gunzipSync(readFileSync('features/map/prometheus/'+name+'.bin'));
  return data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
}
function point(m,[bone,x,y,z]){
  const i=bone*16;
  return [0,1,2].map(k=>m[i+k]*x+m[i+k+4]*y+m[i+k+8]*z+m[i+k+12]);
}
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));

it.each([true,false])('raises each rig’s equipped hand and returns to the exact hit track in camera2=%s',async camera2=>{
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  const profile={...presets.max3d.pixi,camera2};
  const factory=await guardFactory(undefined,profile),guard=factory.create();
  const hero=createAstrid86(unpack('astrid-86'),profile);
  try{
    for(const incoming of [true,false])for(const kind of ['hit','down'])for(const item of ['shield','weapon']){
      const beat=incoming||kind==='down'?1.30:1.343;
      const pose=(t,attemptedParry)=>{
        const p={t,kind,beat,incoming,kit:'left-dual',parryItem:item,attemptedParry};
        if(incoming){hero.react(p);return hero.palette.slice();}
        guard.pose(p);return guard.skeleton.inverseBindMatrices.slice();
      };
      const tip=incoming?[70,-.422,2.348,.259]:[25,-.213,.777,.687];
      const grip=incoming?[70,-.38076,1.45005,.43003]:[25,-.213,.777,0];
      const disk=incoming?[72,.437,.98,.109]:[14,.32,.951,.03];
      const tool=item==='shield'?disk:tip;
      const plain=pose(beat-.2,false),raised=pose(beat-.2,true);
      expect(distance(point(raised,tool),point(plain,tool))).toBeGreaterThan(.17);
      expect(distance(point(raised,tool),point(pose(beat,true),tool))).toBeGreaterThan(.06);
      const length=distance(point(plain,tip),point(plain,grip));
      for(const dt of [-.4,-.2,0,.1,.2]){
        const m=pose(beat+dt,true);
        expect(distance(point(m,tip),point(m,grip))).toBeCloseTo(length,5);
      }
      for(const t of [0,beat+.23,2.57,3.14])expect(pose(t,true)).toEqual(pose(t,false));
      expect(pose(beat-.2,true)).toEqual(raised);
    }
  }finally{factory.destroy();hero.destroy();}
});

it.each([true,false])('lowers the guard sword to Evalin without stretching it in camera2=%s',async camera2=>{
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  const factory=await guardFactory(undefined,{...presets.max3d.pixi,camera2});
  const guard=factory.create(),tip=[25,-.213,.777,.687],grip=[25,-.213,.777,0];
  const pose=(t,lowCut)=>{
    guard.pose({t,incoming:true,kind:'parry',kit:'left-dual',lowCut});
    return guard.skeleton.inverseBindMatrices.slice();
  };
  try{
    const high=pose(1.30),block=pose(1.30,.26),hit=pose(1.30,.36);
    expect(point(block,grip)[1]).toBeGreaterThan(1.0);
    expect(point(block,tip)[1]).toBeLessThan(.93);
    expect(point(hit,tip)[1]).toBeLessThan(point(block,tip)[1]-.1);
    for(const m of [high,block,hit])expect(distance(point(m,tip),point(m,grip))).toBeCloseTo(.687,5);
    for(const t of [.6,2.2])expect(pose(t,.36)).toEqual(pose(t));
  }finally{factory.destroy();}
});

it('the fallback renderer uses the same transient failed guard in both directions',()=>{
  const draw=rig(unpack('astrid-05'),256);
  for(const incoming of [true,false]){
    const sample=(t,item)=>draw('hit',t,0,'right-dual',256,(_,m)=>m.slice(),true,null,incoming,null,null,item);
    const before=sample(1.10);
    for(const item of ['shield','weapon']){
      expect(sample(1.10,item)).not.toEqual(before);
      expect(sample(1.6,item)).toEqual(sample(1.6));
    }
  }
});
