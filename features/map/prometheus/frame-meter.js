import {frameGaps,missedFrames,stageNames} from './frame-gaps.js';
import {battleCadence} from './battle-cadence.js';
import {textureTrace} from './texture-trace.js';

// One local, opt-in measurement. No actor, row, session or campaign data.
const LIMIT=300,SCENE_LIMIT=7200,WARMUP=2000;
const modelsInBattle=['astrid','lyra','evalin','grave','guard','fire'];

// Never combine per-model maxima from different frames or retain actor
// metadata. Repeated guards, for example, contribute to a single bucket.
function modelPeak(sample){
  const models=sample.models;
  if(!models||!(sample.triangles>0))return;
  const rows=[];
  let total=0;
  for(const key of ['main','background']){
    for(const model of modelsInBattle){
      const triangles=models[key]?.[model];
      if(!Number.isSafeInteger(triangles)||triangles<=0)continue;
      total+=triangles;
      rows.push({model,triangles,background:key==='background'});
    }
  }
  if(total===sample.triangles)return rows.sort((a,b)=>b.triangles-a.triangles);
}
function series(limit=LIMIT,tail=false){
  const values=new Float64Array(limit);
  let count=0;
  return {
    add(ms){
      if(Number.isFinite(ms)&&ms>=0)values[count++%limit]=ms;
    },
    read(){
      if(!count)return null;
      const v=values.slice(0,Math.min(count,limit)).sort();
      const rank=k=>v[Math.ceil(v.length*k)-1];
      return {count,samples:v.length,median:rank(.5),p95:rank(.95),...(tail?{p99:rank(.99)}:{}),max:v[v.length-1]};
    }
  };
}

// A 60-second run at 60 fps fits in the local percentile window. FPS and
// the number of long intervals always cover all accepted samples.
function intervals(goal){
  const interval=series(SCENE_LIMIT,true);
  let frames=0,elapsed=0,over50=0,short=0,missed=0,longest=0;
  return {
    add(dt){
      frames++;
      if(dt>0){
        interval.add(dt);elapsed+=dt;
        const lost=missedFrames(dt,goal);
        missed+=lost;
        longest=Math.max(longest,dt);
        if(dt>50)over50++;else if(lost)short++;
      }
    },
    read(){
      const steps=interval.read();
      return {frames,interval:steps,fps:elapsed>0?1000*steps.count/elapsed:null,over50,missed,short,longest};
    }
  };
}

function shadowPasses(){
  let sun,fire;
  return {
    add(ms,layer){
      if(!(ms>0&&Number.isFinite(ms)))return;
      if(layer===0)(sun??=series(SCENE_LIMIT)).add(ms);
      if(layer===1)(fire??=series(SCENE_LIMIT)).add(ms);
    },
    read:()=>({...(sun?{sunPass:sun.read()}:{}),...(fire?{firePass:fire.read()}:{})})
  };
}
function span(goal){
  const times=intervals(goal),cpu=series(SCENE_LIMIT),gpu=series(SCENE_LIMIT);
  let gpuRefresh,gpuReuse;
  const shadows=shadowPasses();
  return {
    shadow:shadows.add,
    accept(ms,dt){times.add(dt);cpu.add(ms);},
    gpu(ms,reuse){
      gpu.add(ms);
      if(reuse===true)(gpuReuse??=series(SCENE_LIMIT)).add(ms);
      if(reuse===false)(gpuRefresh??=series(SCENE_LIMIT)).add(ms);
    },
    read(){
      return {...times.read(),cpu:cpu.read(),gpu:gpu.read(),...shadows.read(),
        ...(gpuRefresh||gpuReuse?{gpuRefresh:gpuRefresh?.read()??null,gpuReuse:gpuReuse?.read()??null}:{})};
    }
  };
}

