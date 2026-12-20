import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {rig} from '../features/map/prometheus/renderer.js';
import {astrid77,decodeDetail,duelParts,visibleParts} from '../features/map/prometheus/duel-model.js';
import {gpuPixels} from '../features/map/prometheus/duel-gpu.js';

function asset(name){
  const decoded=gunzipSync(readFileSync('features/map/prometheus/'+name+'.bin'));
  return decoded.buffer.slice(decoded.byteOffset,decoded.byteOffset+decoded.byteLength);
}

test('77 detail retains face, strands, PBR response, occlusion and handed limbs',()=>{
  const {vertices,faces}=decodeDetail(asset('astrid-77-detail'));
  const tags=new Set(),joints=new Set(),iris=new Set(),skin=new Set();
  let shadow=255,finish=0;
  for(let i=0;i<vertices.length;i+=astrid77.stride){
    const tag=vertices[i+22];
    tags.add(tag);
    if(tag===3)iris.add(vertices[i+15]);
    if(tag===2)skin.add(vertices[i+15]);
    shadow=Math.min(shadow,vertices[i+30]);
    finish=Math.max(finish,vertices[i+18]);
    joints.add(vertices[i+12]);joints.add(vertices[i+13]);
  }
  for(const id of [1,2,3,4,5,6])assert.ok(tags.has(id),astrid77.surfaces[id]);
  for(const bone of [3,5,19,24,29,30,35,36])assert.ok(joints.has(bone));
  assert.ok(faces.length>300000&&iris.size>3&&skin.size>10&&shadow<250&&finish>128);
});

test('rejects invalid profile, truncation, corrupt attributes and index overflow before GPU upload',()=>{
  const bytes=asset('astrid-77-detail'),v=new DataView(bytes);
  assert.throws(()=>decodeDetail(bytes,{...astrid77,revision:0}));
  assert.throws(()=>decodeDetail(bytes.slice(0,-1)));
  for(const i of [12,13,22]){
    const x=v.getUint8(16+i);
    v.setUint8(16+i,255);
    assert.throws(()=>decodeDetail(bytes));
    v.setUint8(16+i,x);
  }
  v.setUint32(bytes.byteLength-4,v.getUint32(8,true),true);
  assert.throws(()=>decodeDetail(bytes));
});

test('one projection for weapon hand, shield and guard at each bearing and LOD',()=>{
  const draw=rig(asset('astrid-05'));
  let frame;
  const marker={close(){}};
  draw.attachGPU(f=>{frame=f;return marker;});
  let first;
  for(let i=0;i<6;i++)for(const width of [256,368,560]){
    const angle=Math.PI*i/3;
    assert.equal(draw('hit',1.31,angle,'left-shield',width),marker);
    assert.equal(draw.backend,'Astrid 77 · GPU');
    assert.equal(frame.ca,Math.cos(angle));assert.equal(frame.sa,Math.sin(angle));
    assert.equal(frame.side,-1);assert.equal(frame.guardSide,1);
    assert.equal(frame.pose.length,58*16);
    assert.deepEqual(visibleParts(frame),['hero','guard','shield']);
    first??=frame.model;
    assert.equal(frame.model,first);
  }
  const {ranges,indices}=duelParts(first);
  for(const r of Object.values(ranges)){
    assert.ok(r.count>0&&r.count%3===0);
    for(let i=r.offset/2;i<r.offset/2+r.count;i++){
      const p=first.parts[indices[i]];
      assert.ok([28,31,34,37].includes(p)||p>=40&&p<58);
    }
  }
  assert.deepEqual([256,368,560].map(gpuPixels),[256,736,1120]);
  draw('down',3.2,0,'right-dual',560,'guard');
  assert.deepEqual(visibleParts(frame),['guard','shield','weapon']);
  draw('down',3.2,0,'right-weapon',560,'guard');
  assert.deepEqual(visibleParts(frame),['guard','weapon']);
  draw('down',3.2,0,'right-weapon',560,'hero');
  assert.deepEqual(visibleParts(frame),['hero']);
});

test('lost pair context releases resources and draws the very same pose on CPU',()=>{
  const draw=rig(asset('astrid-05'));
  const action=()=>draw('parry',1.32,.32,'left-dual',368,'both',true,null,true,'shield').slice();
  const expected=action();
  let calls=0,disposed=0;
  const broken=()=>{calls++;throw Error('context lost');};
  broken.dispose=()=>disposed++;
  draw.attachGPU(broken);
  assert.deepEqual(action(),expected);
  assert.equal(draw.gpuFailed,'gpu-frame');
  assert.equal(draw.backend,'CPU');
  assert.deepEqual(action(),expected);
  assert.equal(calls,1);assert.equal(disposed,1);
});

test('calibration polls without blocking, detects timeouts and releases every fence',async()=>{
  const {probeComplete}=await import('../features/map/prometheus/duel-gpu.js');
  const fence={},states=[1,2,1,3];
  let deleted=0;
  const gl={TIMEOUT_EXPIRED:1,CONDITION_SATISFIED:2,
    fenceSync:()=>fence,flush(){},
    clientWaitSync(sync,flags,limit){
      assert.equal(sync,fence);assert.equal(flags,0);assert.equal(limit,0);
      return states.shift();
    },
    deleteSync(sync){assert.equal(sync,fence);deleted++;}
  };
  assert.equal(await probeComplete(gl,1000),true);
  assert.equal(await probeComplete(gl,0),false);
  await assert.rejects(probeComplete(gl,1000),/fence failed/);
  assert.equal(deleted,3);
});
