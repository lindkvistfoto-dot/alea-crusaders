import {afterEach,expect,it,vi} from 'vitest';
import {isDeepStrictEqual} from 'node:util';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeElement} from '../features/map/prometheus/element-data.js';
import {elementMantle,upperMantle} from '../features/map/prometheus/element-max.js';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';

const bytes=()=>Uint8Array.from(gunzipSync(readFileSync('features/map/prometheus/element-41.bin'))).buffer;
const local=()=>vi.stubGlobal('fetch',vi.fn(async url=>new Response(readFileSync(url))));
const meshes=actor=>actor.node.children.filter(c=>c.geometry);
const triangles=actor=>meshes(actor).reduce((n,c)=>n+c.geometry.indices.length/3,0);
afterEach(()=>vi.unstubAllGlobals());

it('builds solid fire volumes on the head, shoulders, forearms and foot of the real 112-joint rig',()=>{
  const {spec}=decodeElement(bytes());
  const full=elementMantle(spec.bones),upper=upperMantle(full);
  expect(full.count).toBeGreaterThan(upper.count);
  expect(upper.positions.buffer).toBe(full.positions.buffer);
  for(const g of [full,upper]){
    expect(g.indices.every(i=>i<g.count)).toBe(true);
    expect(g.positions.every(Number.isFinite)).toBe(true);
    expect(g.normals.every(Number.isFinite)).toBe(true);
    const used=new Set();
    for(let i=0;i<g.count;i++)used.add(spec.bones[g.joints[4*i]].key);
    expect(used).toEqual(new Set(['h','r','f0','f1',...(g===full?['base0']:[])]));
  }
});

it('transfers the full decoder result or just the mantle on a late MAX upgrade',async()=>{
  let model;
  const worker={postMessage:(data,transfer)=>{model=structuredClone(data,{transfer});}};
  vi.stubGlobal('self',worker);
  await import('../features/map/prometheus/element-worker.js');
  worker.onmessage({data:{bytes:bytes(),elementMax:true}});
  const {spec,mantle}=model;
  expect(model.indices.length).toBe(spec.num);
  worker.onmessage({data:{elementMax:true,bones:spec.bones}});
  expect(model.V).toBeUndefined();
  expect(isDeepStrictEqual(model.mantle,mantle)).toBe(true);
});

it('keeps three meshes and preserves every pose, eye expression and light cue within the old triangle budget',async()=>{
  local();
  const controller=new AbortController(),{signal}=controller;
  const old=await createAlly('fire',signal,{fireMax:true});
  const [map,lens]=await Promise.all([boardProfile('max3d'),{...presets.max3d.pixi,camera2:true}].map(p=>createAlly('fire',signal,p)));
  try{
    expect(fetch).toHaveBeenCalledOnce();
    expect([triangles(map),triangles(lens),triangles(old)]).toEqual([138512,153128,155048]);
    expect(triangles(map)).toBeLessThan(triangles(lens));
    expect(triangles(lens)).toBeLessThanOrEqual(triangles(old));
    for(const actor of [map,lens]){
      const parts=meshes(actor);
      expect(parts.map(m=>m.label)).toEqual(['Element163/form','Element163/mantle','Element163/wisps']);
      expect(parts[1].geometry.indices.length).toBeGreaterThan(meshes(old)[1].geometry.indices.length);
      expect(parts[0].skeleton).not.toBe(meshes(old)[0].skeleton);
      for(const {geometry:g} of parts){
        expect(g.indices).toBeInstanceOf(Uint16Array);
        expect(g.indices.every(i=>i*3<g.positions.length)).toBe(true);
      }
    }
    const [face,plume]=meshes(lens);
    expect(plume.geometry).not.toBe(meshes(map)[1].geometry);
    for(let clip=0;clip<8;clip++){
      const frame={clip,t:clip===7?3:1.04};
      const a={},b={};
      old.pose(frame,a);lens.pose(frame,b);
      expect(b.fire).toEqual(a.fire);
      expect(face.weights).toEqual(meshes(old)[0].weights);
      expect(isDeepStrictEqual(face.skeleton.inverseBindMatrices,meshes(old)[0].skeleton.inverseBindMatrices)).toBe(true);
    }
    for(const m of meshes(lens))expect(m.material.data.flameLife).toBeCloseTo(.003,5);
    expect(meshes(map)[1].material.data.flameLife).toBe(1);
  }finally{controller.abort();old.destroy();lens.destroy();map.destroy();}
});

it('prepares an independent upper mantle without ground shadows or a lit lamp in Lyra’s hands',async()=>{
  local();
  const controller=new AbortController();
  const mage=await createAlly('lyra',controller.signal,{elementMax:true});
  try{
    const preview=mage.prepareFire();
    await vi.waitUntil(()=>preview.figure,{timeout:3000});
    const node=preview.figure;
    expect(node.visible).toBe(false);
    const parts=meshes({node});
    expect(parts[1].label).toBe('Element163/mantle');
    expect(parts.every(p=>!p.castShadow)).toBe(true);
    expect(node.children.at(-1).visible).toBe(false);
    const wisps=parts[2].geometry.positions;
    expect(wisps.every((z,i)=>i%3!==2||z>.7)).toBe(true);
  }finally{controller.abort();mage.destroy();}
});
