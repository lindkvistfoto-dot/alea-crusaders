import {readFileSync} from 'node:fs';
import {Worker as Thread} from 'node:worker_threads';
import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {graveData} from '../features/map/prometheus/grave-load.js';
import {graveModel,gravePacket} from '../features/map/prometheus/grave-model.js';
import {graveRig} from '../features/map/prometheus/grave-rig.js';
import {createGrave} from '../features/map/prometheus/pixi-grave.js';

const raw=()=>Uint8Array.from(gunzipSync(readFileSync('features/map/prometheus/gravgast-39.bin'))).buffer;
beforeEach(()=>vi.stubGlobal('fetch',vi.fn(async url=>new Response(readFileSync(url)))));
afterEach(()=>vi.unstubAllGlobals());

const bridge=new URL('data:text/javascript,'+encodeURIComponent(`
  import {parentPort,workerData} from 'node:worker_threads';
  globalThis.self={postMessage:(data,transfer)=>parentPort.postMessage(data,transfer)};
  await import(workerData);
  parentPort.on('message',data=>self.onmessage({data}));
`));

it('streams all battle tracks from a real module worker and preserves the full rig at fractional and end times',async()=>{
  const replies=[];
  let stops=0;
  vi.stubGlobal('Worker',class{
    constructor(url){
      this.thread=new Thread(bridge,{workerData:url.href});
      this.thread.on('error',error=>this.onerror?.(error));
      this.thread.on('message',data=>{
        replies.push(data.id);
        this.onmessage?.({data});
      });
    }
    postMessage(data){this.thread.postMessage(data);}
    terminate(){stops++;this.thread.terminate();}
  });
  const scene=new AbortController();
  try{
    const {spec,geometry,tracks}=await graveData(scene.signal);
    expect(tracks[0]).toBeInstanceOf(Float64Array);
    await vi.waitFor(()=>expect(stops).toBe(1),{timeout:6000});
    expect(replies).toEqual([0,6,14,8,9,10,11,12,13,15]);
    const reference=graveModel(raw());
    expect(reference.models.map(m=>m.faces.length/3)).toEqual([12703,35008,71879]);
    expect(isDeepStrictEqual(reference.models.at(-1).faces,geometry.indices)).toBe(true);
    expect(isDeepStrictEqual(geometry,gravePacket(raw()).geometry)).toBe(true);
    const rigs=[graveRig(spec,tracks),graveRig(spec,tracks)];
    for(const {id,len} of reference.rig.clips){
      for(const rig of rigs)if(replies.includes(id))expect(rig.prepare(id)===tracks[id]).toBe(true);
      for(let j=0;j<=10;j++){
        const t=len*j/10,params=j===2?{arms:.12,yaw:.03,gaze:.04}:{};
        const actual=rigs[j%2].pose(id,t,params),expected=reference.rig.pose(id,t,params);
        expect(isDeepStrictEqual(actual,expected),id+' @ '+t).toBe(true);
      }
    }
  }finally{scene.abort();}
},20000);

it('shares bind data and one local geometry per renderer without sharing a pose, material or destruction',async()=>{
  vi.stubGlobal('Worker',undefined);
  const a=new AbortController(),b=new AbortController(),signal=new AbortController().signal;
  const shared={lyraCommon:{}};
  const [first,second,lens]=await Promise.all([a,a,b].map(scene=>createGrave(signal,{...shared},scene.signal)));
  try{
    expect(fetch).toHaveBeenCalledTimes(1);
    const [x,y,z]=[first,second,lens].map(actor=>actor.node.children[0]);
    expect(x.geometry===y.geometry).toBe(true);
    expect(y.material===x.material).toBe(false);
    expect(z.geometry===x.geometry).toBe(false);
    expect(z.geometry.positions===y.geometry.positions).toBe(true);
    const release=vi.spyOn(x.geometry,'destroy');
    first.pose({kind:'rise',t:.95});
    const snapshot=x.skeleton.inverseBindMatrices.slice();
    second.pose({kind:'rise',t:1.55});
    expect(isDeepStrictEqual(x.skeleton.inverseBindMatrices,snapshot)).toBe(true);
    expect(isDeepStrictEqual(y.skeleton.inverseBindMatrices,snapshot)).toBe(false);
    first.destroy();
    expect(release).not.toHaveBeenCalled();
    second.destroy();
    expect(release).toHaveBeenCalledTimes(1);
    a.abort();
    lens.pose({kind:'rise',t:.95});
    expect(isDeepStrictEqual(z.skeleton.inverseBindMatrices,snapshot)).toBe(true);
    expect(z.geometry.indices.length).toBe(71879*3);
  }finally{
    first.destroy();second.destroy();lens.destroy();a.abort();b.abort();
  }
},15000);

it('recovers locally from a broken worker without refetching or omitting the chains',async()=>{
  const stop=vi.fn();
  vi.stubGlobal('Worker',class{
    postMessage(){this.onmessage({data:{id:0,track:new Float64Array(0)}});}
    terminate(){stop();}
  });
  const scene=new AbortController();
  try{
    const {spec,tracks}=await graveData(scene.signal);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    const left=graveRig(spec,tracks),right=graveRig(spec,tracks);
    left.pose(8,.3);
    expect(right.prepare(8)===tracks[8]).toBe(true);
    expect(right.pose(8,.4).world).toHaveLength(144);
  }finally{scene.abort();}
});

it('cancels the worker only after the last scene leaves, then allows a fresh load',async()=>{
  const busy=vi.fn(),stop=vi.fn();
  vi.stubGlobal('Worker',class{postMessage(){busy();}terminate(){stop();}});
  const a=new AbortController(),b=new AbortController(),shared={};
  const results=Promise.allSettled([a,b].map(c=>graveData(c.signal,shared)));
  await vi.waitFor(()=>expect(busy).toHaveBeenCalledTimes(1));
  a.abort();
  expect(stop).not.toHaveBeenCalled();
  b.abort();
  expect(stop).toHaveBeenCalledTimes(1);
  for(const item of await results)expect(item.reason.name).toBe('AbortError');
  vi.stubGlobal('Worker',undefined);
  const c=new AbortController();
  try{
    expect((await graveData(c.signal,shared)).geometry.indices.length).toBe(71879*3);
    expect(fetch).toHaveBeenCalledTimes(2);
  }finally{c.abort();}
});
