import {portrait163} from './sequence.js';

async function render(backend,model,full,angle,reference,canvas,signal){
  const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
  const {profile,items,rect}=portrait163(model,full,angle,reference);
  const local=new AbortController();
  const cancel=()=>local.abort();
  let scene,lost=false;
  signal.throwIfAborted();
  signal.addEventListener('abort',cancel,{once:true});
  try{
    scene=await createScene({profile,backend,signal:local.signal,waitForAll:true,lost:()=>{lost=true;}});
    const until=performance.now()+60000;
    for(;;){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      signal.throwIfAborted();
      if(lost||performance.now()>until)throw Error('Kunde inte rita porträttet.');
      if(!scene.canDraw())continue;
      const sample={};
      const ready=scene.draw(items,rect,sample);
      if(!ready?.length)continue;
      // Copy immediately. The next display cycle may clear the GPU canvas.
      const ctx=canvas.getContext('2d');
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(scene.canvas,0,0);
      while(!scene.canDraw(undefined,1)){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        signal.throwIfAborted();
        if(lost||performance.now()>until)throw Error('Grafikkön svarar inte.');
      }
      return sample.triangles;
    }
  }finally{
    signal.removeEventListener('abort',cancel);
    local.abort();
    scene?.destroy();
  }
}

export async function proof(model,full,angle,plates,signal){
  for(const backend of ['webgpu','webgl']){
    const counts=[];
    try{
      for(const [i,canvas] of plates.entries()){
        counts.push(await render(backend,model,full,angle,i===0,canvas,signal));
      }
      return {counts,name:backend==='webgpu'?'WebGPU':'WebGL 2'};
    }catch(error){
      if(signal.aborted||backend==='webgl')throw error;
    }
  }
}
