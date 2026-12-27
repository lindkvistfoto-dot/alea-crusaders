import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {lyraModel} from '../features/map/prometheus/lyra-40.js';
import {retarget} from '../features/map/prometheus/lyra-139/retarget.js';
import {performer} from '../features/map/prometheus/lyra-139/motion.js';
import lookup from '../features/map/prometheus/lyra-139/lookup.json';

const bytes=gunzipSync(readFileSync('features/map/prometheus/lyra-40.bin'));
const rig=lyraModel(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const dist=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const times=(k,v)=>v.map(x=>k*x);

// Evaluate an actual skin-space point as the 131 vertex shader does.
function world(pose,bone,v){
  const [x,y,z,w,a,b,c,d]=pose.subarray(8*bone,8*bone+8);
  const r=[x,y,z],q=[a,b,c];
  const rot=add(v,times(2,cross(r,add(cross(r,v),times(w,v)))));
  const t=times(2,add(cross(r,q),add(times(w,q),times(-d,r))));
  return times(.096,add(add(rot,t),[0,16.49,0]));
}
function combat(rows,bone,point){
  const p=[...point,1];
  const f=i=>dot(p,rows.subarray(12*bone+i,12*bone+i+4));
  return [f(0),f(8),-f(4)];
}

test('retarget all six combat clips with stable dual quaternions and matching staff and spell anchors',()=>{
  const pose=new Float32Array(57*8);
  for(const [clip,[,frames,duration]] of Object.entries(rig.info.loops)){
    for(let i=0;i<=2*frames;i++){
      const rows=rig.sample(clip,duration*i/(frames*2));
      pose.fill(NaN);
      assert.equal(retarget(rows,pose),pose);
      for(let j=0;j<pose.length;j+=8){
        const q=pose.subarray(j,j+4),d=pose.subarray(j+4,j+8);
        assert.ok(Math.abs(dot(q,q)-1)<1e-6&&Math.abs(dot(q,d))<1e-6);
        assert.ok(d.every(v=>Math.abs(v)<16)); // 131 signed texture range
      }
      for(const [a,b] of [[4,6],[4,8],[4,28],[8,10],[28,30],[10,11],[30,31],[47,49],[51,53]]){
        assert.ok(dot(pose.subarray(a*8,a*8+4),pose.subarray(b*8,b*8+4))>0);
      }
      const staff=combat(rows,rig.info.staff,[.254096,-.314267,1.092139]);
      assert.ok(dist(world(pose,11,[2.47,-8.19,.33]),staff)<.001);
      const hand=combat(rows,rig.info.palm,rig.info.palmOrigin);
      assert.ok(dist(world(pose,31,[-2.616,-7.212,.076]),hand)<.0001);
      const knuckle=[2.79,-8.13,.37];
      assert.ok(dist(world(pose,11,knuckle),world(pose,18,knuckle))<.00001);
    }
  }
});

test('both boots track the combat walk, with no second handedness swap or mutation of the palette',()=>{
  const pose=new Float32Array(57*8);
  for(const mirror of [true,false]){
    for(let i=0;i<32;i++){
      const gait={phase:i/32,stride:.60,weight:1,look:.6};
      const rows=rig.sample('idle',1.3,{gait,mirror,gaze:.16});
      const original=rows.slice();
      retarget(rows,pose);
      assert.deepEqual(rows,original);
      for(const [foot,bone,x] of [[50,3,1.08],[54,0,-1.08]]){
        const sole=world(pose,foot,[x,-16.49,0]);
        assert.ok(dist(sole,combat(rows,bone,[x*.096,0,0]))<.0001);
      }
    }
  }
});

test('MA01C fire anchors follow the blended 131 hands through the lift and into the loop',()=>{
  const raw=gunzipSync(Buffer.concat(lookup.motion.map(file=>readFileSync('features/map/prometheus/lyra-139/'+file))));
  const clip=new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4);
  const {texture,pose}=performer(clip);
  const data=texture.source.resource;
  const palette=new Float32Array(57*8);
  try{
    for(const mirror of [false,true]){
      for(const age of [0,.025,.1,.18,.2,.29,.35,.39999,.4,.5,1.5,6]){
        const hands=pose(rig.sample('fire',age),{age,kind:'orb'},mirror);
        for(const [bone,x,point] of [[31,-2.7171,hands.a],[11,2.7172,hands.b]]){
          // Decode the exact palette handed to the GPU, independently of
          // the CPU interpolation and rounding in the anchor calculation.
          for(let k=0;k<8;k++){
            const offset=4*bone+k%4+(k>=4?512:0);
            palette[bone*8+k]=(256*data[offset]+data[offset+256]-32768)/(k<4?32766:2048);
          }
          const base=8*bone,length=Math.hypot(...palette.subarray(base,base+4));
          for(let k=0;k<8;k++)palette[base+k]/=length;
          const expected=world(palette,bone,[x,-7.844,.228]);
          if(mirror)expected[0]*=-1;
          assert.ok(dist(point,expected)<.0005,`bone ${bone} at ${age} s`);
        }
      }
    }
  }finally{texture.destroy(true);}
});
