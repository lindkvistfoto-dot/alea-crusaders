import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D,Geometry3D,getAttributeData} from '@pixi/3d';
import evalin from '../features/map/prometheus/evalin-max/manifest.json';
import lyra from '../features/map/prometheus/lyra-max/manifest.json';
import {maxAssets,createMax} from '../features/map/prometheus/astrid-max.js';
import {unpackMaxMotion,unpackMaxSurface} from '../features/map/prometheus/max-mesh.js';
import {sceneModels} from '../features/map/prometheus/pixi-scene.js';
import {presets} from '../features/map/prometheus/quality.js';
import {center,poses,radius} from '../dev-tests/prometheus-89/trial.js';

const profile=presets.max3d.pixi;
const chunks=[...maxAssets.motion,...maxAssets.batches.flat(),...maxAssets.hair];
const read=url=>readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url);
afterEach(()=>vi.unstubAllGlobals());

// Two faces in the same byte-plane layout as the MAX packer. Include a
// non-unit weight sum so fixed 1/65535 normalization would fail the test.
function surface(weights){
  const header=new TextEncoder().encode(JSON.stringify([[['skin',.6,0],3,6,6,[]]]));
  const normals=new Int16Array([32767,0,0,0,-32767,0,-123,321,32765]);
  const data=new Uint8Array(8+header.length+3*(12+6+3+4+8)+6);
  data.set([65,57,52,77]);
  new DataView(data.buffer).setUint32(4,header.length,true);
  data.set(header,8);
  let at=8+header.length;
  for(const a of [new Float32Array(9),normals,new Uint8Array(9),new Uint8Array(12),new Uint16Array(weights)]){
    const bytes=new Uint8Array(a.buffer),stride=bytes.length/3;
    for(let d=0;d<stride;d++)for(let i=d;i<bytes.length;i+=stride)data[at++]=bytes[i];
  }
  data.set([0,2,2,0,4,1],at);
  const [[,attributes]]=unpackMaxSurface(data.buffer);
  return {attributes,normals};
}

it('preserves the published normals and skin weights in compact MAX buffers',()=>{
  for(const rigid of [true,false]){
    const {attributes,normals}=surface([65535,0,0,0,25,0,0,0,1,rigid?0:2,0,0]);
    const g=new Geometry3D({...attributes,quantizeNormals:false,interleave:false,dynamic:true});
    try{
      expect(g.indices).toEqual(new Uint16Array([0,1,2,0,2,1]));
      expect(g.attributes.aNormal.format).toBe('snorm16x4');
      expect(getAttributeData(g,'aNormal',3)).toEqual(Float32Array.from(normals,n=>n/32767));
      expect(g.attributes.aWeights.format).toBe(rigid?'unorm8x4':'float32x4');
      expect(getAttributeData(g,'aWeights',4)).toEqual(new Float32Array([
        1,0,0,0,1,0,0,0,rigid?1:1/3,rigid?0:2/3,0,0
      ]));
    }finally{g.destroy(true);}
  }
  expect(()=>surface(new Uint16Array(12))).toThrow(/Astrid MAX/);
});

it('verifies every published MAX chunk and reports an incomplete model',async()=>{
  let total=0;
  for(const name of chunks){
    const bytes=read('/features/map/prometheus/astrid-max/'+name);
    total+=bytes.length;
    expect(name.endsWith('-'+createHash('sha256').update(bytes).digest('hex').slice(0,16)+'.bin')).toBe(true);
  }
  expect(total).toBe(maxAssets.bytes);
  expect(maxAssets.total).toBe(9792262);
  for(const unpack of [unpackMaxMotion,unpackMaxSurface])expect(()=>unpack(new ArrayBuffer(7))).toThrow(/Astrid MAX/);
  const controller=new AbortController();
  const fail=vi.fn(async()=>new Response(null,{status:404}));
  await expect(createMax(profile,controller.signal,fail)).rejects.toThrow(/Astrid MAX/);
  controller.abort();
  await expect(createMax(profile,controller.signal,fail)).rejects.toMatchObject({name:'AbortError'});
  expect(fail).toHaveBeenCalledTimes(1);
});

it('retains the full MAX model across pending and completed room handoffs in the eight-actor trial',async()=>{
  const urls=[];
  vi.stubGlobal('fetch',async url=>{
    if(typeof url==='string')urls.push(url);
    return new Response(read(url));
  });
  const root=new Container3D(),signal=new AbortController().signal;
  const sharedModel={};
  const cast=sceneModels({root},signal,profile,undefined,sharedModel);
  const rect={cx:center[0],cy:center[1],r:radius,cam:{mode:'fight'}};
  const items=ms=>poses(ms).map((p,i)=>i?p:{...p,id:'fight'});
  try{
    cast.update(poses(0),rect);
    await vi.waitFor(()=>expect(cast.update(items(0),rect)).toHaveLength(8),{timeout:120000});
    for(const ms of [0,800,1343,1500,2200,2950]){
      const sample={drawn:0,triangles:0};
      cast.update(items(ms),rect,sample);
      expect(sample.drawn).toBe(8);
      // This trial uses full-detail MAX, including four guards, the solid
      // mantle and all 126 wisps in the close-up topology.
      const guards=4*(172850-172020);
      const fire=6144+126*17*8*2;
      const base=10957810-160759+lyra.total-201417+evalin.total+guards+fire;
      expect([base,base+300]).toContain(sample.triangles);
    }
    const before=[...root.children];
    cast.update([],rect);
    expect(root.children).toHaveLength(0);
    const hero=[poses(0)[0]];
    await vi.waitFor(()=>expect(cast.update(hero,rect)).toHaveLength(1));
    expect(before.includes(root.children[0])).toBe(true);
    const sample={drawn:0,triangles:0};
    cast.update(hero,rect,sample);
    expect(sample).toEqual({drawn:1,triangles:maxAssets.total});
    // Both lenses see the entire mesh. A close-up can pose, mark and
    // release its copy without fetching the model or altering the board.
    const lens=new Container3D();
    const closeup=sceneModels({root:lens},signal,{...profile,camera2:true},undefined,sharedModel);
    try{
      closeup.warmAstrid();
      expect(lens.children).toHaveLength(0);
      const target=[{...hero[0],cameraZone:'right_arm',cameraGlow:.62,t:1.3,kind:'hit',incoming:true}];
      await vi.waitFor(()=>expect(closeup.update(target,rect)).toHaveLength(1),{timeout:15000});
      const second={drawn:0,triangles:0};
      closeup.update(target,rect,second);
      expect(second).toEqual(sample);
      const mesh=node=>node.children[0].children.find(m=>m.skeleton);
      const board=mesh(root),zoom=mesh(lens);
      expect(zoom.skeleton).not.toBe(board.skeleton);
      expect(zoom.material).not.toBe(board.material);
      const vertex=m=>m.geometry.attributes.aPosition.buffer;
      expect(vertex(zoom)).not.toBe(vertex(board));
      expect(vertex(zoom).data).toBe(vertex(board).data);
    }finally{closeup.destroy();}
    const again={drawn:0,triangles:0};
    cast.update(hero,rect,again);
    expect(again).toEqual(sample);
    expect(urls.map(url=>url.split('/').pop()).sort()).toEqual([...chunks,...lyra.batches.flat(),...evalin.batches.flat()].sort());
  }finally{cast.destroy();}
  expect(root.children).toHaveLength(0);
},135000);