// The same visual clock survives an SVG replacement and a route extension.
// Match that clock across views without holding it, a token or an actor ID.
// Different guards can contribute to one row, never to the same interval.
function walkLog(){
  const routes=new WeakMap(),tags=new WeakMap(),rows=new Map(),last={};
  function tag(sample,ready){
    let subject;
    for(const {travel,model,background,shown} of ready){
      if(!shown||background||!travel?.legs?.length||!modelsInBattle.includes(model))continue;
      const elapsed=travel.visualClock?.elapsed??(sample.now-travel.start);
      if(!(elapsed>=0&&elapsed<travel.duration))continue;
      // Avoid guessing which walker the other camera follows.
      if(subject)return;
      const clock=travel.visualClock??travel;
      let route=routes.get(clock);
      if(route?.model!==model){route={model};routes.set(clock,route);}
      subject=route;
    }
    if(subject)tags.set(sample,subject);
  }
  function add(view,route,goal,now,hardware){
    const previous=last[view];
    if(previous&&now<=previous.now)return;
    const key=view+'/'+route.model+'/'+goal;
    let row=rows.get(key);
    if(!row){
      row={model:route.model,view,goal,times:intervals(goal)};
      rows.set(key,row);
    }
    const same=previous?.route===route&&previous.goal===goal&&previous.hardware===hardware;
    row.times.add(same?now-previous.now:0);
    last[view]={route,goal,now,hardware};
  }
  function separate(view){
    last.pair=undefined;
    if(view)last[view]=undefined;
    else last.map=last.camera=undefined;
  }
  function submit(view,sample,hardware,paired){
    const now=sample.now,walk=tags.get(sample),lens=view==='camera',goal=lens?sample.rate:sample.fps;
    if(!walk||!Number.isFinite(now)||lens&&!sample.motion||goal!==30&&goal!==60)return separate(view);
    add(view,walk,goal,now,hardware);
    if(last.pair?.route!==walk||goal!==60||!hardware)last.pair=undefined;
    const other=last[lens?'map':'camera'];
    // A missing submission on either side keeps the next interval long.
    // Reuse the existing WebGPU receipt match, including same-pulse retries.
    if(paired&&hardware&&goal===60&&other?.route===walk&&other.now===now&&other.goal===60&&other.hardware){
      add('pair',walk,60,now,true);
    }
  }
  return {tag,submit,separate,read:()=>Array.from(rows.values(),({times,...key})=>({...key,...times.read()}))};
}

