import {overviewMesh} from './actor-reduce.js';

self.onmessage=({data})=>{
  const indices=overviewMesh(data);
  self.postMessage(indices,indices?[indices.buffer]:[]);
};
