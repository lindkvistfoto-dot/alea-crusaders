// One opt-in trace. Keep only timings and fixed counters, never DOM nodes,
// application IDs, task attribution objects, or URLs. A coincidence is not
// evidence that an event blocked the whole frame.
const PEAKS=24,MAX_TASKS=64;
const models=new Set(['astrid','evalin','lyra','guard','grave','fire']);

export function frameGaps(){
  const notes={queue:0,map:0,assets:0,empty:0,resize:0,busy:0,cancel:0,restart:0};
  const keys=Object.keys(notes),peaks=[],tasks=[];
  let priorTime,priorPhase,priorCPU,priorGPU,priorWidth,priorHeight,priorActors,origin;
  let priorRound,priorMovement;
  const reasons={hidden:0,scene:0,pause:0};
  let previousPulse,longestPulse=0,pulses=0,count=0,transitions=0,maxPause=0;
  let observer,observed=false,closed=false,interrupted,pauses=0,pausedMs=0;

  // Long Task entries may arrive before or after their RAF. Keep the overlap
  // with the interval, never the full duration of a task crossing a boundary.
  function overlap(gap,start,end){
    const ms=Math.min(gap.end,end)-Math.max(gap.start,start);
    if(ms>gap.task)gap.task=ms;
  }
  function collect(entries){
    if(closed)return;
    for(const entry of entries){
      const start=entry.startTime,end=start+entry.duration;
      if(!Number.isFinite(end)||entry.duration<50)continue;
      for(const gap of peaks)overlap(gap,start,end);
      if(priorTime!==undefined&&end>priorTime){
        if(tasks.length>=MAX_TASKS)tasks.shift();
        tasks.push({start,end});
      }
    }
  }
  function listen(){
    try{
      const Observer=globalThis.PerformanceObserver;
      if(!Observer?.supportedEntryTypes?.includes('longtask'))return;
      observer=new Observer(list=>collect(list.getEntries()));
      observer.observe({entryTypes:['longtask']});
      observed=true;
    }catch{observer=undefined;}
  }
  function flush(){
    try{if(observer)collect(observer.takeRecords());}catch{}
  }
  function close(){
    if(closed)return;
    flush();closed=true;
    try{observer?.disconnect();}catch{}
    observer=null;tasks.length=0;
  }
  function pulse(now){
    if(previousPulse!==undefined)longestPulse=Math.max(longestPulse,now-previousPulse);
    previousPulse=now;pulses++;
  }
  function note(kind){
    if(Object.hasOwn(notes,kind))notes[kind]++;
  }
  function clear(){
    pulses=longestPulse=0;
    for(const key of keys)notes[key]=0;
  }
  function interrupt(reason){
    if(priorTime!==undefined){
      if(reason==='hidden')interrupted='hidden';
      else if(reason==='scene'&&interrupted!=='hidden')interrupted='scene';
      else interrupted||='pause';
    }
    clear();previousPulse=undefined;tasks.length=0;
  }
  function frame(sample,same,steady,cpu,width,height,actors){
    const {now,phase}=sample;
    const round=Number.isSafeInteger(sample.round)&&sample.round>0?sample.round:null;
    const movement=models.has(sample.movement)?sample.movement:null;
    if(origin===undefined){
      origin=now;
      listen();
    }
    const dt=now-priorTime;
    if(interrupted){
      // Report a single boundary even if hide, stop and return all signalled it.
      if(dt>0){pauses++;pausedMs+=dt;maxPause=Math.max(maxPause,dt);reasons[interrupted]++;}
    }else if(dt>50){
      if(same)count++;else transitions++;
      if(peaks.length<PEAKS||dt>peaks.at(-1).ms){
        const gap={start:priorTime,end:now,ms:dt,phase,from:priorPhase,transition:!same,steady,
          cpu:priorCPU,readback:priorGPU,pulses,longestPulse,task:0,...notes,
          changed:actors!==priorActors};
        // The two samples may straddle a round or movement boundary.
        // Record only the round number and public model types, never actor IDs.
        if(priorRound)gap.fromRound=priorRound;
        if(round)gap.round=round;
        if(priorMovement)gap.fromMovement=priorMovement;
        if(movement)gap.movement=movement;
        if(sample.resize||width!==priorWidth||height!==priorHeight)gap.resize=Math.max(1,gap.resize);
        for(const t of tasks)overlap(gap,t.start,t.end);
        peaks.push(gap);peaks.sort((a,b)=>b.ms-a.ms);
        if(peaks.length>PEAKS)peaks.pop();
      }
    }
    for(let i=tasks.length-1;i>=0;i--)if(tasks[i].end<=now)tasks.splice(i,1);
    priorTime=now;priorPhase=phase;priorCPU=cpu;
    priorRound=round;priorMovement=movement;
    priorWidth=width;priorHeight=height;priorActors=actors;
    interrupted=false;clear();
    // Readbacks belong to the preceding submission, even when received
    // asynchronously after the next frame or while closing the report.
    priorGPU=sample.drain?{}:null;
    return priorGPU;
  }
  function read(){
    flush();
    return {count,transitions,pauses,pausedMs,maxPause,reasons:{...reasons},observed,
      peaks:peaks.map(({start,end,readback,...data})=>({...data,at:start-origin,gpu:readback?.ms??null}))};
  }
  return {pulse,note,interrupt,frame,read,close};
}
