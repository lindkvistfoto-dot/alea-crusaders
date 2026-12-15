// The worker receives only local animation settings and a reusable pixel buffer.
// Never send names, campaign data, combat rows or credentials here.
import {preload,SIZE} from './renderer.js';

const model=preload();
self.onmessage=async({data})=>{
  try{
    const draw=await model;
    if(data.warm){
      const hand=data.warm.split('-')[0],rest={};
      // Cache both defense choices for this hand. A new decision may arrive
      // before there is time to draw even the first frame of the clip.
      for(const prop of ['shield','weapon']){
        const kit=hand+'-'+prop;
        rest[kit]=Array.from({length:6},(_,i)=>
          draw('miss',0,i*Math.PI/3-Math.PI/2,kit).slice().buffer);
      }
      self.postMessage({kit:data.warm,size:SIZE,rest},Object.values(rest).flat());
      return;
    }
    const pixels=draw(data.kind,data.t,data.angle,data.kit);
    const copy=data.buffer||new ArrayBuffer(pixels.byteLength);
    new Uint32Array(copy).set(pixels);
    self.postMessage({...data,buffer:copy},[copy]);
  }catch{self.postMessage({failed:true});}
};
