import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {rig} from '../features/map/prometheus/renderer.js';
import {hinge} from '../features/map/prometheus/anatomy.js';
import {motion,portrait} from '../scripts/prometheus-11/portrait.js';

const source=gunzipSync(readFileSync('features/map/prometheus/astrid-05.bin'));
const draw=rig(source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength));
const pos=(m,j)=>m.slice(j*16+12,j*16+15);
const end=(m,j)=>pos(m,j).map((v,i)=>v+m[j*16+8+i]);
const delta=(x,y)=>Math.hypot(...x.map((v,i)=>v-y[i]));
const near=(x,y)=>assert.ok(delta(x,y)<.00001);
const sample=(kind,t,time=1,kit='left-dual',angle=0)=>draw(kind,t,angle,kit,560,
  (_,m)=>m.slice(),true,{time});

test('the joint stays on the intended side at extension and near a collinear pole',()=>{
  const a=[0,0,0],b=[0,0,.8];
  for(const pole of [[1,0,0],[0,0,.2],[0,0,1.1]]){
    const p=hinge(a,b,pole,.5,.5);
    assert.ok(Math.abs(delta(a,p)-.5)<1e-8);
    assert.ok(Math.abs(delta(b,p)-.5)<1e-8);
    if(pole[0])assert.ok(p[0]>0);
  }
  near(hinge(a,[1,0,0],[0,1,0],.5,.5),[.5,0,0]);
});

test('every take preserves wrist, ankle and joint continuity across the step',()=>{
  for(const kind of ['miss','hit','parry','down']){
    for(let i=0;i<=128;i++){
      const m=sample(kind,i/40,i/66);
      for(const foot of [18,23]){
        near(pos(m,foot),pos(m,foot+2));
        near(end(m,foot+2),pos(m,foot+3));
        near(pos(m,foot+1),pos(m,foot+3));
        for(const j of [foot+1,foot+2])assert.ok(Math.abs(delta(pos(m,j),end(m,j))-.422)<.0002);
      }
      for(const j of [28,34]){
        near(pos(m,j+1),pos(m,j+4));
        near(pos(m,j+2),pos(m,j+4));
        near(end(m,j+2),pos(m,j+3));
        near(end(m,j+1),pos(m,j+5));
        assert.ok(Math.abs(delta(pos(m,j+1),end(m,j+1))-.323)<.0004);
        assert.ok(Math.abs(delta(pos(m,j+2),end(m,j+2))-.334)<.001);
      }
      near(pos(m,28),pos(m,31));
    }
  }
});

test('the local pose is independent of hex bearing and feet stay planted during idle',()=>{
  const rest=sample('miss',0);
  for(let i=0;i<6;i++){
    const angle=i*Math.PI/3;
    const m=sample('miss',0,i,'left-dual',angle);
    for(const j of [18,23,48,54])near(pos(m,j),pos(rest,j));
    assert.deepEqual(sample('parry',1.33,2,'left-dual',angle),sample('parry',1.33,3));
  }
});

test('offline camera completes a single level-side orbit and leaves map rendering intact',()=>{
  const camera=portrait(192,240);
  function frame(t){
    const {az,el,span,target}=motion(t);
    return draw('miss',0,0,'left-dual',560,(...args)=>camera(...args,az,el,span,target).slice());
  }
  const map=()=>draw('parry',1.34,Math.PI/3,'left-dual',368).slice();
  const original=map(),left=frame(7.5);
  let prev=motion(7.5).az;
  for(let i=226;i<=663;i++){
    const {az,el}=motion(i/30);
    assert.ok(az>=prev&&az-prev<.02&&el>0&&el<.18);
    prev=az;
  }
  assert.ok(Math.abs(prev-motion(7.5).az-2*Math.PI)<1e-7);
  assert.ok(left.some(c=>c!==0));
  assert.notDeepEqual(frame(14.8),left);
  assert.ok(frame(22.1).every((v,i)=>v===left[i]));
  assert.deepEqual(map(),original);
});
