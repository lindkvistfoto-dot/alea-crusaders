import {modelData} from './model-data.js';
import {unpack} from './magic-data.js';
import {decodeAstrid86,STRIDE,FRAMES,layers} from './astrid-86-decode.js';

// Keep a local source for blocked workers, failed messages and timeouts.
// The worker returns its own arrays, never a renderer or a live pose.
function prepare(bytes,film,signal){
  if(typeof Worker==='undefined')return null;
  let worker;
  try{
    worker=new Worker(new URL('./astrid-86-worker.js',import.meta.url),
      {type:'module',name:'PROMETHEUS • Astrid 86'});
  }catch{return null;}
  return new Promise(resolve=>{
    function finish(packet){
      if(!worker)return;
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      worker.terminate();
      worker=null;
      resolve(packet);
    }
    const cancel=()=>finish(null);
    const timer=setTimeout(cancel,2500);
    signal.addEventListener('abort',cancel,{once:true});
    worker.onmessage=({data})=>finish(data?.motion?.length===STRIDE*FRAMES&&
      data.groups instanceof Map&&data.boxes instanceof Map&&
      Object.keys(layers).every(name=>data.groups.get(name)?.indices?.length&&data.boxes.has(name))?data:null);
    worker.onerror=worker.onmessageerror=cancel;
    try{worker.postMessage({bytes,film});}catch{cancel();}
  });
}

async function read(film,signal){
  const bytes=await unpack(film?new URL('./astrid-86-film.bin',import.meta.url):
    new URL('./astrid-86.bin',import.meta.url),signal);
  signal.throwIfAborted();
  const packet=await prepare(bytes,film,signal);
  signal.throwIfAborted();
  return packet??decodeAstrid86(bytes,film);
}

export function astridData(film,signal,sharedModel,scene){
  return modelData(film?'astrid-86-film':'astrid-86',signal,sharedModel,scene,owner=>read(film,owner));
}
