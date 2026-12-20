// No game rows or player identifiers cross this boundary.
import {loadGrave} from './grave-model.js';
import {toll} from './toll.js';
import {KICK_FRAMES} from './coin.js';
import {preload,guardFrame} from './renderer.js';
import {widths} from './quality.js';

import {astridSkin} from './map-skin.js';
let model,grave,slow=0;
async function prepare(size){
  const base=preload(size);
  if(size===widths[0])return base;
  // Bound the optional download. Only a warmed, responsive GPU gets
  // selected. A failed asset must never reject the normal duel preload.
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),1200);
  const optional=astridSkin(size,abort.signal).catch(()=>null);
  const [draw,skin]=await Promise.all([base,optional]);
  clearTimeout(timer);
  if(skin){
    draw.attachSkin(skin);
    draw('miss',0,0,'right-shield',widths[0]);
    const start=performance.now();
    draw('parry',1.31,0,'right-shield',widths[1]);
    if(performance.now()-start>35)draw.attachSkin(null);
  }
  return draw;
}
self.onmessage=async({data})=>{
  try{
    model??=prepare(data.ceiling);
    const draw=await model;
    if(data.warm){
      const rest={},samples=[];
      if(data.warm.some(k=>k.endsWith('-grave'))){
        grave??=loadGrave(data.ceiling);
        await grave;
      }
      // A low-resolution opening frame lets the host replace both tokens
      // before its next paint, even if the outcome changes the equipment.
      for(const kit of data.warm){
        // A triangle has several bearings and two reach distances. Use the
        // live pose directly rather than caching every combination.
        if(kit.endsWith('-grave')){rest[kit]=[];continue;}
        rest[kit]=Array.from({length:6},(_,i)=>
          draw('miss',0,i*Math.PI/3-Math.PI/2,kit,widths[0]).slice().buffer);
      }
      const probe=data.warm.find(k=>k.endsWith('-grave'))||data.warm[0];
      const scene=probe.endsWith('-grave')?{model:await grave,distance:2}:null;
      if(data.ceiling!==widths[0])for(let i=0;i<3;i++){
        const start=performance.now();
        draw('parry',1.31,i*Math.PI/3,probe,widths[1],'both',true,null,true,'shield',scene);
        samples.push(performance.now()-start);
      }
      const bell=toll();
      self.postMessage({size:widths[0],rest,samples,bell},[...Object.values(rest).flat(),bell.buffer]);
      return;
    }
    const start=performance.now();
    const scene=data.kit.endsWith('-grave')?{model:await grave,distance:data.distance,weak:data.weak}:null;
    const pass=data.endPose?(data.incoming?'guard':'hero'):'both';
    const pixels=draw(data.kind,data.t,data.angle,data.kit,data.width,pass,
      data.secondary!==false,data.life,data.incoming,data.defense,scene);
    const copy=data.buffer?.byteLength===pixels.byteLength?data.buffer:new ArrayBuffer(pixels.byteLength);
    new Uint32Array(copy).set(pixels);
    const render=performance.now()-start;
    data.backend=draw.backend;
    if(data.backend!=='CPU'){
      slow=render>40?slow+1:0;
      if(slow>=2)draw.attachSkin(null);
    }
    // Prepare the very short settling motion during the drop. Bound its
    // cost on slow devices, and transfer only the crop, never the map.
    if(data.endPose){
      const size=Math.min(data.width,widths[1]);
      // The banished Gravgast has already sunk below the floor.
      const frames=scene&&!data.incoming?[]:
        KICK_FRAMES.map(dt=>guardFrame(draw,data.t+dt,data.angle,data.kit,size,data.incoming,scene));
      self.postMessage({...data,render,buffer:copy,frames},[copy,...frames]);
    }else self.postMessage({...data,render,buffer:copy},[copy]);
  }catch{self.postMessage({failed:true});}
};
