import {refine} from './evalin-detail.js';
import levels from './evalin-136b/manifest.json';
import {shapeDuckLegs} from './evalin-anatomy.js';
import manifest from './evalin-max/manifest.json';
import {allySurfaces} from './max-stream.js';
import {buildSurfaces} from './ally-surface.js';

const shaped=new WeakSet();
const caches=new WeakMap();
function tierCache(shared,tier){
  if(!shared)return;
  if(!caches.has(shared))caches.set(shared,{});
  return caches.get(shared)[tier]??={};
}

export async function evalinSurfaces(signal,sharedModel,rig,tier){
  // Never deform a cached 134A surface or mix cached tiers.
  const body=tier?await allySurfaces('evalin',levels[tier]??manifest,signal,tierCache(sharedModel,tier),
    (url,options)=>fetch(levels[tier]?url.replace('/evalin-max/','/evalin-136b/'):url,options)):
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
