import {buildSurfaces} from './ally-surface.js';

// Receives only a local asset's bind mesh. Transfer the resulting
// attributes once, then the main thread owns their entire lifetime.
self.onmessage=({data:{key,rig,film}})=>{
  const parts=buildSurfaces(key,rig,film);
  self.postMessage(parts,parts?.flatMap(part=>Object.values(part.data).map(array=>array.buffer))||[]);
};
