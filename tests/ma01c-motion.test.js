import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {lyraModel} from '../features/map/prometheus/lyra-40.js';
import {createPreparationMotion} from '../features/map/prometheus/ma01c-motion.js';

function setup(){
  const data=gunzipSync(readFileSync('features/map/prometheus/lyra-40.bin'));
  const rig=lyraModel(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  const prepare=createPreparationMotion(rig);
  const pose=age=>{
    const rows=rig.sample('fire',Math.min(2.1,age*1.6));
    const {a,b}=prepare(age,rows);
    return {rows:rows.slice(),a,b};
  };
  return {rig,pose};
}

const distance=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]));

test('MA01C keeps both hands on the approved six-second paths in actor space',()=>{
  const {pose}=setup();
  // Studio palm anchors at 30 Hz, converted from dm to this rig's metres.
  // Samples include the open wall, both hand heights and the loop seam.
  for(const [frame,right,left] of [
    [0,[-.02763,1.31427,.53259],[.15837,1.07861,.58216]],
    [28,[-.21111,1.45479,.42751],[.27583,1.12330,.55453]],
    [45,[-.36552,1.29637,.41673],[.37145,1.30214,.52032]],
    [75,[-.14159,1.01211,.53991],[.18515,1.41214,.56038]],
    [120,[-.19735,1.13730,.52521],[.29504,1.41968,.52394]],
    [179,[-.02765,1.31545,.53569],[.16154,1.07598,.58446]]
  ]){
    const {a,b}=pose(6+frame/30);
    assert.ok(distance(a,right)<.001);
    assert.ok(distance(b,left)<.001);
  }
});

test('one entry step, planted feet, continuous loop and normal staff on release',()=>{
  const {rig,pose}=setup();
  const staff=rig.info.staff*12;
  const release=rig.sample('fire',2.55).slice();
  assert.ok(pose(.2).rows[3*12+11]>.03);
  const start=pose(.4);
  let prev=start;
  for(let i=13;i<=192;i++){
    const current=pose(i/30);
    const {rows,a,b}=current;
    assert.ok(rows.every(Number.isFinite));
    assert.deepEqual(rows.slice(0,12),start.rows.slice(0,12));
    assert.deepEqual(rows.slice(36,48),start.rows.slice(36,48));
    assert.ok(distance(prev.a,a)<.02&&distance(prev.b,b)<.02);
    assert.ok(Math.abs(rows[staff])<.0001);
    prev=current;
  }
  assert.deepEqual(pose(6).rows,pose(12).rows);
  assert.deepEqual(rig.sample('fire',2.55),release);
});
