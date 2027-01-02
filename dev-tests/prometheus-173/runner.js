import {extra177,proof177,extra178,proof178,trace177} from './warm177.js';
import {trace175} from './trace175.js';
import {turnPoses,turnSample,observeTurn,turnTrace} from './warm176.js';
import {cadence} from './plan.js';
import {createMeter} from './meter.js';
import {startClassic} from './baseline.js';

// There is exactly one owner of animation ticks, including in the legacy
// control. Stop outside the tick so the controller has finished scheduling.
export function drive(context,update){
  const {trial,signal}=context;
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    let finished=false,id,stop;
    function done(error){
      if(finished)return;
      finished=true;
      queueMicrotask(()=>{
        signal.removeEventListener('abort',cancel);
        try{stop?.();}catch(e){reject(e);return;}
        if(error)reject(error);else resolve();
      });
    }
    const cancel=()=>done(signal.reason);
    signal.addEventListener('abort',cancel,{once:true});
    function step(now){
      if(finished)return;
      try{return update(now,done);}catch(error){done(error);}
    }
    function tick(now){
      step(now);
      if(!finished)id=requestAnimationFrame(tick);
    }
    try{
      if(trial.classic)stop=startClassic({...context,step,fail:done});
      else{
        stop=()=>cancelAnimationFrame(id);
        id=requestAnimationFrame(tick);
      }
    }catch(error){done(error);}
  });
}

// Read both WebGPU surfaces synchronously, before the browser presents
// either texture. Never do this during a timed interval.
function capture({canvas}){
  const {width,height}=canvas;
  const copy=document.createElement('canvas');
  copy.width=width;copy.height=height;
  const ctx=copy.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(canvas,0,0);
  const bytes=ctx.getImageData(0,0,width,height).data;
  const pixels=new Uint32Array(bytes.buffer);
  if(!pixels.some(n=>n!==pixels[0]))throw Error('Referensbilden är tom. J avbröts.');
  return {width,height,pixels};
}
export function difference(first,current){
  if(first.length!==current.length)throw Error('Antalet kameror ändrades.');
  return current.map(({width,height,pixels},i)=>{
    const a=first[i];
    if(a.width!==width||a.height!==height)throw Error('Bildstorleken ändrades.');
    let changed=0;
    for(let j=0;j<pixels.length;j++)if(pixels[j]!==a.pixels[j])changed++;
    return {changed,total:pixels.length};
  });
}

export async function warm(context,preview=false){
  const {views,world,trial,reference}=context;
  const {stage}=trial;
  const hero=trial.study==='hero178',lens=hero||trial.study==='lens177';
  const warmup=!preview&&lens&&trial.focus?[1000,2586,4100,0]:!preview&&stage>='E'?[1000,7000,10000,12000,15400,17400,0]:[0];
  const turn=!preview&&(trial.study==='hybrid176'||lens)&&trial.prewarm===true?turnSample():null;
  const expanded=turn&&lens&&trial.expanded;
  if(expanded)turn.rehearsed=[];
  const extra=hero&&trial.prepare?extra178:extra177;
  const initial=turn?[...warmup,...(expanded?extra:turnPoses)]:warmup;
  // In 174 inspect a second replay, after asynchronous detail meshes and
  // camera backdrops from the initial sweep have settled.
  const replay=lens&&trial.pixels177?[...(hero?proof178:proof177),0]:warmup;
  const times=context.proof?[...initial,...replay]:initial;
  const rate=cadence();
  let start,index=0,sent=false,pixels,turnStart;
  views.reset();
  await drive(context,(now,end)=>{
    start??=now;
    if(now-start>180000)throw Error('Ett förberedande bildpar tog mer än tre minuter.');
    if(!rate(now)||!views.prepared()||!views.available())return;
    if(sent&&views.settled()){
      if(index===times.length)return end();
      start=now;sent=false;
    }
    if(!sent){
      const t=times[index];
      if(turn&&index===warmup.length)turnStart??=now;
      if(turn&&index===initial.length-1)turn.ms??=now-turnStart;
      if(t===0)views.reset();
      const data=views.draw(world.frame(t,stage),t);
      if(data.complete){
        if(turn&&index>=warmup.length&&index<initial.length-1){
          if(expanded)turn.rehearsed.push({t,principal:data.lensCast?.[0]?.id,ready:!!data.lensCast?.[0]?.shown,
            ...(hero?{near:data.lensCast?.filter(p=>p.background&&p.shown&&!p.distant).map(p=>p.id)}:{})});
          if(!expanded||turnPoses.includes(t))observeTurn(turn,t,data);
        }
        index++;sent=true;
        if(!preview&&index>initial.length)context.proof?.(t,views.scenes,data);
        if(!preview&&stage==='J'&&[1000,10000,15400].includes(t)){
          const shots=views.scenes.map(capture);
          if(reference[t]){
            const diff=difference(reference[t],shots);
            if(!pixels)pixels=diff;
            else diff.forEach(({changed,total},i)=>{
              pixels[i].changed+=changed;pixels[i].total+=total;
            });
            if(trial.key==='control')delete reference[t];
          }else reference[t]=shots;
        }
      }
      return data;
    }
  });
  return turn??pixels;
}

