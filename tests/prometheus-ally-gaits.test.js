import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {evalinModel} from '../features/map/prometheus/evalin-42.js';
import {lyraModel} from '../features/map/prometheus/lyra-40.js';

function bytes(file){
  const b=gunzipSync(readFileSync('features/map/prometheus/'+file));
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
}
const evalin=evalinModel(bytes('evalin-42.bin')),lyra=lyraModel(bytes('lyra-40.bin'));
const gait=(phase,stride,weight=1)=>({phase,stride,weight,look:.21});

test('Evalin stays planted with a low head rise and a level, ready spear',()=>{
  const heights=[];
  for(let i=0;i<48;i++){
    const phase=i/48;
    const m=evalin.sample(0,.5,{walk:[2,1],gait:gait(phase,.32)});
    const {feet:[left,right],root,axis}=evalin.trace;
    assert.ok(m.every(Number.isFinite));
    assert.ok(Math.abs(Math.min(left[2],right[2])-.063)<.001);
    assert.ok(Math.max(left[2],right[2])<.13);
    if(i===0)assert.ok(left[1]>right[1]+.31);
    if(i===24)assert.ok(right[1]>left[1]+.31);
    assert.ok(axis[1]>.97&&axis[2]>.14);
    heights.push(root[2]);
  }
  assert.ok(Math.max(...heights)-Math.min(...heights)<.02);
  evalin.sample(0,.5,{mirror:true,gait:gait(.25,.32)});
  assert.ok(evalin.trace.feet[0][2]>.10);
});

test('Lyra alternates boots, raises the casting palm and keeps the staff in hand',()=>{
  const idle=lyra.sample('idle',2).slice();
  for(let i=0;i<24;i++){
    const m=lyra.sample('idle',2,{gait:gait(i/24,.46)});
    assert.ok(m.every(Number.isFinite));
    const delta=(j,k)=>m[12*j+k]-idle[12*j+k];
    const left=delta(3,11),right=delta(0,11);
    assert.ok(Math.abs(Math.min(left,right))<.001);
    if(i===6)assert.ok(right>.05);
    if(i===18)assert.ok(left>.05);
    const [x,y,z]=lyra.info.palmOrigin;
    const lift=delta(144,8)*x+delta(144,9)*y+delta(144,10)*z+delta(144,11);
    assert.ok(lift>.1);
    // Both receive the same rigid transform, preserving their separation.
    const distance=p=>Math.hypot(...[3,7,11].map(k=>p[12*125+k]-p[12*159+k]));
    assert.ok(Math.abs(distance(m)-distance(idle))<1e-6);
  }
});

test('both gaits loop, blend fully out and leave releases and reactions alone',()=>{
  for(const [rig,stride,rest,clips] of [
    [lyra,.46,'idle',['strike','fire','air','water','earth']],
    [evalin,.32,0,[1,5,9,14,42,'hit','block']]
  ]){
    const sample=(clip,gait)=>rig.sample(clip,.8,{u:.14,gait}).slice();
    assert.deepEqual(sample(rest,gait(.25,stride,0)),sample(rest));
    const start=sample(rest,gait(.25,stride)),end=sample(rest,gait(1.25,stride));
    assert.ok(start.every((v,i)=>Math.abs(v-end[i])<1e-6));
    for(const clip of clips)assert.deepEqual(sample(clip,gait(.33,stride)),sample(clip));
  }
});
