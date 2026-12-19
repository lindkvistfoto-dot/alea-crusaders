// Fixed local commands only. No campaign identifiers, rows, images or tokens.
import {loadLyra} from './lyra-40.js';
import {loadFire} from './fire-41.js';
import {loadEvalin} from './evalin-42.js';
const loaders={lyra:loadLyra,fire:loadFire,evalin:loadEvalin};
const renderers=new Map();
self.onmessage=async({data})=>{
  const {serial,model}=data;
  try{
    if(!Object.hasOwn(loaders,model))throw Error('Unknown figure');
    if(!renderers.has(model))renderers.set(model,loaders[model]());
    const draw=await renderers.get(model);
    const marker={},start=performance.now(),image=draw(data,marker);
    self.postMessage({serial,image,palm:marker.palm,ms:performance.now()-start,timing:marker.timing},[image]);
  }catch{self.postMessage({serial,failed:true});}
};
