// No game rows or player identifiers cross this boundary.
import {toll} from './toll.js';
import {KICK_FRAMES} from './coin.js';
import {preload,guardFrame} from './renderer.js';
import {widths} from './quality.js';

let model;
self.onmessage=async({data})=>{
  try{
    model??=preload(data.ceiling);
    const draw=await model;
    if(data.warm){
      const rest={},samples=[];
      // A low-resolution opening frame lets the host replace both tokens
      // before its next paint, even if the outcome changes the equipment.
      for(const kit of data.warm){
        rest[kit]=Array.from({length:6},(_,i)=>
          draw('miss',0,i*Math.PI/3-Math.PI/2,kit,widths[0]).slice().buffer);
      }
      if(data.ceiling!==widths[0])for(let i=0;i<3;i++){
        const start=performance.now();
        draw('parry',1.31,i*Math.PI/3,data.warm[0],widths[1]);
        samples.push(performance.now()-start);
      }
      const bell=toll();
      self.postMessage({size:widths[0],rest,samples,bell},[...Object.values(rest).flat(),bell.buffer]);
      return;
    }
    const start=performance.now();
    const pass=data.endPose?(data.incoming?'guard':'hero'):'both';
    const pixels=draw(data.kind,data.t,data.angle,data.kit,data.width,pass,
      data.secondary!==false,data.life,data.incoming,data.defense);
    const copy=data.buffer?.byteLength===pixels.byteLength?data.buffer:new ArrayBuffer(pixels.byteLength);
    new Uint32Array(copy).set(pixels);
    const render=performance.now()-start;
    // Prepare the very short settling motion during the drop. Bound its
    // cost on slow devices, and transfer only the crop, never the map.
    if(data.endPose){
      const size=Math.min(data.width,widths[1]);
      const frames=KICK_FRAMES.map(dt=>guardFrame(draw,data.t+dt,data.angle,data.kit,size,data.incoming));
      self.postMessage({...data,render,buffer:copy,frames},[copy,...frames]);
    }else self.postMessage({...data,render,buffer:copy},[copy]);
  }catch{self.postMessage({failed:true});}
};
