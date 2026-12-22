import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {maxAssets,createMax} from '../features/map/prometheus/astrid-max.js';
import {unpackMaxMotion,unpackMaxSurface} from '../features/map/prometheus/max-mesh.js';
import {sceneModels} from '../features/map/prometheus/pixi-scene.js';
import {presets} from '../features/map/prometheus/quality.js';
import {center,poses,radius} from '../dev-tests/prometheus-89/trial.js';

const profile=presets.max3d.pixi;
const chunks=[...maxAssets.motion,...maxAssets.batches.flat(),...maxAssets.hair];
const read=url=>readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url);
afterEach(()=>vi.unstubAllGlobals());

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
  const cast=sceneModels({root},signal,profile);
  const rect={cx:center[0],cy:center[1],r:radius,cam:{mode:'fight'}};
  const items=ms=>poses(ms).map((p,i)=>i?p:{...p,id:'fight'});
  try{
    cast.update(poses(0),rect);
    await vi.waitFor(()=>expect(cast.update(items(0),rect)).toHaveLength(8),{timeout:120000});
    for(const ms of [0,800,1343,1500,2200,2950]){
      const sample={drawn:0,triangles:0};
      cast.update(items(ms),rect,sample);
      expect(sample.drawn).toBe(8);
      expect([10957810,10958110]).toContain(sample.triangles);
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
    expect(urls.map(url=>url.split('/').pop()).sort()).toEqual([...chunks].sort());
  }finally{cast.destroy();}
  expect(root.children).toHaveLength(0);
},135000);
