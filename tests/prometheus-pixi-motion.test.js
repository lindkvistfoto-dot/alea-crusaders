import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createAstrid86,pose86} from '../features/map/prometheus/pixi-motion.js';

const file=readFileSync('features/map/prometheus/astrid-86.bin');
const data=gunzipSync(file);
const bytes=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
const tip=[-.422,2.348,.259],grip=[-.38076,1.45005,.43003];
const close=(a,b,tolerance)=>assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`);
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
function transform(palette,bone,[x,y,z]){
  return [0,1,2].map(r=>{
    const i=16*bone+r;
    return x*palette[i]+y*palette[i+4]+z*palette[i+8]+palette[i+12];
  });
}
test('Astrid 86 motion stays in guard between attacks, lands at the DEV hit time and recovers',()=>{
  const life={time:1.75};
  assert.notEqual(pose86(0,life),pose86(0,{time:0}));
  close(pose86(.00001,life),pose86(0,life),.001);
  close(pose86(3.13999,life),pose86(0,life),.001);
  assert.equal(pose86(3.14,life),pose86(0,life));
  assert.equal(pose86(1.343,life),103);
});
test('Astrid 86 has an independently visible left shield, fixed feet and a rigid diagonal cut',()=>{
  const actor=createAstrid86(bytes);
  const {node,shield,palette,pose}=actor;
  assert.equal(shield.visible,false);
  assert.equal(shield.children.length,3);
  assert.ok(node.children.includes(shield));
  const guard=palette.slice();
  const length=distance(tip,grip);
  const bootMatrices=m=>m.slice(63*16,65*16);
  const point=()=>transform(palette,70,tip);
  for(let f=1;f<=193;f+=.5){
    pose(f);
    close(distance(point(),transform(palette,70,grip)),length,1e-5);
    assert.deepEqual(bootMatrices(palette),bootMatrices(guard));
    // Rigid armor is stored in guard space, while body joints use the
    // bind pose. Both coordinate systems must keep each bracer on its arm.
    const right=transform(palette,30,[-.34247,1.00860,-.00973]);
    const left=transform(palette,10,[.35305,1.01312,-.01060]);
    assert.ok(distance(right,transform(palette,75,[-.41775,1.35770,.26125]))<.001);
    assert.ok(distance(left,transform(palette,72,[.34445,.96050,.04499]))<.001);
  }
  assert.deepEqual(palette,guard);
  pose(103);
  assert.ok(distance(point(),[-.049,1.183,1.591])<.002);
  const before=point();
  pose(103.5);
  const [dx,dy]=point().map((v,i)=>v-before[i]);
  assert.ok(dx>.1&&dy<-.1);
  close(dx,-dy,.01);
  actor.destroy();
  assert.ok(node.destroyed&&shield.destroyed);
});
test('Astrid 86 rejects incompatible, corrupt or incomplete models',()=>{
  assert.ok(file.byteLength<2*1024*1024);
  const corrupt=bytes.slice(0);
  new DataView(corrupt).setUint8(0,0);
  assert.throws(()=>createAstrid86(corrupt),/format/);
  assert.throws(()=>createAstrid86(bytes.slice(0,-1)));
  const invalidJoint=bytes.slice(0),view=new DataView(invalidJoint);
  const size=view.getUint32(4,true);
  const [[,n]]=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,8,size)));
  view.setUint8(8+size+76*193*12*2+n*12,76);
  assert.throws(()=>createAstrid86(invalidJoint),/binding/);
});
