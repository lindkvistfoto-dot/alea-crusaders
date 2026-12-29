import {unpack} from './magic-data.js';
import {decodeGuard,STRIDE,FRAMES} from './guard-decode.js';

// Keep the input locally until the worker has finished. Even a worker
// blocked after startup can fall back without another fetch or a detached
// buffer. Only the newly decoded output transfers ownership.
function prepare(bytes,mask,signal){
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
    try{worker.postMessage({bytes,mask});}catch{cancel();}
  });
}

async function load(signal,enhanced,scene){
  // A camera may close while the board carrying its upstream signal lives.
  const owner=scene&&new AbortController(),live=owner?.signal??signal;
  const cancel=event=>owner.abort(event.target.reason);
  if(owner){
    scene.addEventListener('abort',cancel,{once:true});
    signal?.addEventListener('abort',cancel,{once:true});
  }
  try{
    const bytes=await unpack(new URL('./guard-04.bin',import.meta.url),live);
    live?.throwIfAborted();
    const mask=enhanced?new Uint8Array(await unpack(new URL('./guard-04-ao.bin',import.meta.url),live)):null;
    live?.throwIfAborted();
    const rig=owner?await prepare(bytes,mask,live):null;
    live?.throwIfAborted();
    return rig??decodeGuard(bytes,mask);
  }finally{
    if(owner){
      scene.removeEventListener('abort',cancel);
      signal?.removeEventListener('abort',cancel);
    }
  }
}

// A principal and a near extra can request the same shaded rig at once.
// Share only their immutable arrays, never Pixi objects or poses. Bas uses
// the unshaded colours and therefore needs a separate packet.
const scenes=new WeakMap();
export function guardData(signal,enhanced,scene){
  if(!scene)return load(signal,enhanced);
  let jobs=scenes.get(scene);
  if(!jobs){
    scenes.set(scene,jobs=new Map());
    scene.addEventListener('abort',()=>scenes.delete(scene),{once:true});
  }
  if(!jobs.has(enhanced))jobs.set(enhanced,load(signal,enhanced,scene));
  return jobs.get(enhanced);
}
