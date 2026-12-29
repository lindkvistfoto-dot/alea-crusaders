import {presets,boardProfile} from '../../features/map/prometheus/quality.js';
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

export async function compare({mode,width,length,backend,signal,status,mount,proof}){
  const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
  const pairs=[],baseline=[];
  let lost=false;
  async function pass(reference158){
    const tag=reference158?'Original':'158';
    const profiles=[{...boardProfile('film3d'),reference158},
      {...presets.max3d.pixi,camera2:true,reference158}];
    const pose=trial(mode,width,profiles),scenes=[],op=new AbortController();
    const abort=()=>op.abort();
    signal.addEventListener('abort',abort,{once:true});
    const options={signal:op.signal,backend,lost:()=>{lost=true;},waitForAll:true};
    function check(){
      signal.throwIfAborted();
      if(lost)throw Error('Grafikenheten kopplades från');
      if(document.hidden)throw Error('Mätningen avbröts när fliken doldes');
    }
    async function wait(empty=false){
      const start=performance.now();
      do{
        await tick();
        check();
        if(performance.now()-start>60000)throw Error('Grafikkön svarar inte');
      }while(!scenes.every(s=>s.canDraw(undefined,empty?1:2)));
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
      const board=await createScene({...options,profile:profiles[0]});
      scenes.push(board);
      check();
      scenes.push(await (board.openCamera??createScene)({...options,profile:profiles[1]}));
      check();mount(scenes);
      const result={tag,backend:board.name,device:board.software?'Mjukvarurendering':board.adapterLabel,
        cameras:scenes.map(()=>({gpu:[],geometry:[]})),checks:[]};
      for(let j=0;j<poses.length;j++){
        status(tag+' · Bildjämförelse '+(j+1)+' av '+poses.length);
        const t=poses[j];
        await warm(t);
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
        if(reference158)baseline.push(frames);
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
      const stamps=[],drains=[],token={};
      const requests=result.cameras.map(cam=>({token,phase:'pair',receiveGPU:ms=>cam.gpu.push(ms)}));
      const count=length||8;
      status(tag+' · Mäter '+count+' bildpar med '+board.name);
      for(let i=0;i<count;i++){
        await wait();
        const time=(i*(length?1000/60:750))%6000;
        // Repeat an incomplete pair at the same simulation time. Pay
        // for every wait and redraw, but credit only complete submissions.
        const began=performance.now();
        while(!draw(time,requests)){
          result.retries=(result.retries||0)+1;
          if(performance.now()-began>60000)throw Error('En kamera saknar en färdig figur');
          await wait();
        }
        stamps.push(performance.now());
      }
      await wait(true);
      for(const s of requests)if(s.drain)drains.push(s.drain());
      await Promise.all(drains);
      result.timing=timing(stamps);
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
