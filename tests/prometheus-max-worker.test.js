import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {gunzipSync,gzipSync} from 'node:zlib';
import {afterEach,expect,it,vi} from 'vitest';
import {createMax,maxAssets} from '../features/map/prometheus/astrid-max.js';
import {decodeHair} from '../features/map/prometheus/max-hair.js';
import {decodeMaxPart} from '../features/map/prometheus/max-decode.js';

afterEach(()=>vi.unstubAllGlobals());
function raw(name){
  const packed=readFileSync(new URL('../features/map/prometheus/astrid-max/'+name,import.meta.url));
  return Uint8Array.from(gunzipSync(packed)).buffer;
}

it('transfers the full strip, pads normals exactly once and shares duplicate layouts',async()=>{
  let result;
  vi.stubGlobal('self',{postMessage:(data,transfer)=>{result=structuredClone(data,{transfer});}});
  await import('../features/map/prometheus/max-decode-worker.js');
  const bytes=raw(maxAssets.hair[0]),reference=decodeHair(bytes);
  self.onmessage({data:{bytes,hair:true}});
  const strip=result.part;
  expect(isDeepStrictEqual(strip.positions,reference.positions)).toBe(true);
  expect(isDeepStrictEqual(strip.colors,reference.colors)).toBe(true);
  expect(isDeepStrictEqual(strip.indices,reference.indices)).toBe(true);
  expect(isDeepStrictEqual(strip.morphTargets,reference.morphTargets)).toBe(true);
  expect(strip.lengths.buffer.byteLength).toBe(strip.lengths.byteLength);
  const padded=new Int8Array(reference.normals.length/3*4);
  reference.normals.forEach((value,i)=>padded[i+Math.floor(i/3)]=value);
  expect(isDeepStrictEqual(strip.normals,padded)).toBe(true);
  self.onmessage({data:{bytes,hair:true}});
  expect(result.part.key).toBe(strip.key);
  expect(result.part.indices).toBeNull();
  self.onmessage({data:{bytes:new ArrayBuffer(16),hair:true}});
  expect(result.error).toMatch(/hair/);
});

it('does not retain the compressed wind controls via a short track view',()=>{
  const bytes=raw(maxAssets.hair.find(name=>name.startsWith('sway-')));
  const {motion}=decodeMaxPart(bytes,true,new Set());
  expect(motion.tracks.buffer).not.toBe(bytes);
  expect(motion.tracks.buffer.byteLength).toBe(motion.tracks.byteLength);
  expect(motion.weights.byteLength).toBe((bytes.byteLength-motion.tracks.byteLength-12)*2);
});

it.each(['blocked','abort'])('releases the decoder on %s and only rereads detached data on fallback',async mode=>{
  const stop=vi.fn(),controller=new AbortController();
  vi.stubGlobal('Worker',class{
    terminate=stop;
    postMessage(data,transfer){
      structuredClone(data,{transfer});
      if(mode==='abort')controller.abort();
      else this.onerror();
    }
  });
  const motion=gzipSync(new Uint8Array(193*76*12*4)),bad=gzipSync(new Uint8Array(7));
  const read=vi.fn(async path=>{
    if(path.endsWith(maxAssets.motion[0]))return new Response(motion);
    return new Response(maxAssets.batches.some(parts=>path.endsWith(parts[0]))?bad:null);
  });
  const task=createMax({},controller.signal,read);
  if(mode==='abort')await expect(task).rejects.toMatchObject({name:'AbortError'});
  else await expect(task).rejects.toThrow(/Astrid MAX/);
  expect(stop).toHaveBeenCalledOnce();
  expect(read.mock.calls.filter(([url])=>url.endsWith(maxAssets.batches[0][0]))).toHaveLength(mode==='abort'?1:2);
});
