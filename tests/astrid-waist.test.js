import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {expect,it} from 'vitest';
import {astridRig,createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {astridClips} from '../features/map/prometheus/astrid-motion.js';
import {unpackMaxMotion} from '../features/map/prometheus/max-mesh.js';
import manifest from '../features/map/prometheus/astrid-max/manifest.json';

function actor(model){
  const max=model==='MAX';
  const file=max?'astrid-max/'+manifest.motion[0]:model;
  const data=gunzipSync(readFileSync('features/map/prometheus/'+file));
  const bytes=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
  const profile={camera2:true};
  return max?astridRig({motion:unpackMaxMotion(bytes),groups:[]},profile):createAstrid86(bytes,profile);
}
const point=(m,j,[x,y,z])=>[0,1,2].map(r=>{
  const k=j*16+r;
  return x*m[k]+y*m[k+4]+z*m[k+8]+m[k+12];
});
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
// Neighbouring leather and cuirass landmarks at the sides and back.
// The two skins have different bind frames and a small designed clearance.
const rim=[
  [[-.137,1.146,-.027],[-.131,1.078,-.019]],
  [[.141,1.144,-.048],[.135,1.078,-.027]],
  [[.003,1.111,-.09],[-.001,1.045,-.08]]
];
const gaps=m=>rim.map(([p,q])=>distance(point(m,56,p),point(m,71,q)));
function panelWidth(m){
  // Sample the blend below the buckle. Rotating only the top can leave
  // the rim attached while pulling the side panels through the trousers.
  function skin(p,w){
    const belt=point(m,56,p);
    return point(m,55,p).map((v,i)=>v+(belt[i]-v)*w);
  }
  return distance(skin([-.183,1.008,.005],.467),skin([.196,1.007,-.011],.541));
}

for(const model of ['astrid-86.bin','astrid-86-film.bin','MAX']){
  it(model+' holds the rim against the cuirass without collapsing the hip panels',()=>{
    const hero=actor(model),m=hero.palette;
    try{
      const rest=gaps(m),width=panelWidth(m);
      for(const {id,duration} of astridClips){
        let error=0,narrowest=1,widest=1;
        for(let i=0;i<=Math.ceil(duration*30);i++){
          hero.react({motion:id,motionTime:Math.min(i/30,duration),source_type:'character'});
          const ratio=panelWidth(m)/width;
          narrowest=Math.min(narrowest,ratio);
          widest=Math.max(widest,ratio);
          gaps(m).forEach((value,k)=>{error=Math.max(error,Math.abs(value-rest[k]));});
        }
        expect(error,id).toBeLessThan(.0002);
        expect(narrowest,id).toBeGreaterThan(.92);
        expect(widest,id).toBeLessThan(1.02);
      }
    }finally{hero.destroy();}
  });
}

it('keeps the authored idle clearance while stepping, bracing, recoiling and falling',()=>{
  const hero=actor('astrid-86-film.bin');
  try{
    const life={time:1.55};
    hero.react({life});
    const rest=gaps(hero.palette);
    for(const action of [
      {gait:{phase:.32,weight:1,stride:.6,look:.6},kit:'left-dual',ground:{height:x=>x*.08}},
      {brace:.9},{incoming:true,t:1.5,kind:'hit'},{incoming:true,t:1.32,kind:'miss'}
    ]){
      hero.react({life,...action});
      gaps(hero.palette).forEach((value,i)=>expect(value).toBeCloseTo(rest[i],4));
    }
    hero.pose(1);
    const first=gaps(hero.palette);
    hero.react({life,incoming:true,t:2.55,kind:'down'});
    gaps(hero.palette).forEach((value,i)=>expect(value).toBeCloseTo(first[i],4));
  }finally{hero.destroy();}
});
