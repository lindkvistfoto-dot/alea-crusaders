import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {astridRig} from '../features/map/prometheus/pixi-motion.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {groundPose} from '../features/map/prometheus/gaia-footing.js';
import {unpackMaxMotion} from '../features/map/prometheus/max-mesh.js';
import manifest from '../features/map/prometheus/astrid-max/manifest.json';

// Use the shipped motion and skinning palettes without a GPU or a full hair upload.
let hero,factory,guard;
beforeAll(async()=>{
  const files=manifest.motion.map(name=>readFileSync('features/map/prometheus/astrid-max/'+name));
  const bytes=gunzipSync(Buffer.concat(files));
  const motion=unpackMaxMotion(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  hero=astridRig({motion,groups:[]},{camera2:true});
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  try{factory=await guardFactory(undefined,{camera2:true});guard=factory.create();}
  finally{vi.unstubAllGlobals();}
});
afterAll(()=>{hero.destroy();factory.destroy();});

function point(m,j,[x,y,z]){
  return [0,1,2].map(r=>{
    const k=j*16+r;
    return x*m[k]+y*m[k+4]+z*m[k+8]+m[k+12];
  });
}
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const actors=[
  {name:'Astrid MAX',pose:p=>{hero.react(p);return hero.palette;},foot:[50,54],shin:[49,53],
    ankles:[[.1856,.0744,-.0087],[-.1729,.0745,-.0086]],sole:-.02,attacker:false},
  {name:'Skelettvakt',pose:p=>{guard.pose(p);return guard.skeleton.inverseBindMatrices;},foot:[11,20],shin:[9,18],
    ankles:[[.106,.071,.002],[-.106,.071,.002]],sole:.002,attacker:true}
];
for(const {name,pose,foot,shin,ankles,sole,attacker} of actors){
  it(name+' accounts for toe relief on a sloped GAIA surface in both stances',()=>{
    const plane=(x,z)=>.16*z-.2;
    for(const kit of ['right-same-dual','left-same-dual']){
      const p={kit,model:attacker?'guard':'astrid',x:3,y:2,angle:0};
      const ground=groundPose(plane,p,1);
      const m=pose({...p,ground});
      for(const [i,j] of foot.entries()){
        const [,y,z]=point(m,j,ankles[i]);
        const support=ground.y+y-ankles[i][1]+sole;
        // The middle toe and forward edge of the boot are rounded.
        // At this slope each contacts ahead of the ankle by 16–21 cm.
        expect(support).toBeGreaterThan(plane(p.x,p.y+z+.15));
        expect(support).toBeLessThan(plane(p.x,p.y+z+.22));
      }
    }
  });
  it(name+' plants each ankle separately without stretching a shin or cancelling the swing',()=>{
    for(const kit of ['right-same-dual','left-same-dual'])for(const action of [
      {},{t:1.28,incoming:attacker},{t:1.31,incoming:!attacker,kind:'parry',defense:'shield'},
      ...Array.from({length:24},(_,i)=>({gait:{phase:i/24,stride:.62,weight:i<2?.5:1}}))
    ]){
      const p={kit,...action};
      const base=pose(p).slice(),probes=[];
      const ground={foot:(x,z,y)=>{probes.push([x,z,y]);return x>0?-.16:.18;}};
      const m=pose({...p,ground});
      expect(probes).toHaveLength(2);
      for(const [i,j] of foot.entries()){
        const a=point(base,j,ankles[i]),b=point(m,j,ankles[i]);
        const x=attacker&&kit.startsWith('left-')?-a[0]:a[0];
        expect(probes[i][0]).toBeCloseTo(x,5);
        expect(probes[i][1]).toBeCloseTo(a[2],5);
        expect(probes[i][2]).toBe(sole);
        expect(b[0]).toBeCloseTo(a[0],5);
        expect(b[1]-a[1]).toBeCloseTo(i?.18:-.16,5);
        expect(b[2]).toBeCloseTo(a[2],5);
        expect(distance(b,point(m,shin[i],ankles[i]))).toBeLessThan(.001);
      }
    }
  });
  it(name+' resamples cleanly on terrain changes and releases the feet for a fall',()=>{
    const p={kit:'right-same-dual',life:{time:1.8}},ground={foot:()=>-.12};
    const neutral=pose(p).slice(),hill=pose({...p,ground}).slice();
    expect(hill).not.toEqual(neutral);
    expect(pose(p)).toEqual(neutral);
    expect(pose({...p,ground})).toEqual(hill);
    for(const t of [1.52,1.81,2.4,3.14]){
      const fall={...p,t,incoming:!attacker,kind:'down'};
      const before=pose(fall).slice();
      expect(pose({...fall,ground})).toEqual(before);
    }
  });
}
