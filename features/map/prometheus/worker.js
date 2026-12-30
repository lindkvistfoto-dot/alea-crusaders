// No game rows or player identifiers cross this boundary.
import {loadGrave} from './grave-model.js';
import {toll} from './toll.js';
import {KICK_FRAMES} from './coin.js';
import {preload,guardFrame} from './renderer.js';
import {widths} from './quality.js';
import {createDuelGPU} from './duel-gpu.js';

let model,grave,loading,gpu,gpuReason,started;
const status=()=>({gpuReady:!!gpu,gpuReason});

// Discard the first CPU frame, including cold JIT.
function calibrate(draw,kit,scene){
  const samples=[];
  for(let i=0;i<4;i++){
    const start=performance.now();
    const frame=draw('parry',1.31,i*Math.PI/3,kit,widths[1],'both',true,null,true,'shield',scene);
    frame.close?.();
    if(i)samples.push(performance.now()-start);
  }
  return samples;
}

async function prepareGPU(draw,ceiling,kit){
  const abort=new AbortController();
  const timer=setTimeout(()=>abort.abort(),15000);
  let candidate;
  gpuReason='loading';
  try{
    candidate=await createDuelGPU(ceiling,abort.signal);
    const samples=[];
    for(let i=0;i<4;i++){
      const start=performance.now();
      draw.attachGPU(candidate);
      const frame=draw('parry',1.31,i*Math.PI/3,kit,widths[1],'both',true,null,true,'shield');
      frame.close?.();
      if(draw.gpuFailed){
        gpuReason='gpu-frame';
        return [];
      }
      // Release the shared pose before yielding. The CPU may be animating
      // a live action while this model finishes loading in the background.
      draw.attachGPU(null);
      if(candidate.complete&&!await candidate.complete(i?180:1000)){
        candidate.dispose();
        gpuReason='gpu-slow';
        return [];
      }
      if(i)samples.push(performance.now()-start);
    }
    if(samples.filter(time=>time>40).length>=2){
      candidate.dispose();
      gpuReason='gpu-slow';
      return [];
    }
    gpu=candidate;
    gpuReason=null;
    return samples;
  }catch{
    try{candidate?.dispose();}catch{}
    gpuReason=abort.signal.aborted?'timeout':'gpu-load';
    return [];
  }finally{
    draw.attachGPU(null);
    clearTimeout(timer);
  }
}

async function warm(draw,{warm:kits,ceiling,warmSeq,shared}){
  const rest={},kit=kits.find(k=>!k.endsWith('-grave'));
  let samples=[];
  if(ceiling===widths[0])gpuReason='low';
  // The shared view already owns a detailed Astrid. Keep the CPU poses
  // available for special finishes without warming a second GPU and model.
  else if(kit&&!loading&&!shared){
    // A cold model download may outlive the warm-up. Keep the CPU route
    // usable, and let the next idle pose or *new* action take the GPU.
    loading=prepareGPU(draw,ceiling,kit);
    let timer;
    const timeout=new Promise(resolve=>{timer=setTimeout(resolve,1200);});
    const result=await Promise.race([loading,timeout]);
    clearTimeout(timer);
    if(result)samples=result;
    else loading.then(next=>self.postMessage({upgrade:true,...status(),samples:next}));
  }
  const buried=kits.find(k=>k.endsWith('-grave'));
  if(buried){
    grave??=loadGrave(ceiling);
    await grave;
  }
  draw.attachGPU(null);
  for(const name of kits){
    // GPU actions start on their actual first bitmap. Never flash an
    // older CPU model for a single frame while the GPU pair is on its way.
    if(gpu||name.endsWith('-grave')){rest[name]=[];continue;}
    rest[name]=Array.from({length:6},(_,i)=>
      draw('miss',0,i*Math.PI/3-Math.PI/2,name,widths[0]).slice().buffer);
  }
  if(!gpu&&ceiling!==widths[0]&&gpuReason!=='loading'){
    const scene=buried?{model:await grave,distance:2}:null;
    samples=calibrate(draw,buried||kit,scene);
  }
  const bell=toll();
  self.postMessage({warmSeq,size:widths[0],rest,samples,bell,...status()},[...Object.values(rest).flat(),bell.buffer]);
}

// A single transferable slot carries either an ImageBitmap or the original
// recyclable CPU buffer. Only CPU arrays alias the rig's scratch storage.
function transferable(frame,recycle){
  if(frame.close)return frame;
  const copy=recycle?.byteLength===frame.byteLength?recycle:new ArrayBuffer(frame.byteLength);
  new Uint32Array(copy).set(frame);
  return copy;
}

self.onmessage=async({data})=>{
  const transfers=[];
  try{
    model??=preload(data.ceiling);
    const draw=await model;
    if(data.warm){await warm(draw,data);return;}
    const start=performance.now();
    const scene=data.kit.endsWith('-grave')?{model:await grave,distance:data.distance,weak:data.weak}:null;
    if(!data.idle&&(!started||started.id!==data.id))started={id:data.id,useGPU:!!gpu};
    draw.attachGPU(!scene&&(data.idle||started.useGPU)?gpu:null);
    const pass=data.endPose?(data.incoming?'guard':'hero'):'both';
    const result=draw(data.kind,data.t,data.angle,data.kit,data.width,pass,
      data.secondary!==false,data.life,data.incoming,data.defense,scene,data.parryItem);
    const buffer=transferable(result,data.buffer);
    transfers.push(buffer);
    const render=performance.now()-start,backend=draw.backend;
    let frames;
    if(data.endPose){
      // A defeated figure settles under its seal. Keep GPU bitmaps intact
      // until drawImage crops them. The CPU route keeps its small crops.
      const size=Math.min(data.width,widths[1]);
      frames=[];
      if(!scene||data.incoming)for(const dt of KICK_FRAMES){
        const t=data.t+dt;
        let frame;
        if(!scene&&buffer.close&&!draw.gpuFailed){
          frame=draw('down',t,data.angle,data.kit,size,data.incoming?'hero':'guard',true,null,data.incoming);
        }
        // Context loss can happen partway through this sequence. A CPU
        // result from draw() is full-size, so use the established crop.
        if(!frame?.close)frame=guardFrame(draw,t,data.angle,data.kit,size,data.incoming,scene);
        transfers.push(frame);
        frames.push(frame);
      }
    }
    if(gpu&&draw.gpuFailed){gpu=null;gpuReason='gpu-frame';}
    self.postMessage({...data,render,backend,buffer,frames,...status()},transfers);
  }catch{
    for(const frame of transfers)frame.close?.();
    self.postMessage({failed:true,warmSeq:data.warmSeq});
  }
};
