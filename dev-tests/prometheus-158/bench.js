import {presets,boardProfile} from '../../features/map/prometheus/quality.js';
import {receipt,pairedResult} from './pairs.js';
import {nextPair} from '../../features/map/prometheus/pair-clock.js';
import {trial} from './trial.js';
import {timing,pixels,guardStats,percentile} from './metrics.js';
import {hairStats} from './hair.js';

const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const poses=[0,1800,3250,4680];

function capture(source){
  // Read into a dedicated surface before yielding the submitted frame.
  const canvas=document.createElement('canvas');
  canvas.width=source.width;canvas.height=source.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(source,0,0);
  return ctx.getImageData(0,0,canvas.width,canvas.height);
}

export async function compare({mode,width,length,backend,signal,status,mount,proof,plan='158'}){
  const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
  const pairs=[],baseline=[];
  let lost=false;
  async function pass(first){
    const pairGPU=plan==='shared'&&!first?'lab-shared':false;
    const before=plan==='158';
    const tag=before?(first?'Original':'158'):plan==='shared'?(first?'159 · separat':'159 · delad'):first?'158':'159';
    const version={reference158:before&&first,reference159:before||plan==='159'&&first};
    const profiles=[{...boardProfile('film3d'),...version},
      {...presets.max3d.pixi,camera2:true,...version}];
    const pose=trial(mode,width,profiles,!before),scenes=[],op=new AbortController();
    const abort=()=>op.abort();
    signal.addEventListener('abort',abort,{once:true});
    const options={signal:op.signal,backend,lost:()=>{lost=true;},waitForAll:true};
    function check(){
      signal.throwIfAborted();
      if(lost)throw Error('Grafikenheten kopplades från');
      if(document.hidden)throw Error('Mätningen avbröts när fliken doldes');
    }
    async function wait(empty=false,due=0){
      let pulse;
      const start=performance.now();
      do{
        pulse=await tick();
        check();
        if(performance.now()-start>60000)throw Error('Grafikkön svarar inte');
      }while(pulse+1<due||!scenes.every(s=>s.canDraw(undefined,empty?1:2)));
      return pulse;
    }
    function draw(time,samples){
      const frames=pose(time);
      let complete=true;
      for(let i=0;i<2;i++){
        const {rect,items}=frames[i],scene=scenes[i];
        if(rect.room&&scene.villageReady&&!scene.villageReady(rect.room,rect.scenery)){
          complete=false;continue;
        }
        const ready=scene.draw(items,rect,samples?.[i]);
        if(ready?.length!==items.length||!samples&&scene.pending158())complete=false;
      }
      return complete;
    }
    async function warm(time){
      const begin=performance.now();
      do{
        await wait();
        if(performance.now()-begin>120000)throw Error('Alla figurer blev inte klara');
      }while(!draw(time));
      await wait(true);
    }
    try{
      check();status(tag+' · Laddar kartan och närbilden');
      const board=await createScene({...options,profile:profiles[0],pairGPU});
      scenes.push(board);
      check();
      scenes.push(await (board.openCamera??createScene)({...options,profile:profiles[1]}));
      check();mount(scenes);
      if(pairGPU&&(!scenes[1].paired||!scenes[1].sharedModules))throw Error('Kamerorna kunde inte dela WebGPU-enhet och shadermoduler');
      const result={tag,mode,pixelRatio:globalThis.devicePixelRatio,shared:scenes[1].paired,sharedModules:scenes[1].sharedModules,backend:board.name,device:board.software?'Mjukvarurendering':board.adapterLabel,
        cameras:scenes.map(()=>({gpu:[],geometry:[],shadowFits:0,shadowRequests:0,shadowSizes:{}})),checks:[]};
      for(let j=0;j<poses.length;j++){
        status(tag+' · Bildjämförelse '+(j+1)+' av '+poses.length);
        const t=poses[j];
        await warm(t);
        if(!version.reference159&&backend==='webgpu'){
          const upcoming=pose(poses[(j+1)%poses.length])[1].items[0].model;
          scenes[1].prepareNext(upcoming,performance.now());
        }
        const samples=[{},{}];
        // Inspect just one posed model once per run. Keep this away from
        // all timed frames as it traverses millions of vertices.
        if(!j){
          samples[0].inspectActor=(actor,p,r)=>{
            if(p.model==='guard'&&!p.active&&!result.guard)result.guard=guardStats(actor,r);
          };
          samples[1].inspectActor=(actor,p,r)=>{
            if(p.model==='astrid')result.hair=hairStats(actor,r);
          };
        }
        if(!draw(t,samples))throw Error('Ofullständig kontrollbild');
        const frames=scenes.map(s=>capture(s.canvas));
        frames.forEach((f,i)=>{
          const s=samples[i],cam=result.cameras[i];
          cam.size=f.width+' × '+f.height;
          cam.geometry.push({actors:s.drawn,triangles:s.triangles-(s.culledTriangles||0)});
        });
        if(first)baseline.push(frames);
        else{
          const diff=frames.map((f,i)=>pixels(baseline[j][i].data,f.data));
          result.checks.push(diff);
          proof(j,baseline[j],frames,diff);
          baseline[j]=null;
        }
      }
      status(tag+' · Värmer båda kamerorna');
      await warm(0);
      // A quick diagnostic still covers all four cuts. Longer runs play
      // the same 6 s sequence in fixed 60 Hz simulation steps.
      const stamps=[],drains=[],token={},records=[];
      let due=0;
      const requests=result.cameras.map(cam=>({token,phase:'pair',receiveGPU:ms=>cam.gpu.push(ms)}));
      const count=length||8;
      status(tag+' · Mäter '+count+' bildpar med '+board.name);
      for(let i=0;i<count;i++){
        const pulse=await wait(false,due);
        if(!before)due=nextPair(pulse,due);
        const time=(i*(length?1000/60:750))%6000;
        // Repeat an incomplete pair at the same simulation time. Pay
        // for every wait and redraw, but credit only complete submissions.
        const began=performance.now();
        for(;;){
          const record=!before&&backend==='webgpu'?receipt(began):null;
          if(record)requests.forEach((s,j)=>{s.onComplete=record.finish(j);});
          if(draw(time,requests)){
            if(record)records.push(record);
            break;
          }
          result.retries=(result.retries||0)+1;
          if(performance.now()-began>60000)throw Error('En kamera saknar en färdig figur');
          await wait();
        }
        stamps.push(performance.now());
        if(!before)requests.forEach((s,j)=>{
          const c=result.cameras[j];
          if(s.sunFitReuse)c.shadowFits++;
          if(s.sunReuse)c.shadowRequests++;
          if(s.sunSize)c.shadowSizes[s.sunSize]=(c.shadowSizes[s.sunSize]||0)+1;
          if(s.sunTexelPx>0)c.lastTexelPx=s.sunTexelPx;
        });
      }
      await wait(true);
      for(const s of requests)if(s.drain)drains.push(s.drain());
      await Promise.all(drains);
      check();
      if(backend==='webgpu'){
        result.moduleCount=board.moduleCount()+(result.sharedModules?0:scenes[1].moduleCount());
      }
      result.timing=timing(stamps);
      if(records.length)result.completed=pairedResult(records,result.retries,scenes.every(s=>!s.software&&s.adapterLabel));
      for(const cam of result.cameras){
        cam.gpuMedian=percentile(cam.gpu,.5);cam.gpu95=percentile(cam.gpu);
      }
      pairs.push(result);
    }finally{
      signal.removeEventListener('abort',abort);op.abort();
      for(const scene of scenes.reverse())scene.destroy();
    }
  }
  await pass(true);
  await pass(false);
  return pairs;
}
