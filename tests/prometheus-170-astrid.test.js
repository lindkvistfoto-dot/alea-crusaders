import {readFileSync} from 'node:fs';
import {Worker as Thread} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {Container3D,GeometryAtlas} from '@pixi/3d';
import {loadAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {presets} from '../features/map/prometheus/quality.js';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {modelData} from '../features/map/prometheus/model-data.js';

const film=presets.film3d.pixi,lens={...presets.real3d.pixi,camera2:true},base=presets.base3d.pixi;
const meshes=a=>[...a.node.children.filter(m=>m.geometry),...a.shield.children];
beforeEach(()=>vi.stubGlobal('fetch',vi.fn(async url=>new Response(readFileSync(url)))));
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

// Transport only. Execute the browser worker module in a second thread.
const bridge=new URL('data:text/javascript,'+encodeURIComponent(`
  import {parentPort,workerData} from 'node:worker_threads';
  globalThis.self={postMessage:(data,transfer)=>parentPort.postMessage({data,count:transfer?.length},transfer)};
  await import(workerData);
  parentPort.on('message',data=>self.onmessage({data}));
`));

// Reference from DEV 4a2fc346. Compare topology after widening indices,
// including the original hit masks, vertex values and float32 bounds.
function digest(actor){
  const hash=createHash('sha256');
  for(const {geometry:g} of meshes(actor)){
    for(const key of Object.keys(g.attributes).sort())hash.update(g.attributes[key].buffer.data);
    hash.update(Uint32Array.from(g.indices));
    hash.update(JSON.stringify(g.bounds3D));
  }
  return hash.digest('hex');
}
it('shares one Film packet across both cameras while preserving poses, hits and the independent Bas tier',async()=>{
  const results=[];
  vi.stubGlobal('Worker',class{
    constructor(url){
      this.thread=new Thread(bridge,{workerData:url.href});
      this.thread.on('error',error=>this.onerror?.(error));
      this.thread.on('message',({data,count})=>{
        results.push(count);
        this.onmessage?.({data});
      });
    }
    postMessage(data,transfer){this.thread.postMessage(data,transfer);}
    terminate(){this.thread.terminate();}
  });
  const scene=new AbortController(),camera=new AbortController(),shared={lyraCommon:{}};
  const actors=[];
  try{
    const [a,b]=await Promise.all([loadAstrid86(film,scene.signal,shared),loadAstrid86(lens,camera.signal,{...shared})]);
    actors.push(a,b);
    expect(fetch).toHaveBeenCalledOnce();
    expect(results).toEqual([74]);
    expect(digest(a)).toBe('01db1d77ff907852d2b51baf3be02eea486008377fab987414a50ca16d18d537');
    const stores=new Set();
    for(const [i,m] of meshes(a).entries()){
      const other=meshes(b)[i];
      const g=m.geometry,h=other.geometry;
      expect(m.material===other.material||m.skeleton===other.skeleton||g===h).toBe(false);
      expect(g.indices===h.indices).toBe(true);
      stores.add(g.indices.buffer);
      for(const [key,attr] of Object.entries(g.attributes)){
        expect(attr.buffer===h.attributes[key].buffer).toBe(false);
        expect(attr.buffer.data===h.attributes[key].buffer.data).toBe(true);
        stores.add(attr.buffer.data.buffer);
      }
    }
    expect([...stores].reduce((n,b)=>n+b.byteLength,0)).toBe(16075248);
    const rest=b.palette.slice();
    a.react({t:1.26,incoming:true,kind:'parry',defense:'shield'});
    expect(b.palette).toEqual(rest);
    expect(a.palette).not.toEqual(rest);
    camera.abort();
    actors.pop().destroy();
    expect(meshes(a).every(m=>m.geometry.positions.length)).toBe(true);
    const low=await loadAstrid86(base,scene.signal,shared);
    actors.push(low);
    expect(results).toEqual([74,67]);
    expect(digest(low)).toBe('1cc1b5be5a6ea2e46a7ab2ffe5a142a030d201c4ee7763b842f85d423c4ecc72');
  }finally{scene.abort();camera.abort();actors.forEach(a=>a.destroy());}
},30000);

it('packs both index widths correctly into the WebGPU and WebGL atlases',async()=>{
  const scene=new AbortController(),actor=await loadAstrid86(film,scene.signal);
  try{
    const parts=meshes(actor).slice(0,3).map(m=>m.geometry);
    expect(parts.map(g=>g.indices.BYTES_PER_ELEMENT)).toEqual([2,4,2]);
    for(const rebaseIndices of [true,false]){
      const atlas=new GeometryAtlas({referenceGeometry:parts[0],rebaseIndices,
        initialVertexCapacity:110000,initialIndexCapacity:560000});
      try{
        for(const g of parts){
          const {baseVertex,firstIndex}=atlas.add(g);
          const packed=atlas.geometry.indexBuffer.data;
          expect(g.indices.every((n,i)=>packed[firstIndex+i]===n+(rebaseIndices?baseVertex:0))).toBe(true);
        }
      }finally{atlas.destroy();}
    }
  }finally{scene.abort();actor.destroy();}
},15000);

it.each(['timeout','error','invalid'])('falls back without another fetch after worker %s',async mode=>{
  const scene=new AbortController(),stop=vi.fn(),started=Promise.withResolvers();
  if(mode==='timeout')vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  vi.stubGlobal('Worker',class{
    postMessage(){
      started.resolve();
      if(mode==='error')this.onerror();
      if(mode==='invalid')this.onmessage({data:{}});
    }
    terminate(){stop();}
  });
  const pending=loadAstrid86(base,scene.signal);
  await started.promise;
  if(mode==='timeout')vi.advanceTimersByTime(3000);
  const a=await pending;
  try{
    expect(meshes(a)).toHaveLength(11);
    expect(fetch).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
  }finally{a.destroy();scene.abort();}
},15000);

it('releases each subscriber independently and retries after the last scene aborts',async()=>{
  const stop=vi.fn(),started=Promise.withResolvers();
  vi.stubGlobal('Worker',class{
    postMessage(){started.resolve(this.onmessage);}
    terminate(){stop();}
  });
  const board=new AbortController(),camera=new AbortController(),life=new AbortController(),shared={};
  const p=loadAstrid86(film,board.signal,shared,life.signal);
  const q=loadAstrid86(lens,camera.signal,shared);
  const stale=await started.promise;
  life.abort();
  await expect(p).rejects.toMatchObject({name:'AbortError'});
  expect(stop).not.toHaveBeenCalled();
  camera.abort();
  await expect(q).rejects.toMatchObject({name:'AbortError'});
  stale({data:null});
  expect(stop).toHaveBeenCalledOnce();
  vi.stubGlobal('Worker',undefined);
  const actor=await loadAstrid86(film,board.signal,shared);
  try{expect(fetch).toHaveBeenCalledTimes(2);}
  finally{board.abort();actor.destroy();}
},15000);

it('evicts failed shared reads and ends background work only when the last successful user closes',async()=>{
  const a=new AbortController(),b=new AbortController(),shared={};
  const read=vi.fn().mockImplementationOnce(()=>{throw Error('cold load');}).mockImplementation(owner=>owner);
  const load=scene=>modelData('packet',scene.signal,shared,undefined,read);
  const failures=await Promise.allSettled([load(a),load(b)]);
  expect(failures.map(r=>r.reason.message)).toEqual(['cold load','cold load']);
  const owner=await load(b);
  expect(await load(a)).toBe(owner);
  expect(read).toHaveBeenCalledTimes(2);
  a.abort();
  expect(owner.aborted).toBe(false);
  b.abort();
  expect(owner.aborted).toBe(true);
});

it('does not let a late failure evict a replacement packet',async()=>{
  const gate=Promise.withResolvers(),started=Promise.withResolvers(),a=new AbortController(),b=new AbortController();
  const read=vi.fn().mockImplementationOnce(()=>{started.resolve();return gate.promise;}).mockResolvedValue({});
  const shared={},load=s=>modelData('packet',s.signal,shared,undefined,read);
  const first=load(a);
  await started.promise;
  a.abort();
  await expect(first).rejects.toMatchObject({name:'AbortError'});
  const next=await load(b);
  gate.reject(Error('late failure'));
  await Promise.resolve();
  expect(await load(b)).toBe(next);
  expect(read).toHaveBeenCalledTimes(2);
  b.abort();
});

it('preserves both live cameras through camera swaps, with one geometry packet',async()=>{
  const live=new AbortController(),shared={lyraCommon:{}};
  const scene=p=>battleModels({root:new Container3D()},live.signal,p,undefined,shared);
  const a=scene(film),camera=()=>scene(lens);
  let b=camera();
  const draw=(cast,kit='right-dual')=>{
    const sample={drawn:0,triangles:0};
    cast.update([{id:'A',model:'astrid',kit,active:true,x:0,y:0,angle:0,kind:'miss',life:{time:1},t:.4}],{cx:0,cy:0,r:1,w:1888,h:1888,principals:1},sample);
    return sample;
  }
  try{
    await vi.waitUntil(()=>[draw(a),draw(b,'left-dual')].every(s=>s.triangles===377657),{timeout:10000});
    const p=a.figureActor('A'),q=b.figureActor('A');
    expect(p.node.children[0].geometry.positions===q.node.children[0].geometry.positions).toBe(true);
    expect(p.node.scale.x).toBe(1);
    expect(q.node.scale.x).toBe(-1);
    expect(fetch).toHaveBeenCalledOnce();
    b.destroy();
    expect(draw(a).triangles).toBe(377657);
    b=camera();
    await vi.waitUntil(()=>draw(b).triangles===377657,{timeout:10000});
    expect(fetch).toHaveBeenCalledOnce();
    expect(b.figureActor('A').node.children[0].geometry.positions===p.node.children[0].geometry.positions).toBe(true);
    a.destroy();
    expect(draw(b).triangles).toBe(377657);
  }finally{a.destroy();b.destroy();live.abort();}
},30000);