// A renderer change, a paused animation or a different clip starts a new
// interval chain. A fallback never borrows a previous layer's backend.
function presentationLog(origin){
  const groups=new Map(),origins=new Map(),drains=new Set(),gaps=frameGaps(origin);
  let last,receiving=true;
  function accept(sample,backend,width,height,actors,ms){
    const {now,phase,fps,id}=sample;
    const key=[backend,phase,fps,sample.camera].join('/');
    if(!origins.has(backend))origins.set(backend,now);
    if(!groups.has(key))groups.set(key,{
      backend,phase,goal:fps,all:span(fps),steady:span(fps),method:null,attempts:0
    });
    const row=groups.get(key);
    Object.assign(row,{width,height,actors});
    if(sample.models&&sample.triangles>(row.peakTriangles??0)){
      row.peakTriangles=sample.triangles;
      row.modelsAtPeak=modelPeak(sample);
    }
    if(sample.camera)Object.assign(row,{camera:sample.camera,software:sample.software,
      triangles:sample.triangles,drawn:sample.drawn});
    // A shadow-only proxy is not part of the colour geometry. Track
    // skipped shadow submissions separately; never infer GPU time.
    if(sample.adapterLabel)row.adapterLabel=sample.adapterLabel;
    if(sample.sunSize){
      row.sunSize=sample.sunSize;
      row.sunReuse=(row.sunReuse||0)+(sample.sunReuse?1:0);
    }
    if(sample.board151)row.board151=true;
    if(sample.culledShadowTriangles>0){
      row.shadowSkippedFrames=(row.shadowSkippedFrames||0)+1;
      row.totalCulledShadowTriangles=(row.totalCulledShadowTriangles||0)+sample.culledShadowTriangles;
    }
    if(sample.culledActors>0&&sample.culledTriangles>0){
      row.culledFrames=(row.culledFrames||0)+1;
      row.peakCulledActors=Math.max(row.peakCulledActors||0,sample.culledActors);
      row.peakCulledTriangles=Math.max(row.peakCulledTriangles||0,sample.culledTriangles);
      row.totalCulledTriangles=(row.totalCulledTriangles||0)+sample.culledTriangles;
    }
    const same=last?.row===row&&last.id===id;
    const dt=same?now-last.now:0;
    const warm=now-origins.get(backend)>=WARMUP;
    row.all.accept(ms,dt);
    if(warm)row.steady.accept(ms,same&&last.warm?dt:0);
    const readback=gaps.frame(sample,same,same&&last.warm&&warm,ms,width,height,actors);
    last={row,now,id,warm};
    if(sample.method)row.method=sample.method;
    if(sample.drain){
      drains.add(sample.drain);
      row.attempts++;
      // Attribute late readbacks to this submission's request, regardless
      // of the current pose or any later invalidation in the renderer.
      const reuse=sample.sunSize?sample.sunReuse:undefined;
      sample.receiveShadowGPU=(ms,layer)=>{
        if(!receiving)return;
        row.all.shadow(ms,layer);
        if(warm)row.steady.shadow(ms,layer);
      };
      sample.receiveGPU=duration=>{
        if(!receiving||!(duration>0)||!Number.isFinite(duration))return;
        sample.receiveGPU=null;readback.ms=duration;
        row.all.gpu(duration,reuse);
        if(warm)row.steady.gpu(duration,reuse);
      };
    }
  }
  function read(){
    return Array.from(groups.values(),({all,steady,...data})=>({
      ...data,...all.read(),steady:steady.read()
    }));
  }
  function stop(){receiving=false;drains.clear();last=null;gaps.close();}
  return {
    accept,read,stop,gaps,
    interrupt(reason){last=null;gaps.interrupt(reason);},
    async finish(){
      await Promise.allSettled([...drains].map(async drain=>drain()));
      stop();return read();
    }
  };
}

