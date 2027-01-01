import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {expect,it} from 'vitest';
import {evalinModel} from '../features/map/prometheus/evalin-42.js';
import {groundPose} from '../features/map/prometheus/gaia-footing.js';
import {walkingClock,planWalk,advanceWalk} from '../features/map/prometheus/combat-pace.js';
import {combatRoute,routePose} from '../features/map/prometheus/combat-route.js';

const bytes=gunzipSync(readFileSync('features/map/prometheus/evalin-42.bin'));
const rig=evalinModel(Uint8Array.from(bytes).buffer);
const bones=Object.fromEntries(rig.info.bones.map((b,i)=>[b.name,{...b,at:i*12}]));
const ground=groundPose(()=>0,{model:'evalin',x:0,y:0},1);
const base={evalin134:true,evalin136:true,ground};
const stride=Math.sqrt(3)/5;
const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
function point(m,{at,origin},[x,y,z]=origin){
  return [at,at+4,at+8].map(i=>m[i]*x+m[i+1]*y+m[i+2]*z+m[i+3]);
}

it.each([false,true])('carries the spear in the hand through both 60 Hz transitions, mirror=%s',mirror=>{
  const palm=bones.w1.origin.map((v,i)=>v+[-.003,.009,-.039][i]);
  // Measure the actual matrices for the sockets and spear tip, in metres
  // relative to the token. No GPU or wall-clock assertion is involved.
  for(const armed of [true,false]){
    let last,gripError=0,handDelta=0,tipDelta=0;
    for(let i=0;i<=120;i++){
      const t=i/60,d=Math.min(t,2-t);
      const gait={phase:1.55*t,stride,weight:ease(d/.18),carry:ease(d/.38)};
      const m=rig.sample(0,t,{...base,gait,armed,mirror});
      const left=point(m,bones.w0),right=point(m,bones.w1,palm);
      const tip=point(m,bones.finery,[-.201,.084,1.272]);
      if(armed)gripError=Math.max(gripError,distance(right,point(m,bones.finery,[-.201,.084,.284])));
      if(last){
        handDelta=Math.max(handDelta,distance(left,last.left),distance(right,last.right));
        if(armed)tipDelta=Math.max(tipDelta,distance(tip,last.tip));
      }
      last={left,right,tip};
    }
    expect(gripError).toBeLessThan(1e-6);
    expect(handDelta).toBeLessThan(armed ? .025 : .035);
    if(armed)expect(tipDelta).toBeLessThan(.075);
  }
});

function route(count){
  const walk=walkingClock('evalin'),clock={walk,elapsed:0};
  const actor={model:'evalin',r:1};
  function plan(n){
    const cells=Array.from({length:n+1},(_,i)=>[i,0]);
    const times=cells.map(([i])=>i*walk.step);
    planWalk({clock,cells,times});
    actor.travel=combatRoute(0,cells.map(([i])=>[i*Math.sqrt(3),0]),times.at(-1),times,false,clock);
  }
  plan(count);
  return {walk,plan,read(dt){
    advanceWalk(clock,dt);
    return routePose(actor,walk.time)?.gait;
  }};
}

it.each([1,2])('keeps a foot planted from guard through the last step of %i hexes',n=>{
  for(const mirror of [false,true]){
    const path=route(n);
    let last,slip=0,air=0,supports=0;
    for(let i=0;i<250;i++){
      const gait=path.read(i?1000/60:0);
      const m=rig.sample(0,path.walk.time/1000,{...base,gait,mirror});
      const feet=[bones.b0,bones.b1].map(bone=>{
        const ankle=point(m,bone);
        // Undo the palette's reflection before adding token travel.
        ankle[1]=(gait?.approach??n*Math.sqrt(3))-ankle[1];
        return ankle;
      });
      air=Math.max(air,Math.min(feet[0][2],feet[1][2])-.063);
      if(last)for(const j of [0,1]){
        if(Math.max(feet[j][2],last[j][2])>.063001)continue;
        supports++;
        slip=Math.max(slip,distance(last[j],feet[j]));
      }
      if(!gait)break;
      last=feet;
    }
    expect(supports).toBeGreaterThan(80*n);
    expect(air).toBeLessThan(1e-6);
    expect(slip).toBeLessThan(.0001);
  }
});

it('preserves both feet and the spear on a late extension during the closing step',()=>{
  const path=route(1);
  const gait=path.read(path.walk.until-100);
  expect(gait.finish).toBeGreaterThan(.8);
  const t=path.walk.time/1000,pose=rig.sample(0,t,{...base,gait}).slice();
  path.plan(2);
  expect(rig.sample(0,t,{...base,gait:path.read(0)})).toEqual(pose);
  let feet=rig.trace.feet,air=0,delta=0;
  for(let i=1;i<=30;i++){
    const gait=path.read(1000/60);
    rig.sample(0,t+i/60,{...base,gait});
    const next=rig.trace.feet;
    air=Math.max(air,Math.min(next[0][2],next[1][2])-.063);
    delta=Math.max(delta,distance(feet[0],next[0]),distance(feet[1],next[1]));
    feet=next;
  }
  expect(air).toBeLessThan(.005);
  expect(delta).toBeLessThan(.075);
});

it('returns exactly to the standing pose and ignores the carry track during combat clips',()=>{
  const gait={phase:.33,stride,weight:0,carry:0};
  const standing=rig.sample(0,1.2,base).slice();
  expect(rig.sample(0,1.2,{...base,gait})).toEqual(standing);
  for(const clip of [1,5,9,14,42,'hit','block']){
    const data={...base,u:.15};
    const expected=rig.sample(clip,1.2,data).slice();
    expect(rig.sample(clip,1.2,{...data,gait:{...gait,weight:1,carry:.7}})).toEqual(expected);
  }
});
