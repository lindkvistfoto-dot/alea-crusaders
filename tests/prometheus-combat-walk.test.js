import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {combatStep} from '../features/map/prometheus/combat-walk.js';

let hero,factory,guard;
beforeAll(async()=>{
  const data=gunzipSync(readFileSync('features/map/prometheus/astrid-86-film.bin'));
  hero=createAstrid86(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),{camera2:true});
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  try{factory=await guardFactory(undefined,{camera2:true});guard=factory.create();}
  finally{vi.unstubAllGlobals();}
});
afterAll(()=>{hero.destroy();factory.destroy();});

const point=(m,j,[x,y,z])=>[0,1,2].map(r=>{
  const k=j*16+r;
  return m[k]*x+m[k+4]*y+m[k+8]*z+m[k+12];
});
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const kit='right-same-dual';
const sample=(phase,weight=1)=>({kit,gait:{phase,weight,look:.27,stride:.66}});

it('both feet share a double support, with constant ground speed and a smooth toe-off',()=>{
  for(let i=0;i<100;i++){
    const u=i/100,a=combatStep(u,.6),b=combatStep(u+.5,.6);
    expect(a.lift*b.lift).toBe(0);
    if(u<=.54){
      expect(a.z+1.2*u).toBeCloseTo(.324,7);
      expect(a.roll).toBe(0);
    }
    expect(combatStep(u+1,.6).z).toBeCloseTo(a.z,7);
  }
  for(const u of [.54,1]){
    const before=combatStep(u-1e-5,.6),after=combatStep(u+1e-5,.6);
    expect((after.z-before.z)/2e-5).toBeCloseTo(-1.2,3);
    expect(Math.abs(after.lift-before.lift)).toBeLessThan(1e-7);
  }
});

const rigs=[
  {name:'Astrid',pose:p=>{hero.react(p);return hero.palette;},
    feet:[50,54],ankles:[[.1856,.0744,-.0087],[-.1729,.0745,-.0086]],shins:[49,53],
    blade:70,tip:[-.422,2.348,.259],hand:[-.38076,1.45005,.43003]},
  {name:'Skelettvakt',pose:p=>{guard.pose(p);return guard.skeleton.inverseBindMatrices;},
    feet:[11,20],ankles:[[.106,.071,.002],[-.106,.071,.002]],shins:[9,18],
    blade:25,tip:[-.213,.777,.687],hand:[-.213,.777,0]}
];
for(const {name,pose,feet,ankles,shins,blade,tip,hand} of rigs){
  it(name+' plants the supporting foot, carries its armor and keeps the blade up throughout the stride',()=>{
    const idle=pose({kit}).slice();
    const rest=feet.map((j,i)=>point(idle,j,ankles[i]));
    const start=feet.map((j,i)=>point(pose(sample(i*.5)),j,ankles[i])[2]);
    for(let i=0;i<=80;i++){
      const phase=i/80;
      const m=pose({...sample(phase),life:{time:phase*2}});
      const grip=point(m,blade,hand),end=point(m,blade,tip);
      expect(distance(grip,end)).toBeCloseTo(distance(hand,tip),4);
      expect(end[1]-grip[1]).toBeGreaterThan(.36);
      for(const [side,j] of feet.entries()){
        const foot=point(m,j,ankles[side]),shin=point(m,shins[side],ankles[side]);
        expect(distance(foot,shin)).toBeLessThan(.001);
        const u=(phase+.5*side)%1;
        if(u<=.54){
          expect(foot[1]).toBeCloseTo(rest[side][1],3);
          expect(foot[2]+1.32*u).toBeCloseTo(start[side],4);
        }
        if(u===.75)expect(foot[1]-rest[side][1]).toBeGreaterThan(.075);
      }
    }
  });
  it(name+' is independent of skipped frames and never replaces an attack, brace or fall',()=>{
    const walk=pose(sample(.25)).slice();
    expect(pose(sample(.75))).not.toEqual(walk);
    expect(pose(sample(.25))).toEqual(walk);
    expect(pose(sample(1.25))).toEqual(walk);
    const idle=pose({kit}).slice();
    expect(pose(sample(.52,0))).toEqual(idle);
    for(const action of [{t:1.28},{t:2.55,kind:'down',incoming:name==='Astrid'},{brace:.6},{windup:.77}]){
      const reference=pose({kit,...action}).slice();
      expect(pose({...sample(.24),...action})).toEqual(reference);
    }
    expect(pose({kit})).toEqual(idle);
  });
}

it('Astrid presents her shield forward and can keep watch on either side while mirrored',()=>{
  for(const left of [false,true]){
    const p={...sample(.15),kit:left?'left-same-dual':kit};
    hero.react(p);
    const m=hero.palette;
    const direction=(joint,axis)=>point(m,joint,axis).map((v,i)=>v-m[joint*16+12+i]);
    expect(direction(72,[.808,.168,.564])[2]).toBeGreaterThan(.72);
    expect(direction(67,[0,0,1])[0]*(left?-1:1)).toBeGreaterThan(.15);
    expect(point(m,72,[.437,.98,.109])[1]).toBeGreaterThan(1.10);
  }
});
