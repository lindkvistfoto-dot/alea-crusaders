import {decodeMaxPart} from './max-decode.js';
export {stream,decoder,sequence,yieldToPage};

const yieldToPage=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0));

async function stream(names,signal,read,model='astrid'){
  const blocks=await Promise.all(names.map(async name=>{
    signal.throwIfAborted();
    const res=await read(`/features/map/prometheus/${model}-max/`+name,{signal});
    if(!res.ok)throw Error('Kunde inte läsa '+(model==='lyra'?'Lyra':model==='evalin'?'Evalin':'Astrid')+' MAX. '+name);
    return res.blob();
  }));
  signal.throwIfAborted();
  const raw=new Blob(blocks).stream().pipeThrough(new DecompressionStream('gzip'),{signal});
  return new Response(raw).arrayBuffer();
}

// Decode only one chunk at a time. Transfer the resulting attributes and
// keep all Pixi ownership on the rendering thread. A blocked module worker
// falls back locally, rereading only the transferred chunk if necessary.
function decoder(signal,read,model='astrid',curveLens=false){
  let worker;
  const layouts=new Set();
  function stop(){
    worker?.terminate();
    worker=null;
  }
  async function decode(bytes,names,hair){
    // Start on first use so even a script load error reaches our handler.
    if(worker===undefined&&typeof Worker!=='undefined'){
      try{worker=new Worker(new URL('./max-decode-worker.js',import.meta.url),{type:'module',name:'PROMETHEUS • MAX'});}
      catch{worker=null;}
    }
    if(worker){
      let abort;
      try{
        const result=await new Promise((resolve,reject)=>{
          abort=()=>reject(signal.reason);
          signal.addEventListener('abort',abort,{once:true});
          worker.onmessage=({data})=>resolve(data);
          worker.onmessageerror=worker.onerror=()=>resolve(null);
          try{worker.postMessage({bytes,hair,model,curveLens},[bytes]);}catch{resolve(null);}
        });
        if(result?.error)throw Error(result.error);
        if(result)return result.part;
      }finally{
        worker.onmessage=worker.onerror=worker.onmessageerror=null;
        signal.removeEventListener('abort',abort);
      }
      stop();
      signal.throwIfAborted();
      if(!bytes.byteLength)bytes=await stream(names,signal,read,model);
    }
    return decodeMaxPart(bytes,hair,layouts,model);
  }
  return {decode,stop};
}

// Decompress batches in order. With two reads in flight the network can
// prepare the next batch without expanding all hair in memory at once.
async function sequence(parts,signal,read,decode,hair,accept,model='astrid'){
  const fetchPart=names=>stream(names,signal,read,model).then(bytes=>({bytes}),error=>({error}));
  let next=fetchPart(parts[0]);
  for(let i=0;i<parts.length;i++){
    const {bytes,error}=await next;
    signal.throwIfAborted();
    if(error)throw error;
    if(i+1<parts.length)next=fetchPart(parts[i+1]);
    const part=await decode(bytes,parts[i],hair);
    signal.throwIfAborted();
    await accept(part);
    await yieldToPage();
  }
}

// When the board and second camera open together, decode each ally only
// once. A closed camera may cancel its own request, never the other view's.
// Keep the pending promise separate from the published geometry.
const loading=new WeakMap();
export async function allySurfaces(key,manifest,signal,sharedModel,read=fetch){
  signal.throwIfAborted();
  if(!sharedModel)return readAlly(key,manifest,signal,read);
  if(sharedModel[key])return sharedModel[key];
  if(!loading.has(sharedModel))loading.set(sharedModel,new Map());
  const pending=loading.get(sharedModel);
  const started=pending.get(key);
  if(started){
    let cancel;
    try{
      const data=await new Promise((resolve,reject)=>{
        cancel=()=>reject(signal.reason);
        signal.addEventListener('abort',cancel,{once:true});
        started.task.then(resolve,reject);
      });
      signal.throwIfAborted();
      return data;
    }catch(error){
      signal.throwIfAborted();
      if(!started.signal.aborted)throw error;
      return allySurfaces(key,manifest,signal,sharedModel,read);
    }finally{signal.removeEventListener('abort',cancel);}
  }
  const task=readAlly(key,manifest,signal,read);
  pending.set(key,{task,signal});
  try{
    const surfaces=await task;
    signal.throwIfAborted();
    sharedModel[key]=surfaces;
    return surfaces;
  }finally{pending.delete(key);}
}

async function readAlly(key,manifest,signal,read){
  const {decode,stop}=decoder(signal,read,key);
  const surfaces=[];
  try{
    await sequence(manifest.batches,signal,read,decode,false,part=>{
      for(const [name,data] of part)surfaces.push({name,data});
    },key);
    signal.throwIfAborted();
    return surfaces;
  }finally{stop();}
}
