import {guardMax} from './guard-max.js';
import {unpack} from './magic-data.js';
import {decodeGuard,STRIDE,FRAMES} from './guard-decode.js';

// Keep the input locally until the worker has finished. Even a worker
// blocked after startup can fall back without another fetch or a detached
// buffer. Only the newly decoded output transfers ownership.
function prepare(bytes,mask,signal,max){
  if(typeof Worker==='undefined')return null;
  let worker;
  try{
    worker=new Worker(new URL('./guard-decode-worker.js',import.meta.url),
      {type:'module',name:'PROMETHEUS • Skelettvakt 04'});
  }catch{return null;}
  return new Promise(resolve=>{
    function finish(rig){
      if(!worker)return;
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      worker.terminate();
      worker=null;
      resolve(rig);
    }
    const cancel=()=>finish(null);
    const timer=setTimeout(cancel,1500);
    signal.addEventListener('abort',cancel,{once:true});
    worker.onmessage=({data})=>finish(data?.motion?.length===STRIDE*FRAMES&&
      data.parts?.length===7&&data.triangles===172020?data:null);
    worker.onerror=worker.onmessageerror=cancel;
    try{worker.postMessage({bytes,mask,max});}catch{cancel();}
  });
}

async function load(live,enhanced,offload,max){
  const [bytes,ao]=await Promise.all([
    unpack(new URL('./guard-04.bin',import.meta.url),live),
    enhanced&&!live?.aborted?unpack(new URL('./guard-04-ao.bin',import.meta.url),live):null
  ]);
  live?.throwIfAborted();
  const mask=ao?new Uint8Array(ao):null;
  const rig=offload?await prepare(bytes,mask,live,max):null;
  live?.throwIfAborted();
  return rig??decodeGuard(bytes,mask,true);
}

// A principal and a near extra can request the same shaded rig at once.
// Share only their immutable arrays, never Pixi objects or poses. Bas uses
// the unshaded colours and therefore needs a separate packet.
const scenes=new WeakMap();
// Workers can pre-pack the foreground variant. If the first consumer was
// a distant extra, promotion still reuses its packet without a second fetch.
function variant(rig,max){
  if(!max)return rig;
  return rig.max??=guardMax(rig);
}
export async function guardData(signal,enhanced,scene,sharedModel,max=false){
  if(!scene)return variant(await load(signal,enhanced),max);
  signal?.throwIfAborted();
  scene.throwIfAborted();
  // MAX can own two independent GPU devices. Decode once per board but
  // keep Pixi buffers, transforms and equipment local to each renderer.
  const key=sharedModel??scene;
  let jobs=scenes.get(key);
  if(!jobs)scenes.set(key,jobs=new Map());
  let job=jobs.get(enhanced);
  if(!job){
    const owner=new AbortController();
    job={owner,users:new Set(),work:load(owner.signal,enhanced,true,max)};
    jobs.set(enhanced,job);
  }
  if(!job.users.has(scene)){
    job.users.add(scene);
    const release=()=>{
      signal?.removeEventListener('abort',release);
      scene.removeEventListener('abort',release);
      job.users.delete(scene);
      if(!job.users.size){
        if(jobs.get(enhanced)===job)jobs.delete(enhanced);
        job.owner.abort();
      }
    };
    signal?.addEventListener('abort',release,{once:true});
    scene.addEventListener('abort',release,{once:true});
    if(signal?.aborted||scene.aborted)release();
  }
  const rig=await job.work;
  signal?.throwIfAborted();
  scene.throwIfAborted();
  return variant(rig,max);
}
