import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {it} from 'vitest';
import {lyraModel} from '../features/map/prometheus/lyra-40.js';
import {performer} from '../features/map/prometheus/lyra-139/motion.js';
import {evalinModel} from '../features/map/prometheus/evalin-42.js';
import {combatRoute,routePose} from '../features/map/prometheus/combat-route.js';
import {village,closedEdge} from '../features/map/prometheus/gaia-layout.js';
import {maxGround} from '../features/map/prometheus/gaia-max-ground.js';
import {contactShade,walkingSurface} from '../features/map/prometheus/gaia-max-contact.js';
import {groundPose} from '../features/map/prometheus/gaia-footing.js';

const read=f=>readFileSync('features/map/prometheus/'+f);
const load=(...files)=>Uint8Array.from(gunzipSync(Buffer.concat(files.map(read)))).buffer;
const lyra=lyraModel(load('lyra-40.bin')),evalin=evalinModel(load('evalin-42.bin'));
const near=(a,b,tol=.00001)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
function soles(model,clip,options){
  if(model==='evalin'){
    evalin.sample(clip,1.3,options);
    return evalin.trace.feet.map(p=>p[2]-.063);
  }
  const m=lyra.sample(clip,1.3,options);
  return [3,0].map((j,i)=>m[12*j+8]*(i?-.126:.126)+m[12*j+11]);
}
function check(model,clip,options,surface){
  const targets=[];
  const ground={foot(...args){const rise=surface.foot(...args);targets.push(rise);return rise;}};
  if(surface.height)ground.height=(x,z)=>{
    const y=surface.height(x,z);
    targets[targets.length-1]=Math.max(targets.at(-1),y);
    return y;
  };
  const raw=soles(model,clip,options);
  const posed=soles(model,clip,{...options,ground});
  for(let i=0;i<2;i++)near(posed[i],raw[i]+targets.at(i-2));
}

it('preserves both swing arcs while reaching the sampled supports on every permitted directed edge',()=>{
  const floor=maxGround(village.cells);
  try{
    contactShade(floor,[]);
    const surface=walkingSurface(floor.children[0]);
    const open=village.cells.filter(p=>p.kind==='open');
    let edges=0;
    for(const a of open)for(const b of open){
      if(Math.abs(Math.hypot(a.x-b.x,a.z-b.z)-Math.sqrt(3))>.00001)continue;
      if(closedEdge.every(([q,r])=>[a,b].some(p=>p.q===q&&p.r===r)))continue;
      const travel=combatRoute(0,[[a.x,a.z],[b.x,b.z]],300);
      const mirror=++edges%2===0;
      const angle=Math.atan2(b.x-a.x,b.z-a.z);
      for(const model of ['lyra','evalin'])for(let i=0;i<=18;i++){
        const x=a.x+(b.x-a.x)*i/18,y=a.z+(b.z-a.z)*i/18;
        const p={model,x,y,r:1,angle,travel,data:{mirror}};
        const gait=routePose(p,i*300/18)?.gait;
        check(model,model==='lyra'?'idle':0,{mirror,gait,evalin136:true,evalin134:true},groundPose(surface,p,1));
      }
    }
    assert.equal(edges,196);
  }finally{floor.destroy({children:true,geometry:true,material:true});}
},20000);

it('supports casts, lunges, parries and the airborne spear without carrying a previous stance forward',()=>{
  const ground={foot:(x,z)=>.16*x+.18*z};
  for(const mirror of [true,false]){
    for(const clip of Object.keys(lyra.info.loops))check('lyra',clip,{mirror},ground);
    for(const clip of [1,5,9,14,42,'hit','block'])for(const u of [-.32,0,.13,.51,.84]){
      check('evalin',clip,{mirror,u,evalin136:true,armed:true},ground);
    }
  }
  for(const [model,clip] of [['evalin',0],['lyra','idle']]){
    const raw=soles(model,clip,{});
    check(model,clip,{},{foot:x=>x>0?.15:-.14});
    assert.deepEqual(soles(model,clip,{}),raw);
  }
});

it('places both studio boots on their own steps throughout the MA01C lift and full hold',()=>{
  const files=JSON.parse(read('lyra-139/lookup.json')).motion;
  const actor=performer(new Float32Array(load(...files.map(f=>'lyra-139/'+f))));
  const data=actor.texture.source.resource;
  function height(bone,X){
    const [x,y,z,w,a,b,c,d]=Array.from({length:8},(_,k)=>{
      const off=4*bone+k%4+(k>=4?512:0);
      return (256*data[off]+data[off+256]-32768)/(k<4?32766:2048);
    });
    const Y=-16.49,u=-z*Y+a,v=z*X+b,r=x*Y-y*X+c;
    return .192*(w*v+z*u-x*r-d*y)/(x*x+y*y+z*z+w*w);
  }
  const ground={foot:x=>x>0?.093:-.024};
  try{
    for(const mirror of [false,true])for(const age of [0,.15,.3,.4,1.8,5.99]){
      const rows=lyra.sample('fire',age),prep={age};
      actor.pose(rows,prep,mirror);
      const l=height(50,1.32),r=height(54,-1.32);
      actor.pose(rows,prep,mirror,ground);
      near(height(50,1.32),l+.093,.0004);
      near(height(54,-1.32),r-.024,.0004);
    }
  }finally{actor.texture.destroy(true);}
});
