import {overviewMesh} from './actor-reduce.js';

self.onmessage=({data})=>{
  const indices=overviewMesh(data);
  const views=Array.isArray(indices)?indices:[indices];
  self.postMessage(indices,views.filter(Boolean).map(view=>view.buffer));
};
