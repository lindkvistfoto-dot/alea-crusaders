import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {afterEach,expect,it,vi} from 'vitest';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {presets} from '../features/map/prometheus/quality.js';
import {decodeGuard} from '../features/map/prometheus/guard-decode.js';
import {guardMax} from '../features/map/prometheus/guard-max.js';
import {overviewMesh} from '../features/map/prometheus/actor-reduce.js';

function packet(){
  const data=gunzipSync(readFileSync('features/map/prometheus/guard-04.bin'));
  const mask=gunzipSync(readFileSync('features/map/prometheus/guard-04-ao.bin'));
  return decodeGuard(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),mask);
}
const bytes=rig=>rig.parts.reduce((n,{data})=>n+data.joints.length+
  Object.values(data).reduce((sum,array)=>sum+array.byteLength,0),0); // includes the hit mask
const removed=[14254,-1,-1,-1,19083,-1,-1];
afterEach(()=>vi.unstubAllGlobals());

it('adds relief in the seven original draws and saves over 20% of static buffer bytes',()=>{
  const rig=packet(),max=guardMax(rig);
  expect(max.motion).toBe(rig.motion);
  expect(max.parts).toHaveLength(7);
  expect(max.triangles).toBeGreaterThan(rig.triangles);
  expect(max.triangles).toBeLessThan(rig.triangles*1.01);
  expect(bytes(max)).toBeLessThan(bytes(rig)*.8);
  for(const [i,{slot,surface,data}] of max.parts.entries()){
    const src=rig.parts[i].data;
    expect([slot,surface]).toEqual([rig.parts[i].slot,rig.parts[i].surface]);
    expect(data.indices).toBeInstanceOf(Uint16Array);
    expect(data.indices.byteLength%4).toBe(0);
    expect(data.indices.every(v=>v*3<data.positions.length)).toBe(true);
    expect(data.weights).toBeInstanceOf(Uint8Array);
    expect(data.weights.every((v,k)=>v===(k%4?0:255))).toBe(true);
    expect(data.normals.every(Number.isFinite)).toBe(true);
    expect(data.positions.every(Number.isFinite)).toBe(true);
    expect(data.positions.length).toBe(data.normals.length);
    expect(data.colors.length).toBe(data.joints.length);
    expect(data.weights.length*3).toBe(data.positions.length*4);
    for(const key of ['positions','normals','joints','colors']){
      expect(src[key].every((v,k)=>v===data[key][k])).toBe(true);
    }
    const attachments=new Set();
    for(let k=src.joints.length;k<data.joints.length;k+=4)attachments.add(data.joints[k]);
    const expected=[[6],[6,4],[],[14],[],[],[]][i];
    expect([...attachments]).toEqual(expected);
  }
  expect(rig.triangles).toBe(172020);
});

it('preserves every visible source face at all five field levels, including the skull and open cloth edges',()=>{
  const rig=packet(),max=guardMax(rig);
  function levels(data){
    const reduced=overviewMesh({...data,rigidJoints:data.joints,limits:[.023,.0145,.009,.006,.004]});
    return [data.indices,...reduced.map(indices=>indices||data.indices)];
  }
  for(const [i,{slot,data}] of max.parts.entries()){
    const src=rig.parts[i].data;
    const skip=removed[i]*3;
    if(skip>=0){
      const [a,b,c]=src.indices.subarray(skip,skip+3);
      expect(src.joints[b*4]).toBe(src.joints[a*4]);
      expect(src.joints[c*4]).toBe(src.joints[a*4]);
      expect(src.positions.subarray(b*3,b*3+3)).toEqual(src.positions.subarray(c*3,c*3+3));
    }
    const source=slot==='body'?levels(src):[src.indices];
    const current=slot==='body'?levels(data):[data.indices];
    for(const [level,faces] of source.entries()){
      const output=current[level];
      let next=0,skipped=0,match=true;
      for(let j=0;j<faces.length;j+=3){
        if(skip>=0&&faces[j]===src.indices[skip]&&faces[j+1]===src.indices[skip+1]&&faces[j+2]===src.indices[skip+2]){
          skipped++;continue;
        }
        if(output[next++]!==faces[j]||output[next++]!==faces[j+1]||output[next++]!==faces[j+2]){
          match=false;break;
        }
      }
      expect(match).toBe(true);
      expect(skipped).toBe(skip<0?0:1);
      expect(output.subarray(next).every(index=>index*3>=src.positions.length)).toBe(true);
    }
  }
});

it('retains the odd index buffer in 32 bits if a collapsed face gains depth or a different joint',()=>{
  const rig=packet();
  const bone=rig.parts[0].data,cloth=rig.parts[4].data;
  bone.positions[bone.indices[3*removed[0]+2]*3]+=.00001;
  cloth.joints[cloth.indices[3*removed[4]+2]*4]=28;
  const max=guardMax(rig);
  for(const i of [0,4]){
    const {indices}=max.parts[i].data;
    expect(indices).toBeInstanceOf(Uint32Array);
    expect(rig.parts[i].data.indices.every((v,k)=>indices[k]===v)).toBe(true);
  }
});

it.each([false,true])('attaches relief to the moving rig, equipment and hit masks with camera2=%s',async camera2=>{
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  const profile={...presets.max3d.pixi,camera2};
  const full=await guardFactory(undefined,profile);
  const old=await guardFactory(undefined,{...profile,guardMax:false});
  try{
    const a=full.create(),b=full.create(),reference=old.create();
    for(const [i,m] of a.node.children.entries()){
      const base=reference.node.children[i],g=m.geometry;
      expect(m.material.extraBits.some(bit=>bit.name.startsWith('guard163'))).toBe(true);
      expect(base.material.extraBits.some(bit=>bit.name.startsWith('guard163'))).toBe(false);
      expect(g).toBe(b.node.children[i].geometry);
      expect(g.attributes.aWeights.format).toBe('unorm8x4');
      const mask=g.attributes.aColor1.buffer.data,joints=g.attributes.aJoints.buffer.data;
      const zones=new Map();
      for(let k=base.geometry.positions.length/3*4;k<mask.length;k+=4)zones.set(joints[k],mask[k]);
      expect([...zones]).toEqual([[[6,1]],[[6,1],[4,2]],[],[[14,0]],[],[],[]][i]);
    }
    for(const p of [{kit:'left-weapon',incoming:true,t:1.28},{kit:'right-shield',kind:'parry',t:1.3},
      {kit:'right-same-dual',kind:'down',t:3.14}]){
      a.pose(p);reference.pose(p);
      expect(a.skeleton.inverseBindMatrices).toEqual(reference.skeleton.inverseBindMatrices);
      expect(a.node.children.map(m=>m.visible)).toEqual(reference.node.children.map(m=>m.visible));
    }
    expect(a.skeleton).not.toBe(b.skeleton);
    expect(b.visibleTriangles).toBe(b.triangles);
    expect(reference.triangles).toBe(172020);
  }finally{full.destroy();old.destroy();}
});