// The lens has its own cadence and submission slots, even on a shared
// WebGPU device. Never charge its blocked attempts to the map.
function secondary(){
  const shadows=shadowPasses();
  const cpu=series(SCENE_LIMIT),gpu=series(SCENE_LIMIT),drains=new Set();
  const motion=series(SCENE_LIMIT,true),profiles=new Map();
  let frames=0,busy=0,yielded=0,width,height,closed=false,last,elapsed=0,fast=0;
  let independent=0,longest=0,over50=0;
  function cadence(){
    const interval=motion.read();
    return interval?{interval,fps:1000*interval.count/elapsed,fast,longest,over50}:null;
  }
  function submit(sample,w,h){
    frames++;width=w;height=h;
    // Count the profile used for this submission. The map setting and
    // the requested cadence are independent of the close-up's renderer.
    const mode=sample.cameraBase?'base3d':sample.cameraMax===true?'max3d':sample.cameraMax===false?'real3d':null;
    const backend=sample.backend==='WebGPU'||sample.backend==='WebGL2'?sample.backend:null;
    const software=sample.software===true;
    const paired=backend==='WebGPU'&&sample.paired===true;
    const key=mode+'/'+backend+'/'+software+'/'+paired;
    let row=profiles.get(key);
    if(!row){
      row={mode,backend,software,frames:0,peakTriangles:null,drawnAtPeak:null};
      if(paired)row.paired=true;
      profiles.set(key,row);
    }
    row.frames++;
    if(sample.independent===true)independent++;
    if(Number.isSafeInteger(sample.triangles)&&sample.triangles>(row.peakTriangles??-1)){
      row.peakTriangles=sample.triangles;
      const models=modelPeak(sample);
      if(models)row.modelsAtPeak=models;
      else delete row.modelsAtPeak;
      row.drawnAtPeak=Number.isSafeInteger(sample.drawn)&&sample.drawn>=0?sample.drawn:null;
      // Use the same frame for totals and extras. Do not retain extras
      // from an earlier peak if the new renderer did not report them.
      delete row.extrasAtPeak;
      delete row.backgroundTrianglesAtPeak;
      const {extras,backgroundTriangles}=sample;
      if(Number.isSafeInteger(extras)&&extras>=0&&row.drawnAtPeak!=null&&extras<=row.drawnAtPeak&&
        Number.isSafeInteger(backgroundTriangles)&&backgroundTriangles>=0&&backgroundTriangles<=sample.triangles){
        row.extrasAtPeak=extras;
        row.backgroundTrianglesAtPeak=backgroundTriangles;
      }
    }
    // Keep throttled and blocked intervals in the moving sequence. Changing
    // the requested rate is not a reason to discard a slow sample.
    if(sample.motion&&Number.isFinite(sample.now)){
      if(sample.rate===60)fast++;
      const delta=sample.now-last;
      if(delta>0){
        motion.add(delta);elapsed+=delta;
        longest=Math.max(longest,delta);
        if(delta>50)over50++;
      }
      last=sample.now;
    }else last=undefined;
    cpu.add(performance.now()-sample.start);
    if(sample.drain){
      drains.add(sample.drain);
      sample.receiveShadowGPU=(ms,layer)=>{if(!closed)shadows.add(ms,layer);};
      sample.receiveGPU=ms=>{
        sample.receiveGPU=null;
        if(!closed&&ms>0)gpu.add(ms);
      };
    }
  }
  function stop(){closed=true;drains.clear();}
  return {
    submit,stop,separate(){last=undefined;},busy(){busy++;},yield(){yielded++;},
    read:()=>frames||busy||yielded?{frames,busy,yielded,independent,width,height,motion:cadence(),cpu:cpu.read(),gpu:gpu.read(),...shadows.read(),
      profiles:Array.from(profiles.values(),row=>({...row}))}:null,
    async finish(){
      await Promise.allSettled([...drains].map(async drain=>drain()));
      stop();
    }
  };
}

import {presentationCounts} from './combat-presentation.js';

