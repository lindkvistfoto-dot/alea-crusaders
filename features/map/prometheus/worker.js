// No game rows or player identifiers cross this boundary.
import {toll} from './toll.js';
import {preload} from './renderer.js';
import {widths} from './quality.js';

const model=preload();
self.onmessage=async({data})=>{
  try{
    const draw=await model;
    if(data.warm){
      const hand=data.warm.split('-')[0],rest={},samples=[];
      // A low-resolution opening frame lets the host replace both tokens
      // before its next paint, even if the outcome changes the equipment.
      for(const prop of ['shield','weapon','dual']){
        const kit=hand+'-'+prop;
        rest[kit]=Array.from({length:6},(_,i)=>
          draw('miss',0,i*Math.PI/3-Math.PI/2,kit,widths[0]).slice().buffer);
      }
      for(let i=0;i<3;i++){
        const start=performance.now();
        draw('parry',1.31,i*Math.PI/3,data.warm,widths[1]);
        samples.push(performance.now()-start);
      }
      const bell=toll();
      self.postMessage({kit:data.warm,size:widths[0],rest,samples,bell},[...Object.values(rest).flat(),bell.buffer]);
      return;
    }
    const start=performance.now();
    const pixels=draw(data.kind,data.t,data.angle,data.kit,data.width);
    const copy=data.buffer?.byteLength===pixels.byteLength?data.buffer:new ArrayBuffer(pixels.byteLength);
    new Uint32Array(copy).set(pixels);
    self.postMessage({...data,render:performance.now()-start,buffer:copy},[copy]);
  }catch{self.postMessage({failed:true});}
};