export async function measure(context,pixels){
  const {views,world,trial,config,ui,signal}=context;
  const {stage,dual}=trial;
  const duration=config.seconds*1000;
  let meter,start,last=-Infinity,finish,incomplete=0,scene={};
  const slots=cadence(),trace=trial.study==='hero178'?trace175(trace177(duration,true)):
    trial.study==='lens177'?trace175(trace177(duration)):
    trial.study==='hybrid176'?trace175(turnTrace(duration)):
    trial.study==='maxPair'?trace175():null;
  views.reset();
  await drive(context,(now,end)=>{
    if(!meter){
      start=now;
      meter=createMeter({start,duration,dual,hardware:views.hardware});
    }
    const t=now-start;
    if(t>=duration){
      finish=meter.finish(now);
      end();
      return;
    }
    const count=slots(now);
    if(!count)return;
    const pulse=meter.pulse(now,count);
    let data;
    const available=views.available();
    trace?.pulse(count,available);
    if(!available)pulse.blocked();
    else{
      const frame=world.frame(t,stage);
      data=views.draw(frame,t,pulse);
      if(!data.complete)incomplete++;
      else{
        trace?.pair(t,frame.event,data);
        if(stage>='I')ui.battle.show(frame,t);
        scene=data;
      }
    }
    if(now-last>=400){
      last=now;
      ui.progress(meter.read(now),duration);
    }
    return data;
  });
  const result=await finish;
  signal.throwIfAborted();
  if(incomplete&&result.verdict==='within')result.verdict='miss';
  const {triangles,sun,lensTriangles,lensSun}=scene;
  return {...trial,...result,incomplete,pixels,...(trace?{trace:trace.end(result.elapsed)}:{}),settings:JSON.stringify(config),
    adapter:views.board.adapterLabel,dimensions:views.scenes.map(({canvas:c})=>c.width+' × '+c.height),
    triangles,sun,lensTriangles,lensSun};
}

export function preview(context,controls){
  const {views,world,trial,ui}=context;
  const rate=cadence();
  let last;
  return drive(context,now=>{
    if(!rate(now))return;
    const dt=now-(last??now);
    last=now;
    if(controls.paused&&!controls.dirty)return;
    if(!controls.paused)controls.time+=dt;
    if(!views.available())return;
    const t=controls.time;
    const frame=world.frame(t,trial.stage,controls);
    const data=views.draw(frame,t,undefined,controls);
    if(data.complete){
      controls.dirty=false;
      controls.frame=frame;
      if(trial.stage>='I')ui.battle.show(frame,t);
      ui.event(frame);
    }
    return data;
  });
}
