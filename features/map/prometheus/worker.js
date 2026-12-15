// The only input to this thread is a local clip, angle and timestamp.
// Never send names, campaign data, combat rows or credentials here.
import {preload,SIZE} from './renderer.js';

preload().then(draw=>{
  // Cache a neutral frame for each bearing. Swap out the original artwork
  // synchronously, including the dead marker, before the next browser paint.
  const rest=Array.from({length:6},(_,i)=>draw('miss',0,i*Math.PI/3-Math.PI/2).slice().buffer);
  self.onmessage=({data})=>{
    const pixels=draw(data.kind,data.t,data.angle);
    const copy=data.buffer||new ArrayBuffer(pixels.byteLength);
    new Uint32Array(copy).set(pixels);
    self.postMessage({...data,buffer:copy},[copy]);
  };
  self.postMessage({size:SIZE,rest},rest);
}).catch(()=>self.postMessage({failed:true}));
