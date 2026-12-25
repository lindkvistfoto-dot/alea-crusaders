import manifest from './astrid-max/manifest.json';
import {astridRig} from './pixi-motion.js';
import {maxExpression} from './max-expression.js';
import {maxHair} from './max-hair.js';
import {unpackMaxMotion} from './max-mesh.js';
import {decodeMaxPart} from './max-decode.js';

// Vite already publishes the static features tree, including these
// content-addressed binaries. Only the explicit MAX mode imports this module.
export const maxAssets=manifest;
const path='/features/map/prometheus/astrid-max/';
const yieldToPage=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0));

async function stream(names,signal,read){
  const blocks=await Promise.all(names.map(async name=>{
    signal.throwIfAborted();
    const res=await read(path+name,{signal});
    if(!res.ok)throw Error('Kunde inte läsa Astrid MAX. '+name);
    return res.blob();
  }));
  signal.throwIfAborted();
  const raw=new Blob(blocks).stream().pipeThrough(new DecompressionStream('gzip'),{signal});
  return new Response(raw).arrayBuffer();
}

// Decode only one chunk at a time. Transfer the resulting attributes and
// keep all Pixi ownership on the rendering thread. A blocked module worker
// falls back locally, rereading only the transferred chunk if necessary.
function decoder(signal,read){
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
          try{worker.postMessage({bytes,hair},[bytes]);}catch{resolve(null);}
        });
        if(result?.error)throw Error(result.error);
        if(result)return result.part;
      }finally{
        worker.onmessage=worker.onerror=worker.onmessageerror=null;
        signal.removeEventListener('abort',abort);
      }
      stop();
      signal.throwIfAborted();
      if(!bytes.byteLength)bytes=await stream(names,signal,read);
    }
    return decodeMaxPart(bytes,hair,layouts);
  }
  return {decode,stop};
}

// Decompress batches in order. With two reads in flight the network can
// prepare the next batch without expanding all hair in memory at once.
async function sequence(parts,signal,read,decode,hair,accept){
  const fetchPart=names=>stream(names,signal,read).then(bytes=>({bytes}),error=>({error}));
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

// A MAX board hands its completed immutable model data to its own second
// camera. Never share a skeleton, shader state, Pixi buffer or GPU device.
export async function createMax(profile,signal,read=fetch,upload,sharedModel){
  const warm=sharedModel?.data;
  const motion=warm?.motion??unpackMaxMotion(await stream(manifest.motion,signal,read));
  signal.throwIfAborted();
  const {decode,stop}=decoder(signal,read);
  let actor;
  try{
    const groups=warm?.groups??[],strips=warm?.strips??[];
    if(!warm)await sequence(manifest.batches,signal,read,decode,false,part=>groups.push(...part));
    signal.throwIfAborted();
    let weights,source;
    actor=astridRig({motion,groups},profile,(frame,life,incoming)=>{
      source=frame;
      weights=maxExpression(frame,life,incoming);
      return weights;
    });
    await upload?.(actor.node);
    const hair=maxHair(actor.node,globalThis.matchMedia?.('(pointer: coarse)')?.matches===true);
    async function append(part){
      signal.throwIfAborted();
      const mesh=hair.append(part);
      if(mesh)await upload?.(mesh);
    }
    if(warm){
      for(const part of strips){
        await append(part);
        await yieldToPage();
      }
    }else{
      await sequence(manifest.hair.map(name=>[name]),signal,read,decode,true,part=>{
        if(sharedModel)strips.push(part);
        return append(part);
      });
    }
    signal.throwIfAborted();
    const sync=()=>hair.pose(actor.palette,weights,source);
    sync();
    if(sharedModel&&!warm)sharedModel.data={motion,groups,strips};
    return {...actor,detail:hair.detail,pose(frame){actor.pose(frame);sync();},react(p){actor.react(p);sync();}};
  }catch(error){
    actor?.destroy();
    throw error;
  }finally{stop();}
}
