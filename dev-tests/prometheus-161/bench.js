import {shot} from './shot.js';
import {nextPair} from '../../features/map/prometheus/pair-clock.js';
import {timing,percentile} from '../prometheus-158/metrics.js';

const now=()=>performance.now();
export function summary(records,retries,hardware){
  const ends=records.map(r=>Math.max(...r.answers));
  if(!records.length||records.some(r=>Array.from(r.answers).some(t=>!Number.isFinite(t)||t<r.start)))throw Error('Saknad kvittens');
  const latencies=ends.map((t,i)=>t-records[i].start);
  const p95=percentile(latencies),both=timing(ends);
  const cameras=records[0].answers.map((_,i)=>timing(records.map(r=>r.answers[i])));
  const worst=records.slice(1).map((r,i)=>({at:r.t,ms:ends[i+1]-ends[i],from:records[i].t}))
    .sort((a,b)=>b.ms-a.ms).slice(0,8);
  return {cameras,both,p95,reserve:1000/60-p95,max:Math.max(...latencies),retries,worst,
    goal:hardware&&records.length>=360?cameras.every(c=>c.fps>=59.5&&!c.long)&&
      both.fps>=59.5&&!both.long&&!retries&&p95<=11&&Math.max(...latencies)<=50:null};
}

export async function run(options,signal,mount,status,save,trace,sequence=shot(options.scene)){
  const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
  const {profiles,pose,steps,duration=9000,prepare=[0]}=sequence,scenes=[],controller=new AbortController();
  const shared=profiles.length===2&&options.device==='shared';
  let lost=false;
  const settings={signal:controller.signal,backend:'webgpu',waitForAll:true,lost:()=>{lost=true;}};
  const cancel=()=>controller.abort();
  signal.addEventListener('abort',cancel,{once:true});
  const result={version:sequence.version??(trace?162:161),options,series:[]};
  const token={};
  let stages,drains,poseTime,gpu;
  function reset(){
    stages={};drains=new Set();gpu=scenes.map(()=>[]);
  }
  function mark(key,start){
    const t=now();
    if(key){
      const stat=stages[key]??={count:0,max:0,total:0};
      stat.count++;
      if(t-start>stat.max){stat.max=t-start;stat.at=poseTime;}
      stat.total+=t-start;
    }
    return t;
  }
  async function wait(empty=false,due=0){
    const start=now();
    for(;;){
      const tick=await new Promise(resolve=>requestAnimationFrame(resolve));
      signal.throwIfAborted();
      if(lost||document.hidden||now()-start>30000)throw Error('Fliken eller grafikkön är inte tillgänglig');
      if(!empty)trace?.pulse(tick);
      if(tick+.8<due)continue;
      if(scenes.every(s=>s.canDraw(undefined,empty?1:2)))return tick;
      if(!empty)trace?.blocked(scenes);
    }
  }
  async function settle(){
    await wait(true);
    await Promise.all([...drains].map(d=>d()));
  }
  function draw(t,record){
    poseTime=t;
    const frames=pose(t);
    let ok=true;
    for(const [i,{items,rect}] of frames.entries()){
      const scene=scenes[i];
      if(rect.room&&!scene.villageReady(rect.room,rect.scenery)){ok=false;continue;}
      const samples=gpu[i];
      const sample={receiveGPU:ms=>{samples.push(ms);if(record.gpu)record.gpu[i]=ms;},token,phase:'summon',mark,
        probe:trace?.probe,
        onComplete:at=>{record.answers[i]=at;}};
      if(record.begin)record.begin[i]=now();
      const ready=scene.draw(items,rect,sample);
      if(record.end)record.end[i]=now();
      if(record.triangles)record.triangles[i]=sample.triangles;
      if(record.begin)trace?.drawn?.(record,i,ready);
      if(sample.drain)drains.add(sample.drain);
      if(ready?.length!==items.length)ok=false;
      result.devices[i].size=[rect.w,rect.h];
    }
    return ok;
  }
  try{
    status('Startar WebGPU');
    const start=now();
    scenes.push(await createScene({...settings,profile:profiles[0],pairGPU:shared?'lab-shared':false}));
    signal.throwIfAborted();
    if(profiles[1])scenes.push(await (scenes[0].openCamera??createScene)({...settings,profile:profiles[1]}));
    if(shared&&!scenes[1].paired)throw Error('Kunde inte dela grafikenhet');
    result.devices=scenes.map(s=>({adapter:s.adapterLabel,software:s.software,paired:s.paired,sharedModules:s.sharedModules}));
    mount(scenes);
    reset();
    status(sequence.label??'Laddar Lyra och förbereder vyerna');
    for(const frame of prepare){
      let ready=false;
      while(!ready){
        if(now()-start>180000)throw Error('Förberedelsen tog för lång tid');
        await wait(true);
        ready=draw(frame,{answers:[]})&&!scenes.some(s=>s.pending158());
        if(ready&&options.prep==='warm'){
          if(sequence.quickPrep){
            // The functional check can upload several resources between
            // draws. Timed hardware tests keep the normal preparation.
            for(const s of scenes)while(s.warmFire(mark,true)){
              if(now()-start>180000)throw Error('Förberedelsen tog för lång tid');
              await wait(true);
            }
          }else for(const s of scenes)if(s.warmFire(mark,true))ready=false;
        }
      }
    }
    await settle();
    result.preparation={ms:now()-start,stages};
    for(let n=0;n<+options.rounds;n++){
      reset();
      status((sequence.title??'Framkallning')+' '+(n+1)+' av '+options.rounds);
      let retries=0,due=0;
      const records=[],start=now();
      trace?.reset();
      for(let j=0;j<steps;){
        if(now()-start>240000)throw Error('Kamerorna blev inte klara');
        const tick=await wait(false,due);
        due=nextPair(tick,due);
        const t=sequence.timeAt?.(j)??duration*j/steps;
        const row={t,start:now(),answers:new Array(scenes.length)};
        trace?.begin(row,tick);
        if(draw(t,row)){trace?.sent(row);records.push(row);j++;}
        else retries++;
      }
      await settle();
      const hardware=scenes.every(s=>!s.software&&s.adapterLabel);
      result.series.push({...summary(records,retries,hardware),stages,
        gpu:gpu.map(data=>({count:data.length,median:percentile(data,.5),p95:percentile(data)}))});
      trace?.finish(records,result.series.at(-1));
      save(result);
    }
  }finally{
    trace?.close();
    signal.removeEventListener('abort',cancel);
    controller.abort();
    for(const scene of scenes.reverse())scene.destroy();
  }
}
