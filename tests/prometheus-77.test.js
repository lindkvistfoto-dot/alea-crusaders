import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {rig} from '../features/map/prometheus/renderer.js';
import {decodeSkin} from '../features/map/prometheus/map-skin.js';

function asset(name){
  const data=gunzipSync(readFileSync('features/map/prometheus/'+name+'.bin'));
  return data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
}
test('Astrid 77 levels increase in detail, all with both arm chains and crown',()=>{
  let count=0;
  for(let i=0;i<3;i++){
    const {faces,vertices}=decodeSkin(asset('astrid-77-'+i),77,40);
    assert.ok(faces.length>count);
    count=faces.length;
    const joints=new Set();
    for(let j=12;j<vertices.length;j+=22){
      joints.add(vertices[j]);joints.add(vertices[j+1]);
    }
    for(const bone of [3,5,19,24,29,30,35,36])assert.ok(joints.has(bone));
  }
});
test('PSK1 rejects wrong revision, truncation, invalid joints and out-of-range indices',()=>{
  const data=asset('astrid-77-0');
  assert.throws(()=>decodeSkin(data,76,40));
  assert.throws(()=>decodeSkin(data.slice(0,-2),77,40));
  assert.throws(()=>decodeSkin(data,77,5));
  new DataView(data).setUint16(data.byteLength-2,65535,true);
  assert.throws(()=>decodeSkin(data,77,40));
});
test('skin follows LOD and handedness, never draws over guard-only crop',()=>{
  const draw=rig(asset('astrid-05')),calls=[];
  draw.attachSkin((pose,level,n,c,s,side)=>{
    calls.push([level,n,side]);
    return new Uint8Array(n*n*4);
  });
  for(const n of [560,368,256])draw('hit',1.3,0,'left-shield',n);
  draw('down',2,0,'left-shield',256,'guard');
  assert.deepEqual(calls,[[2,560,-1],[1,368,-1],[0,256,-1]]);
});
test('lost context uses complete original pixels in same frame and disables skin',()=>{
  const draw=rig(asset('astrid-05'));
  const strike=()=>draw('parry',1.31,1,'right-shield',368).slice();
  const expected=strike();
  let calls=0;
  draw.attachSkin(()=>{calls++;throw Error('lost');});
  assert.deepEqual(strike(),expected);
  assert.deepEqual(strike(),expected);
  assert.equal(calls,1);
  assert.equal(draw.backend,'CPU');
});
