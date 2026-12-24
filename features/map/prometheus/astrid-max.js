import manifest from './astrid-max/manifest.json';
import {astridRig} from './pixi-motion.js';
import {maxExpression} from './max-expression.js';
import {maxHair} from './max-hair.js';
import {unpackMaxSurface,unpackMaxMotion} from './max-mesh.js';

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

// Decompress batches in order. With two reads in flight the network can
// prepare the next batch without expanding all hair in memory at once.
async function sequence(parts,signal,read,accept){
  const fetchPart=names=>stream(names,signal,read).then(bytes=>({bytes}),error=>({error}));
  let next=fetchPart(parts[0]);
  for(let i=0;i<parts.length;i++){
    const {bytes,error}=await next;
    signal.throwIfAborted();
    if(error)throw error;
    if(i+1<parts.length)next=fetchPart(parts[i+1]);
    accept(bytes);
    await yieldToPage();
  }
}

export async function createMax(profile,signal,read=fetch){
  const motion=unpackMaxMotion(await stream(manifest.motion,signal,read));
  const groups=[];
  await sequence(manifest.batches,signal,read,bytes=>groups.push(...unpackMaxSurface(bytes)));
  signal.throwIfAborted();
  let weights,source;
  const actor=astridRig({motion,groups},profile,(frame,life,incoming)=>{
    source=frame;
    weights=maxExpression(frame,life,incoming);
    return weights;
  });
  groups.length=0;
  try{
    const hair=maxHair(actor.node,globalThis.matchMedia?.('(pointer: coarse)')?.matches===true);
    await sequence(manifest.hair.map(name=>[name]),signal,read,bytes=>hair.add(bytes));
    signal.throwIfAborted();
    const sync=()=>hair.pose(actor.palette,weights,source);
    sync();
    return {...actor,detail:hair.detail,pose(frame){actor.pose(frame);sync();},react(p){actor.react(p);sync();}};
  }catch(error){
    actor.destroy();
    throw error;
  }
}
