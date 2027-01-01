import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {decodeElement} from '../features/map/prometheus/element-data.js';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';
import {failureFrame} from '../features/map/prometheus/fire-cast.js';
import {mageFrame} from '../features/map/prometheus/magic-events.js';

const parts=node=>node.children.filter(c=>c.geometry);
const count=node=>parts(node).reduce((n,m)=>n+m.geometry.indices.length/3,0);
const bytes=gunzipSync(readFileSync('features/map/prometheus/element-41.bin'));
const {spec,indices}=decodeElement(Uint8Array.from(bytes).buffer);
beforeEach(()=>vi.stubGlobal('fetch',async url=>new Response(readFileSync(url))));
afterEach(()=>vi.unstubAllGlobals());

it.each(['film3d','max3d'])('shares immutable %s data while protecting both renderers and every animation',async key=>{
  const ctrl=new AbortController();
  const map=await createAlly('fire',ctrl.signal,boardProfile(key));
  const camera={...presets[key==='max3d'?key:'real3d'].pixi,camera2:true};
  const lens=await createAlly('fire',ctrl.signal,camera);
  const a=parts(map.node),b=parts(lens.node);
  try{
    for(const i of [0,1]){
      expect(a[i].geometry===b[i].geometry).toBe(false);
      expect(a[i].geometry.indexBuffer===b[i].geometry.indexBuffer).toBe(false);
      expect(a[i].geometry.positions===b[i].geometry.positions).toBe(true);
      expect(a[i].geometry.indices===b[i].geometry.indices).toBe(true);
      expect(a[i].material===b[i].material).toBe(false);
      expect(a[i].skeleton===b[i].skeleton).toBe(false);
      const g=b[i].geometry;
      expect(g.indices).toBeInstanceOf(Uint16Array);
      expect(g.indices.byteLength%4).toBe(0);
      expect(g.indices.every(v=>v*3<g.positions.length)).toBe(true);
    }
    const cut=a[0].geometry.indices.length;
    expect(a[0].geometry.indices.every((v,i)=>indices[i]===v)).toBe(true);
    expect(indices.subarray(cut).every((v,i)=>v===a[1].geometry.indices[i]+spec.skin)).toBe(true);
    if(key==='max3d'){
      expect(count(map.node)).toBe(138512);
      expect(count(lens.node)).toBe(153128);
    }else expect(count(map.node)).toBe(112712);
    expect(a[0].weights).not.toBe(b[0].weights);
    const pose=b[0].skeleton.inverseBindMatrices.slice(),face=b[0].weights.slice();
    map.pose({clip:5,t:.71,breach:{t:.07,power:1,lethal:true,zone:'head'}});
    expect(b[0].skeleton.inverseBindMatrices).toEqual(pose);
    expect(b[0].weights).toEqual(face);
    expect(b[0].material.data.split166).toBe(0);
    map.destroy();
    const marker={};
    lens.pose({clip:3,t:1},marker);
    expect(marker.fire.strength).toBeGreaterThan(0);
    expect(b[0].geometry.positions.length).toBe(spec.skin*3);
  }finally{ctrl.abort();map.destroy();lens.destroy();}
});

it.each([false,true])('keeps every visible upper triangle and expression in Lyra’s hands, MAX=%s',async elementMax=>{
  const ctrl=new AbortController(),profile={elementMax,fireMax:true};
  const mage=await createAlly('lyra',ctrl.signal,profile);
  const full=await createAlly('fire',ctrl.signal,profile);
  try{
    const preview=mage.prepareFire();
    await vi.waitUntil(()=>preview.figure,{timeout:5000});
    const node=preview.figure,[face,upper,wisps]=parts(node);
    const [adult,whole]=parts(full.node);
    expect(count(node)).toBe(elementMax?85560:85688);
    expect(face.geometry.morphTargetCount).toBe(10);
    // Compare every authored XYZ displacement, including non-zero eyelid
    // and jaw positions. A matching count alone will not detect NaN data.
    for(const [t,[ids,deltas]] of Object.values(spec.morph).entries()){
      const expected=new Float32Array(spec.skin*3);
      for(let i=0;i<ids.length;i++){
        const [x,y,z]=deltas[i];
        expected.set([x*1e-6,y*1e-6,z*1e-6],ids[i]*3);
      }
      for(const mesh of [face,adult]){
        expect(isDeepStrictEqual(mesh.geometry._morphTargets[t].positions,expected)).toBe(true);
      }
    }
    expect(isDeepStrictEqual(face.geometry.positions,adult.geometry.positions)).toBe(true);
    expect(isDeepStrictEqual(face.geometry.indices,adult.geometry.indices)).toBe(true);
    const start=spec.ranges.find(([name])=>name==='Column')[1]-spec.skin;
    const end=spec.ranges.find(([name])=>name.startsWith('lock'))[1]-spec.skin;
    const g=upper.geometry,h=whole.geometry;
    // The full-size head, eyes, locks and MAX tongues use precisely the
    // same source attributes and triangle order after remapping.
    const original=i=>i<start?i:i+end-start;
    const ids=h.indices.filter(i=>i<start||i>=end);
    expect(g.indices.every((v,i)=>ids[i]===original(v))).toBe(true);
    expect(g.indices.every(v=>v*3<g.positions.length)).toBe(true);
    for(const [name,attr] of Object.entries(g.attributes)){
      const data=attr.buffer.data,reference=h.attributes[name].buffer.data;
      const stride=data.length/(g.positions.length/3);
      expect(data.every((v,i)=>v===reference[original(Math.floor(i/stride))*stride+i%stride])).toBe(true);
    }
    expect(wisps.geometry.positions.every((z,i)=>i%3!==2||z>.7)).toBe(true);
    expect(parts(node).every(m=>!m.castShadow)).toBe(true);
    const marker={};
    mage.pose(failureFrame('spirit',.32,false),marker);
    expect(node.visible).toBe(true);
    expect(node.rotation.x).toBeGreaterThan(0);
    expect(node.children.at(-1).visible).toBe(false);
    expect(marker.failure.every(Number.isFinite)).toBe(true);
    mage.pose(mageFrame(2150,0,{start:0,clip:'fire',kind:'spirit'}),marker);
    expect(node.rotation.x).toBe(0);
    expect(node.visible).toBe(true);
    expect(marker.failure).toBeUndefined();
    mage.pose({clip:'idle',t:0},marker);
    expect(node.visible).toBe(false);
  }finally{ctrl.abort();mage.destroy();full.destroy();}
});
