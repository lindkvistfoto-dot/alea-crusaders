import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {afterEach,expect,it,vi} from 'vitest';
import {secondPoses} from '../features/map/prometheus/second-poses.js';
import {createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';

afterEach(()=>vi.unstubAllGlobals());

function pair(poses,phase,now,incoming=false,t=0,disabled=false){
  const actors=(incoming?['guard','astrid']:['astrid','guard']).map((model,index)=>({
    id:model,model,t,incoming:incoming&&t>0,kind:t?'down':'miss',target:index===1&&t>0
  }));
  poses.frame(actors,phase,now,disabled);
  return actors;
}

it.each([false,true])('prepares without advancing combat, then reaches the original contact pose (guard attacking=%s)',incoming=>{
  const poses=secondPoses();
  let now=0;
  for(const phase of ['select','target','attack','parry','defence','damage']){
    pair(poses,phase,now,incoming);
    const [a,b]=pair(poses,phase,now+=900,incoming);
    expect(a.windup).toBeGreaterThan(.45);
    expect(a.windup).toBeLessThan(.89);
    if(phase!=='select')expect(b.brace).toBeGreaterThan(0);
    expect([a.t,b.t,a.target,b.target]).toEqual([0,0,false,false]);
  }
  const [a,b]=pair(poses,'damage',now+12000,incoming);
  const [next,other]=pair(poses,'damage',now+13500,incoming);
  expect(next.windup).not.toBe(a.windup);
  expect(other.brace).not.toBe(b.brace);
  let last=next.windup;
  for(let i=1;i<=116;i++){
    const [attacker,defender]=pair(poses,null,now+13500+i*6,incoming,i/100);
    expect(attacker.windup).toBeGreaterThan(last);
    expect(attacker.t).toBe(i/100);
    if(i>=42)expect(defender.brace).toBeUndefined();
    last=attacker.windup;
  }
  const [swing,hit]=pair(poses,null,now+14300,incoming,1.3);
  expect(swing.windup).toBeUndefined();
  expect(hit.brace).toBeUndefined();
});

it('can cancel, retarget, switch turns and disable motion without leaking a defender pose',()=>{
  const poses=secondPoses();
  pair(poses,'parry',0);
  const [a,b]=pair(poses,'parry',600);
  const fresh={...b,id:'other',brace:undefined};
  poses.frame([{...a},fresh],'target',630);
  expect(fresh.brace).toBeUndefined();
  expect(pair(poses,null,650)[0].windup).toBe(a.windup);
  expect(pair(poses,null,1100)[0].windup).toBeUndefined();
  pair(poses,'attack',1120);
  pair(poses,'attack',1620);
  expect(pair(poses,'attack',1640,true)[0].windup).toBeUndefined();
  expect(pair(poses,'attack',2140,true)[0].windup).toBeGreaterThan(0);
  expect(pair(poses,'attack',2200,true,0,true)[0].windup).toBeUndefined();
  expect(pair(poses,null,2210,true,.05)[0].windup).toBeUndefined();
});

// Probe the real hand, blade and shield joints on both shipped rigs.
function point(m,joint,x,y,z){
  const i=16*joint;
  return [0,1,2].map(d=>x*m[i+d]+y*m[i+d+4]+z*m[i+d+8]+m[i+d+12]);
}
it('draws the blade and raises the guard only on Camera 2, with no forward cut during long rolls',async()=>{
  const file=gunzipSync(readFileSync('features/map/prometheus/astrid-86.bin'));
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  for(const camera2 of [true,false]){
    const profile={camera2,fps:30};
    const astrid=createAstrid86(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),profile);
    const factory=await guardFactory(undefined,profile),guard=factory.create();
    const a=astrid.palette,g=guard.skeleton.inverseBindMatrices;
    const hand=()=>point(a,70,-.38076,1.45005,.43003);
    const shield=()=>point(a,72,.437,.98,.109);
    const tip=()=>point(g,25,-.213,.777,.687);
    const idle=[hand(),shield(),tip()];
    for(const incoming of [false,true]){
      const poses=secondPoses();
      pair(poses,'parry',0,incoming);
      const actors=pair(poses,'parry',12500,incoming);
      astrid.react(actors[incoming?1:0]);
      guard.pose(actors[incoming?0:1]);
      if(!camera2)expect([hand(),shield(),tip()]).toEqual(idle);
      else{
        expect(tip()[1]).toBeGreaterThan(idle[2][1]+.2);
        expect(tip()[2]).toBeLessThan(idle[2][2]);
        if(incoming)expect(shield()[2]).toBeGreaterThan(idle[1][2]+.15);
        else{
          expect(hand()[1]).toBeGreaterThan(idle[0][1]+.05);
          expect(point(a,70,-.422,2.348,.259)[2]).toBeLessThan(.1);
        }
      }
    }
    astrid.destroy();factory.destroy();
  }
});
