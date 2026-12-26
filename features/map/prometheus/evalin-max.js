import manifest from './evalin-max/manifest.json';
import {allySurfaces} from './max-stream.js';
import {buildSurfaces} from './ally-surface.js';

export async function evalinSurfaces(signal,sharedModel,rig){
  const body=await allySurfaces('evalin',manifest,signal,sharedModel);
  // The studio figure carries no spear. Only add the 42 weapon range,
  // driven by the original wrist and ballistic release in both cameras.
  return body.concat(buildSurfaces('evalin',rig,true,true));
}
