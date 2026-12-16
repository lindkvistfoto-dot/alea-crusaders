import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {rig} from '../features/map/prometheus/renderer.js';
import {bakeMotion,poseTime,secondary} from '../features/map/prometheus/secondary.js';

const clips=['parry','miss','hit','down'];
const data=gunzipSync(readFileSync('features/map/prometheus/astrid-05.bin'));
const draw=rig(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));

test('the shield hold only retimes the body, while the braid tips keep moving',()=>{
  assert.equal(poseTime('parry',1.3),1.3);
  assert.ok(poseTime('parry',1.46)<1.37);
  assert.equal(poseTime('miss',1.46),1.46);
  const rest=new Float32Array(58*16);
  for(let j=0;j<58;j++){
    const d=j*16;
    rest[d]=rest[d+5]=rest[d+10]=1;
    if(j>=6&&j<=17){rest[d+9]=-.06;rest[d+10]=-.05;}
  }
  const moving=rest.slice();
  const tracks=bakeMotion(['parry'],(_,t)=>{
    moving[5*16+12]=Math.min(1.3,t)*.8;
    return moving;
  });
  const skin=secondary([{mesh:[],parts:[]}],tracks,rest);
  const tip=t=>{
    const pose=rest.slice();
    skin(0,pose,'parry',t);
    assert.deepEqual(pose.subarray(0,6*16),rest.subarray(0,6*16));
    assert.deepEqual(pose.subarray(18*16),rest.subarray(18*16));
    for(const root of [6,12]){
      assert.deepEqual(pose.slice(root*16+12,root*16+15),rest.slice(root*16+12,root*16+15));
      for(let j=root;j<root+5;j++)for(let a=0;a<3;a++){
        const d=j*16+a;
        assert.ok(Math.abs(pose[d+28]-pose[d+12]-pose[d+8])<1e-6);
      }
    }
    return pose[11*16+12];
  };
  assert.ok(tip(1.44)-tip(1.30)>.02);
  assert.ok(Math.abs(tip(3.14)-tip(0))<1e-6);
});

test('same wind-up, distinct follow-through, repeatable after seeking and switching detail',()=>{
  const pose=(k,t,w=256)=>draw(k,t,-Math.PI/6,'left-dual',w,'hero').slice();
  const start=pose('parry',1.10),hold=pose('parry',1.46);
  for(const kind of clips){
    assert.deepEqual(pose(kind,1.10),start);
    if(kind!=='parry')assert.notDeepEqual(pose(kind,1.46),hold);
    pose(kind,2.2,368);
    pose(kind,.46,560);
    assert.deepEqual(pose('parry',1.46),hold);
  }
});

test('08 comparison restores bind data and the guard is identical in six bearings',()=>{
  for(let i=0;i<6;i++){
    const args=['parry',1.43,i*Math.PI/3,i%2?'left-dual':'right-shield',256];
    const old=draw(...args,'hero',false).slice();
    assert.notDeepEqual(draw(...args,'hero'),old);
    assert.deepEqual(draw(...args,'hero',false),old);
    const guard=draw(...args,'guard',false).slice();
    assert.deepEqual(draw(...args,'guard'),guard);
  }
});