export function frameMeter(rehearsal){
  let counts;
  let generation=0,active=false,stats,duel,previous,raf,late=0,webglLate=0,gpu,presentation,log,events;
  let stages,queue,coverage,slots,aux,releases,joint,walks;
  // Match accepted, moving WebGPU submissions on this exact animation
  // pulse. Read our own clock in both callbacks (the Pixi owner can be
  // another window). Late answers cannot cross a measurement boundary.
  function pairedSample(sample){
    const tracker=joint;
    if(sample.originalStart!=null&&tracker.frame?.pulse===sample.pulse&&tracker.frame.token===sample.token){
      sample.onComplete=tracker.frame.receive;
      return sample;
    }
    const frame=tracker.frame={pulse:sample.pulse,start:sample.originalStart??sample.start,now:sample.now,token:sample.token,answers:0};
    const receipt=delivery.receipt();
    function answer(bit){
      if(frame.answers&bit||(!active&&!tracker.finishing)||tracker!==joint)return;
      frame.answers|=bit;
      const now=performance.now();
      delivery.answer(receipt,bit,now);
      if(frame.answers!==3||!frame.both)return;
      const elapsed=now-frame.start;
      tracker.cost.add(elapsed);
      if(frame.now<=frame.start)delivery.answered(now-frame.now);
      if(elapsed>50)tracker.long++;
      tracker.costCount++;
      if(tracker.count===tracker.costCount)tracker.drained?.();
    };
    sample.onComplete=frame.receive=()=>answer(1);
    frame.lens=()=>answer(2);
    return sample;
  }
  // Anonymous per-run slots. Drop the lookup with the session. A late
  // readback must never report a prior viewer's sample in another run.
  function recordCoverage(token,actors,seen,missing,held){
    if(!active||token!==generation)return;
    coverage.samples++;
    if(held)coverage.held++;
    for(let i=0;i<actors.length;i++){
      const {id,model}=actors[i];
      if(!modelsInBattle.includes(model))continue;
      let row=slots.get(id);
      if(!row||row.model!==model){
        if(coverage.rows.length>=64)continue;
        row={model,samples:0,empty:0,loss:0};
        slots.set(id,row);coverage.rows.push(row);
      }
      row.samples++;
      if(!(seen&(1<<i)))row.empty++;
      if(missing&(1<<i))row.loss++;
    }
  }
  let parries,textures,delivery,pulse,lastTick;
  function reset(){
    const origin=performance.now();
    delivery=battleCadence(()=>series(SCENE_LIMIT,true),origin);pulse=lastTick=undefined;
    textures=textureTrace(origin);
    parries=[];joint={count:0,costCount:0,long:0,cost:series(SCENE_LIMIT)};
    counts=presentationCounts();
    log?.stop();log=presentationLog(origin);walks=undefined;
    aux?.stop();aux=secondary();releases={};
    events={start:0,stop:0,suspend:0,rebind:0,flat:0,retry:0,fallback:0,duel:0,queue:0};
    slots=new Map();coverage={samples:0,held:0,rows:[]};
    stages={};queue={count:0,total:0,max:0,approximate:0};
    stats={};presentation={gpu:0,cpu:0};
    for(const key of ['board','raf','interval','cpu','roundTrip','put','webglWorker','webglTrip','webglInterval','gpu']){
      stats[key]=series();
    }
    late=webglLate=0;gpu='none';duel=previous=raf=undefined;
  }
  reset();
  function separate(id){
    if(duel!==id){duel=id;previous=raf=undefined;}
  }
  function snapshot(){
    const out={camera2:aux.read(),releases:{...releases},active,late,webglLate,gpuStatus:gpu,limit:LIMIT,duel:{...presentation},queue:{...queue},stages:{},
      scene:log.read(),events:{...events},gaps:log.gaps.read(),sceneLimit:SCENE_LIMIT,warmupMs:WARMUP};
    const actual=delivery.read();
    if(actual.planned||actual.lens||actual.config)out.delivery=actual;
    const movement=walks?.read();
    if(movement?.length)out.walks=movement;
    if(joint.count)out.pairs={submitted:joint.count,long:joint.long,cost:joint.cost.read()};
    out.combat=counts.snapshot();
    const slow=textures.read();
    if(slow.length)out.textures=slow;
    out.parries=parries.map(row=>({...row,faces:row.faces.slice()}));
    if(coverage.samples)out.coverage={...coverage,rows:coverage.rows.map(row=>({...row}))};
    for(const key in stats)out[key]=stats[key].read();
    for(const [key,value] of Object.entries(stages))out.stages[key]=value.read();
    return out;
  }
  function pair(token,id,now,fps,render,elapsed,put,backend,width,sample){
    if(!active||token!==generation)return;
    separate(id);
    if(backend){
      presentation[backend==='CPU'?'cpu':'gpu']++;
      presentation.last=backend;
      presentation.width=width;
      if(!sample)log.accept({now,id,phase:'duel',fps},backend,width,null,null,render);
    }
    stats.cpu.add(render);stats.roundTrip.add(elapsed);stats.put.add(put);
    if(previous!==undefined){
      const dt=now-previous;
      stats.interval.add(dt);
      if(dt>1500/fps)late++;
    }
    previous=now;
  }
  function stage(key,start,end=performance.now()){
    if(!active||typeof key!=='string'||!Object.hasOwn(stageNames,key)||!Number.isFinite(start)||!Number.isFinite(end)||start>end)return;
    (stages[key]??=series(SCENE_LIMIT)).add(end-start);
    if(!key.startsWith('dice'))log.gaps.stage(key,start,end);
  }
  // Read time inside the meter. A borrowed renderer can run in a parent
  // window with a different performance.timeOrigin.
  function mark(key,start){
    const now=performance.now();
    if(key)stage(key,start,now);
    return now;
  }
  mark.texture=(source,start,end,lens,warm,material,resize)=>{
    if(active)textures.record(source,start,end,lens,warm,material,resize,warm||resize?undefined:pulse);
  };
  return {
    rehearsal,
    start(){reset();active=true;generation++;},
    stop(){active=false;delivery.end();slots.clear();aux.stop();log.stop();return snapshot();},
    // Seal CPU data immediately and allow only existing asynchronous GPU
    // queries to settle. A new measurement cannot change this report.
    async finish(){
      active=false;delivery.end();slots.clear();
      const result=snapshot(),current=log,second=aux,tracker=joint,ledger=delivery;
      // The newest moving pair is routinely still in flight at Stop. Allow
      // its actual receipts to arrive, with a bound for dead/lost devices.
      tracker.finishing=true;
      const settled=tracker.count===tracker.costCount?null:new Promise(resolve=>{
        const timer=setTimeout(resolve,100);
        tracker.drained=()=>{clearTimeout(timer);resolve();};
      });
      [result.scene]=await Promise.all([current.finish(),second.finish(),settled]);
      tracker.finishing=false;tracker.drained=null;
      if(result.pairs)result.pairs={submitted:tracker.count,long:tracker.long,cost:tracker.cost.read()};
      if(result.delivery)result.delivery=ledger.read();
      result.camera2=second.read();
      result.gaps=current.gaps.read();
      return result;
    },
    snapshot,
    roll(phase,node){if(active)counts.roll(phase,node);},
    observeBattle(s,visible){if(active)counts.battle(s,visible);},
    drawn(view,cue,items,wound,recovered){if(active)counts.draw(view,cue,items,wound,recovered);},
    get token(){return active?generation:0;},
    get activeTextureMark(){return active?mark:undefined;},
    walk(sample,ready){if(active&&sample?.token===generation)(walks??=walkLog()).tag(sample,ready);},
    interrupt(reason){delivery.end();lastTick=undefined;rehearsal?.interrupt();previous=raf=undefined;aux.separate();walks?.separate();log.interrupt(reason);if(active){slots.clear();generation++;}},
    tick(id,now){
      if(!active)return;
      separate(id);
      if(raf!==undefined)stats.raf.add(now-raf);
      raf=now;
    },
    pair,
    sceneEvent(kind){if(active&&Object.hasOwn(events,kind))events[kind]++;},
    release(reason){
      if(active&&['room','drop','roster','size','model','position','equipment'].includes(reason))
        releases[reason]=(releases[reason]||0)+1;
    },
    secondBreak(){rehearsal?.secondBreak();if(active){aux.separate();walks?.separate('camera');}},
    secondDue(now,motion,rate){if(active)delivery.due(now,motion,rate);},
    secondDetached(){if(active)delivery.gap();},
    secondSample(now,motion,rate){
      if(!active)return;
      const sample={token:generation,mark,measureModels:true,phase:'camera2',start:performance.now(),now,motion,rate};
      const pair=joint.frame;
      if(rate===60&&motion&&pair?.token===generation&&pair.now===now)sample.onComplete=pair.lens;
      return sample;
    },
    secondFrame(sample,w,h){
      if(!active||sample?.token!==generation)return;
      const pair=joint.frame;
      if(sample.onComplete&&sample.onComplete===pair?.lens&&!pair.both&&sample.backend==='WebGPU'&&!sample.software){
        if(!sample.independent&&pair.accepted){pair.both=true;joint.count++;}
        else if(sample.independent&&!pair.accepted)pair.independent=true;
      }
      delivery.lens(sample,w,h);aux.submit(sample,w,h);
      walks?.submit('camera',sample,sample.backend==='WebGPU'&&!sample.software,pair?.both&&pair.now===sample.now);
      if(sample.independent===true)log.gaps.note('independent');
    },
    secondBusy(){if(active){delivery.busy();aux.busy();log.gaps.note('camera2Busy');}},
    secondYield(){if(active)aux.yield();},
    scenePulse(now){
      if(!active)return;
      log.gaps.pulse(now);delivery.raf(now-lastTick);lastTick=now;
    },
    board(ms){if(active)stats.board.add(ms);},
    parry(roll,fv,success,enemy){
      if(!active||!Number.isInteger(roll)||roll<1||roll>20||!Number.isFinite(fv))return;
      let row=parries.find(p=>p.fv===fv&&p.enemy===enemy);
      if(!row){
        row={fv,enemy,count:0,ok:0,faces:Array(20).fill(0)};
        parries.push(row);
      }
      row.count++;row.ok+=Number(!!success);row.faces[roll-1]++;
    },
    stage,
    recovered(){if(active)queue.recovered=(queue.recovered||0)+1;},
    sceneQueue(ms,approximate=false){
      if(!active||!Number.isFinite(ms)||ms<0)return;
      queue.count++;queue.total+=ms;queue.max=Math.max(queue.max,ms);
      if(approximate)queue.approximate++;
      log.gaps.queue(ms,!!approximate);
    },
    sceneSlots(state,policy){if(active)delivery.slots(state,policy);},
    sceneNote(kind){
      if(kind==='queue')rehearsal?.blocked();
      if(!active)return;
      if(kind==='queue'){events.queue++;delivery.blocked(kind);}
      else if(kind==='assets')delivery.blocked();
      log.gaps.note(kind);
    },
    sceneSample(phase,id,now,fps,retry){
      if(!active)return;
      const token=generation;
      const same=retry?.token===token&&retry.now===now;
      pulse=delivery.pulse(now,same);
      return pairedSample({token,mark,measureModels:true,phase,id,now,fps,pulse,start:performance.now(),originalStart:same?retry.start:undefined,
        coverage:(...args)=>recordCoverage(token,...args)});
    },
    sceneFrame(sample,name,width,height,actors){
      if(!active||sample?.token!==generation||sample.submitted||!actors)return;
      const cpu=performance.now()-sample.start;
      sample.submitted=true;delivery.map(sample,name,width,height);
      if(name==='WebGPU'&&!sample.software&&sample.onComplete&&joint.frame?.receive===sample.onComplete){
        joint.frame.accepted=true;
        if(joint.frame.independent&&!joint.frame.both){joint.frame.both=true;joint.count++;}
      }
      const backend='PixiJS 3D · '+name;
      walks?.submit('map',sample,name==='WebGPU'&&!sample.software,joint.frame?.both&&joint.frame.now===sample.now);
      log.accept(sample,backend,width,height,actors,cpu);
      if(sample.phase==='duel')pair(generation,sample.id,sample.now,sample.fps,cpu,
        undefined,undefined,backend,width,sample);
      else previous=raf=undefined;
    },
    webgl(token,worker,elapsed,timing,interval,fps){
      if(!active||token!==generation)return;
      if(Number.isFinite(interval)&&interval>0&&fps>0){
        stats.webglInterval.add(interval);
        if(interval>1500/fps)webglLate++;
      }
      stats.webglWorker.add(worker);stats.webglTrip.add(elapsed);
      if(timing?.ms>=0&&Number.isFinite(timing.ms)){
        stats.gpu.add(timing.ms);gpu='measured';
      }else if(gpu!=='measured'){
        gpu=timing?.supported?'pending':'unavailable';
      }
    }
  };
}
