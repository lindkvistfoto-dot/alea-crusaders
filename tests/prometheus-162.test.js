import {expect,it,vi,afterEach} from 'vitest';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {decodeElement} from '../features/map/prometheus/element-data.js';
import {sharedRig} from '../features/map/prometheus/element-rig.js';
import {fireResources} from '../features/map/prometheus/summon-warmup.js';
import {describe as detail,recorder,phase} from '../dev-tests/prometheus-162/trace.js';
import {summary} from '../dev-tests/prometheus-161/bench.js';

afterEach(()=>vi.unstubAllGlobals());

it('keeps the original skinning, facial and lamp animation for all eight clips',()=>{
  const bytes=gunzipSync(readFileSync('features/map/prometheus/element-41.bin'));
  const {spec,V,indices}=decodeElement(Uint8Array.from(bytes).buffer);
  const ref=sharedRig(spec,V,indices),fast=sharedRig(spec,V,indices,true),other=sharedRig(spec,V,indices,true);
  expect(fast.vertex).toBeNull();
  const first=fast.pose(6,.5);
  expect(first.world).not.toBe(other.pose(6,.5).world);
  for(const {id,len} of ref.clips)for(const t of [0,.23,1.1,len*.71,len]){
    const a=ref.pose(id,t),b=fast.pose(id,t);
    expect(b.world).toBe(first.world);
    expect(b.q.t9.v).toEqual(a.q.t9.v);
    expect(b.expression).toEqual(a.expression);
    expect(fast.paletteAt(b)).toEqual(ref.paletteAt(a));
  }
});

it('packs morph geometry on its own device before staging buffers and skips foreign stores',()=>{
  const store={uploadDeltas:vi.fn(g=>{g._morphStore=store;})};
  const getGPUBuffer=vi.fn();
  const renderer={gpu:{device:{}},mesh3d:{morphStoreBuffer:store},buffer:{getGPUBuffer}};
  const geometry={dynamic:true,_morphTargets:[{}],buffers:[{data:new Float32Array(2)}]};
  const steps=fireResources({},renderer,{geometry});
  steps.next();
  expect(store.uploadDeltas).toHaveBeenCalledWith(geometry);
  expect(getGPUBuffer).not.toHaveBeenCalled();
  steps.next();
  expect(getGPUBuffer).toHaveBeenCalledOnce();
  geometry._morphStore={};
  Array.from(fireResources({},renderer,{geometry}));
  expect(store.uploadDeltas).toHaveBeenCalledOnce();
});

const row=(start,t)=>({t,start,tick:start-2,heap:null,begin:[start+1,start+2],end:[start+2,start+3],
  answers:[start+5,start+8],gpu:[3],blocked:[0,1]});
it('separates late completions from synchronous work, missing probes and overlapping tasks',()=>{
  const r=row(16,7283);
  r.answers[1]+=320;
  const details=detail(r,row(0,7267),[{entryType:'longtask',startTime:25,duration:55},{startTime:345,duration:90}]);
  expect(details).toMatchObject({gap:336,startGap:16,rafLag:2,phase:'Upplösning',heapDeltaMiB:null});
  expect(details.cameras[1]).toMatchObject({gpu:null,cpu:1,afterDraw:325,interval:336});
  expect(details.events).toHaveLength(1);
  expect([499,500,2500,5500,8500].map(phase)).toEqual(['Vila','Förberedelse','Framträdande','Upplösning','Återgång']);
});

it('keeps single-camera stalls even when the pair completes on time and disconnects observers',()=>{
  const disconnect=vi.fn();
  vi.stubGlobal('PerformanceObserver',class {
    static supportedEntryTypes=['longtask'];
    observe(){}
    takeRecords(){return [];}
    disconnect=disconnect;
  });
  const trace=recorder('all');
  trace.reset();
  const data=Array.from({length:540},(_,i)=>row(i*1000/60,i*1000/60));
  data[9].answers[0]=data[9].start+7;
  const report=summary(data,0,true);
  trace.finish(data,report);
  expect(report.goal).toBe(true);
  expect(report.trace.slowest[0].at).toBe(150);
  trace.close();
  expect(disconnect).toHaveBeenCalledOnce();
});
it('keeps the first latency, counts blocked attempts by device and leaves software unscored',()=>{
  const trace=recorder('off'),r=row(0,0);
  trace.reset();
  trace.blocked([{canDraw:()=>false},{canDraw:()=>true}]);
  trace.begin(r,0);
  r.begin=[1,2];r.end=[2,3];r.answers=[70,80];
  const data=[r,row(82,500)],report=summary(data,0,false);
  trace.finish(data,report);
  expect(report.trace.slowest[0]).toMatchObject({gap:null,latency:80});
  expect(report.trace.blocked).toEqual([1,1]);
  expect(report.goal).toBeNull();
  trace.close();
});

it('records independent event-loop delivery and the longest pulse gap while a queue is busy',async()=>{
  const trace=recorder('sample'),r=row(0,0);
  trace.reset();
  try{
    trace.pulse(0);trace.pulse(16);trace.pulse(116);
    trace.begin(r,116);
    r.end=[performance.now()];
    trace.sent(r);
    await vi.waitFor(()=>expect(r.returned).toBeGreaterThanOrEqual(r.end[0]));
    expect(r.pulseGap).toBe(100);
    const next={};
    trace.pulse(132);trace.begin(next,132);
    expect(next.pulseGap).toBe(16);
  }finally{trace.close();}
});
