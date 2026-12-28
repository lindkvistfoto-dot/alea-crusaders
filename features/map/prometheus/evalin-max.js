import {refine} from './evalin-detail.js';
import levels from './evalin-136b/manifest.json';
import {shapeDuckLegs} from './evalin-anatomy.js';
import manifest from './evalin-max/manifest.json';
import {allySurfaces} from './max-stream.js';
import {buildSurfaces} from './ally-surface.js';

const shaped=new WeakSet();
const caches=new WeakMap();
// The three exports have the same skeleton, material IDs and grip morph.
// Keep face and hand surfaces at the chosen tier. Select cheaper plumage
// and clothing before fetching any bytes, never by dropping loaded meshes.
const closeParts=new Set(['beak','eyes','eyelids','grip','scales']);
function tactical(foreground,body){
  return {batches:foreground.batches.map(batch=>{
    const name=batch[0].replace(/^real-/,'').split('-')[0];
    if(closeParts.has(name))return batch;
    return body.batches.find(parts=>parts[0].includes('-'+name+'-'))??batch;
  })};
}
const plans={...levels,max:manifest,boardMax:tactical(manifest,levels.real),boardReal:tactical(levels.real,levels.bas)};
function tierCache(shared,tier){
  if(!shared)return;
  if(!caches.has(shared))caches.set(shared,{});
  return caches.get(shared)[tier]??={};
}

export async function evalinSurfaces(signal,sharedModel,rig,tier){
  // Never deform a cached 134A surface or mix cached tiers.
  const body=tier?await allySurfaces('evalin',plans[tier]??manifest,signal,tierCache(sharedModel,tier),
    (url,options)=>fetch(url.replace(/\/evalin-max\/(?=(?:real|bas)-)/,'/evalin-136b/'),options)):
    await allySurfaces('evalin',manifest,signal,sharedModel);
  if(tier&&!shaped.has(body)){
    for(const {data} of body)shapeDuckLegs(data);
    refine(body);
    shaped.add(body);
  }
  // The studio figure carries no spear. Only add the 42 weapon range,
  // driven by the original wrist and ballistic release in both cameras.
  return body.concat(buildSurfaces('evalin',rig,true,true));
}
