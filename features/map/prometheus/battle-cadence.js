import {pulseHistory} from './pulse-history.js';

// One entry per due board pulse, including rejected slots and failed draws.
// No actor data or objects escape this ledger. A retry mutates its own entry.
export function battleCadence(series,origin=performance.now()){
  const trace=pulseHistory(series,origin);
  const intervals=series(),latency=series(),cadence=series();
  const totals={planned:0,board:0,lens:0,both:0,neither:0,inferred:0,retried:0,independent:0,
    slow:0,limited:0,settling:0,placeholder:0,fallback:0,missingSurface:0,unsupported:0};
  const reasons={};
  let index=0,frame,previous,lastPair,duration=0,count=0,changes=0,config,peak=0;
  let previousLens;
  function close(){
    if(!frame)return;
    const f=frame;
    frame=null;
    // Infer only when the board was actually blocked before the lens
    // decision. An explicit idle/hidden lens always overrides the forecast.
    if(!f.due&&!(f.due==null&&f.blocked&&previous)){
      previous=lastPair=undefined;
      return;
    }
    trace.close(f,lastPair);
    totals.planned++;
    if(f.due==null)totals.inferred++;
    if(f.board)totals.board++;
    if(f.lens)totals.lens++;
    if(f.retry)totals.retried++;
    if(!f.board&&!f.lens)totals.neither++;
    if(previous&&f.now>previous.now){
      duration+=f.now-previous.now;
      if(f.board&&f.lens)count++;
    }
    if(f.board&&f.lens){
      totals.both++;
      if(lastPair!=null&&f.now>lastPair){
        const dt=f.now-lastPair;
        intervals.add(dt);peak=Math.max(peak,dt);
        if(dt>50)totals.slow++;
      }
      lastPair=f.now;
    }
    previous=f;
  }
  function breakChain(){close();previous=lastPair=undefined;}
  return {
    pulse(now,retry){
      if(retry&&frame?.now===now){frame.retry=true;return frame.index;}
      close();
      frame={now,index:++index,start:performance.now()};
      return index;
    },
    receipt:()=>frame,
    slots(state,policy){trace.slots(frame,state,policy);},
    answer:trace.answer,
    busy(){if(frame)frame.cameraBusy=true;},
    blocked(reason){if(frame){frame.blocked=true;if(reason==='queue')frame.queue=true;}},
    due(now,motion,rate){
      if(frame?.now===now)frame.due=!!motion;
    },
    map(sample,name,width,height){
      if(frame?.now!==sample.now)return;
      frame.board=true;trace.submit(frame,false,sample);
      if(name!=='WebGPU'||sample.software||sample.fps!==60)totals.unsupported++;
      if(!sample.boardProfile)return;
      const tier=v=>['base','3d','max','auto'].includes(v)?v:'auto';
      const profile=['base3d','high3d','film3d','real3d','max3d'].includes(sample.boardProfile)?sample.boardProfile:'auto';
      const next=[profile,width,height,tier(sample.terrainTier),tier(sample.objectTier),!!sample.retryEnabled].join('/');
      if(config&&config!==next)changes++;
      config=next;
    },
    lens(sample,w,h){
      const size=[w,h,!!sample.cameraMax,!!sample.cameraBase,!!sample.paired].join('/');
      if(previousLens&&size!==previousLens)changes++;
      previousLens=size;
      if(frame?.now===sample.now){
        frame.due=!!sample.motion;
        frame.lens=true;trace.submit(frame,true,sample);
      }
      if(sample.cssWidth&&sample.cssHeight){
        totals.cssWidth=sample.cssWidth;totals.cssHeight=sample.cssHeight;
      }
      if(sample.independent)totals.independent++;
      if(sample.lensMoving)totals.settling++;
      if(sample.constrained){totals.limited++;trace.limited(sample.motion);}
      if(sample.backdrop==='pending')totals.placeholder++;
      if(sample.backdrop==='fallback')totals.fallback++;
      if(sample.motion&&(sample.backend!=='WebGPU'||sample.software||sample.rate!==60))totals.unsupported++;
      const reason=sample.rateReason;
      if(['idle','active','reduced','profile','backend','board','hardware'].includes(reason))reasons[reason]=(reasons[reason]||0)+1;
    },
    gap(){totals.missingSurface++;},
    answered(ms){latency.add(ms);},
    raf(dt){if(dt>0)cadence.add(dt);},
    end:breakChain,
    read(){
      // A live read doesn't close an in-progress frame or reset the clock.
      return {...totals,trace:trace.read(),changes,config,reasons:{...reasons},duration,fps:duration>0?1000*count/duration:null,
        intervals:intervals.read(),peak,latency:latency.read(),raf:cadence.read()};
    }
  };
}

// A lab result for submitted frames only. Never infer monitor scan-out or
// visual equivalence. Do not give an incomplete or software run a pass.
export function battleVerdict(report){
  const d=report.delivery,c=report.camera2,p=report.pairs;
  if(!d||d.duration<60000||d.unsupported||d.changes||d.trace?.mode==='mixed'||!d.intervals||!c?.motion?.interval||
    !p?.cost||p.cost.count<360||!c.profiles?.length||
    c.profiles.some(x=>x.backend!=='WebGPU'||x.software))return 'insufficient';
  if(d.both!==d.planned||d.peak>50||d.missingSurface||d.placeholder||d.fallback||d.limited||
    d.fps<59.5||d.intervals.p95>18.5||d.intervals.p99>25||p.long||p.submitted!==d.both||
    c.motion.fps<59.5||c.motion.longest>50||c.motion.interval.p95>18.5||
    c.motion.interval.p99>25||report.events?.fallback||
    (report.scene||[]).some(r=>r.longest>50||r.software||r.goal!==60||r.interval?.count>=60&&(r.fps<59.5||r.interval.p95>18.5||r.interval.p99>25)))return 'miss';
  if(p.cost.count!==p.submitted)return 'pending';
  if(d.latency?.count!==p.cost.count)return 'insufficient';
  if(p.cost.p95>11||d.latency.p95>1000/60)return 'miss';
  const combat=report.combat;
  if(combat?.audit){
    const total=combat.parries.reduce((n,r)=>n+r.total,0);
    if(combat.audit.both!==total||combat.audit.follow!==total)return 'miss';
  }
  return 'within';
}
