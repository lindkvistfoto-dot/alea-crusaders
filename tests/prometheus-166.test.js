import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {hitContact,skinned} from '../features/map/prometheus/hit-zones.js';
import {aim,impactOf,react} from '../features/map/prometheus/strike-reaction.js';
import {burst} from '../features/map/prometheus/fire-impact.js';
import {sequence164,trials} from '../dev-tests/prometheus-164/sequence.js';
import {idle} from '../dev-tests/bystrid-rotation/solo.js';

const row={action_type:'attack',player_visible:true,combatant_id:'guard',status:'resolved',
  result:{attack_mode:'melee',success:true,awaiting_parry:false,hit_resolved:true,damage:{net_damage:6}}};
const impact=impactOf(row);
const zones=['head','chest','abdomen','left_arm','right_arm','left_leg','right_leg'];
const signal=new AbortController().signal;
const local=()=>vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
afterEach(()=>vi.unstubAllGlobals());

it('damps absorbed blows and ignores hidden, pending, missed, parried and non-melee actions',()=>{
  const read=ext=>impactOf({...row,result:{...row.result,...ext}});
  expect(read({damage:{net_damage:0}}).power).toBeLessThan(read({damage:{net_damage:1}}).power);
  expect(impact.power).toBeGreaterThan(read({damage:{net_damage:1}}).power);
  expect(impactOf({...row,player_visible:false})).toBeUndefined();
  for(const ext of [{success:false},{parry_decision:'parried'},{parry:{success:true}},{awaiting_parry:true},
    {hit_resolved:false},{attack_mode:'ranged'},{damage:{net_damage:3,spell_damage:true}},{damage:{net_damage:-1}}]){
    expect(read(ext)).toBeUndefined();
  }
});

it('carries the same public outcome in both MAX cameras at 60 steps per second',()=>{
  const sequence=sequence164({scene:'max',prep:'warm'});
  for(const [i,trial] of trials.entries()){
    for(let n=90;n<=121;n++){
      const [map,lens]=sequence.pose(i*3000+n*1000/60);
      const b=map.items.find(p=>p.id===trial.target);
      expect(!!b.impact).toBe(trial.failed);
      expect(lens.items[1].impact).toEqual(b.impact);
      expect(lens.items[1].t).toBe(b.t);
      expect(lens.items[0].impact).toBeUndefined();
    }
  }
});

it.each(['astrid','guard','lyra','evalin'])('responds at all seven %s anchors without accumulating across frames',async model=>{
  local();
  let factory,actor;
  if(model==='astrid'){
    const raw=gunzipSync(readFileSync('features/map/prometheus/astrid-86-film.bin'));
    actor=createAstrid86(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),{});
  }else if(model==='guard'){
    factory=await guardFactory(signal,{});
    actor=factory.create();
  }else actor=await createAlly(model,signal);
  try{
    const p={...idle(model,800),target:true,kind:'hit',impact,shown:true,beat:1.3,t:1.45};
    const draw=()=>model==='astrid'?actor.react(p):actor.pose(p.data||p,{});
    const m=actor.palette??actor.skeleton.inverseBindMatrices;
    draw();
    const base=m.slice(),seen=new Set();
    for(const hitZone of zones){
      draw();p.hitZone=hitZone;
      react(p,actor);
      expect(m.every(Number.isFinite)).toBe(true);
      expect(hitContact(p,actor).zone).toBe(hitZone);
      expect(m.some((x,i)=>x!==base[i])).toBe(true);
      seen.add(m.join());
    }
    expect(seen.size).toBe(7);
    draw();react({...p,t:p.beat},actor);
    expect(m).toEqual(base);
  }finally{actor.destroy();factory?.destroy();}
});

it('aims the guard sword lower at the base than at the crown and restores the original arc',async()=>{
  local();
  const factory=await guardFactory(signal,{}),source=factory.create(),target=await createAlly('fire',signal);
  try{
    const a={...idle('guard',900),incoming:true,t:1.3,kind:'hit'};
    const b={...idle('fire',900),kind:'hit',shown:true,impact,target:true,t:1.3,beat:1.3};
    target.node.position.z=1.6;
    target.pose(b.data,{});
    const tip=()=>skinned(source.skeleton.inverseBindMatrices,[25,-.21,.78,.62]).y;
    const strike=zone=>{
      source.pose(a);
      aim(a,{...b,hitZone:zone},source,target);
      return tip();
    };
    expect(strike('head')).toBeGreaterThan(strike('left_leg'));
    b.t+=.5;
    source.pose(a);const reset=tip();
    expect(strike('head')).toBe(reset);
  }finally{source.destroy();factory.destroy();target.destroy();}
});

it('splits the real fire volume, reforms and collapses only for terminal hits',async()=>{
  local();
  const actor=await createAlly('fire',signal);
  try{
    const draw=(t,lethal=false)=>{
      actor.pose({clip:5,t:.78,breach:{...impact,t,zone:'left_arm',lethal}},{});
      return actor.node.children[0].material.data.split166;
    };
    const m=actor.skeleton.inverseBindMatrices;
    expect(draw(-.03)).toBe(0);
    const base=m.slice();
    expect(draw(.095)).toBeGreaterThan(.6);
    expect(draw(.51)).toBe(0);
    expect(m).toEqual(base);
    draw(.14,true);
    expect(Math.hypot(...m.slice(0,3))).toBeLessThan(.002);
    draw(.51);
    expect(m).toEqual(base);
  }finally{actor.destroy();}
});

it('renders deterministic flash, directional embers and terminal burst within the token handoff',()=>{
  function sample(t,lethal=false){
    const hits=[];
    burst({impact:{...impact,lethal},angle:0,t:t*1.65,beat:0,contact:{x:0,y:1,z:0}},
      (x,y,z)=>[x,z],100,{put:(...args)=>hits.push(args)});
    return hits;
  }
  expect(sample(-.01)).toHaveLength(0);
  expect(sample(0)[1][5]).toBe(1);
  expect(sample(.12)).toEqual(sample(.12));
  expect(sample(.12).slice(2).every(p=>p[1]<0)).toBe(true);
  expect(sample(.15,true).length).toBeGreaterThan(sample(.15).length);
  expect(sample(.29,true)).toHaveLength(0);
  expect(sample(.53)).toHaveLength(0);
});
