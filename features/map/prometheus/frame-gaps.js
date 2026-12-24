// One opt-in trace. Keep only timings and fixed counters, never DOM nodes,
// application IDs, task attribution objects, or URLs. A coincidence is not
// evidence that an event blocked the whole frame.
const PEAKS=24,BRIEF=12,MAX_TASKS=64;
const models=new Set(['astrid','evalin','lyra','guard','grave','fire']);
// Only known labels leave this module. LoAF sourceURL, invoker and unrecognised
// function names can contain private text and must never enter a snapshot.
const functions=new Set([
  'renderCombat','combatLiveShellHtml','renderCombatMap','combatTurnPanelHtml','combatAttackPanelHtml',
  'combatRefreshInitiativeSidebar','combatMapApplyView','combatPositionDiceLayer','combatTokenClick',
  'selectCombatTarget','combatPaintTarget','combatPaintRoad','combatFindReachableHexes',
  'combatReachableHexes','combatMovementButton','combatSetMovementPreview','previewCombatMovementToHex',
  'commitCombatMovementPlan','combatMovementHexPath','combatPollPlayerView','combatUpdatePrometheus',
  'loadActiveCombat','loadMovementTerrain','adventureCombatTerrain','tick'
]);
const invokers=new Set(['event-listener','user-callback','resolve-promise','reject-promise','classic-script','module-script']);

export const stageNames=Object.freeze({
  boardHtml:'Stridsvyns HTML',boardSync:'Synk av karta och 3D',boardEffects:'Karteffekter',
  boardArt:'Bilder och paneler',boardLayout:'Placering av karta och tärningar',target:'Målval',
  reach:'Räckviddsberäkning',road:'Visning av gångväg',sidebar:'Turordning',terrain:'Terräng',
  cast:'Figurernas positioner',camera:'Kamera',draw:'Inlämning av 3D',projection:'Projektion och markörer'
});

// Estimate at the selected cadence (60 for MAX). Rounding each interval
// tolerates normal RAF jitter and a display running at 59.94 Hz.
export function missedFrames(dt,fps){
  return fps>0?Math.max(0,Math.round(dt*fps/1000)-1):0;
}

export function frameGaps(){
  const notes={queue:0,map:0,assets:0,empty:0,resize:0,busy:0,cancel:0,restart:0};
  const keys=Object.keys(notes),peaks=[],brief=[],tasks=[];
  let priorTime,priorPhase,priorCPU,priorGPU,priorWidth,priorHeight,priorActors,origin;
  let priorRound,priorMovement,priorFps,queueMs=0,queueApproximate=false;
  let missed=0,short=0,shortTransitions=0,transitionMissed=0,withQueue=0,withMap=0;
  const reasons={hidden:0,scene:0,pause:0};
  let previousPulse,longestPulse=0,pulses=0,count=0,transitions=0,maxPause=0;
  let observer,observed=false,loaf=false,closed=false,interrupted,pauses=0,pausedMs=0;

  // Long Task entries may arrive before or after their RAF. Keep the overlap
  // with the interval, never the full duration of a task crossing a boundary.
  function overlap(gap,{start,end,kind,label}){
    const ms=Math.min(gap.end,end)-Math.max(gap.start,start);
    // Keep nested work such as pathfinding visible even when the enclosing
    // board rebuild necessarily has the longest overlap.
    if(kind==='stage'&&ms>0){
      gap.stages??={};
      gap.stages[label]=Math.max(gap.stages[label]||0,ms);
    }
    if(ms>(gap[kind]||0)){
      gap[kind]=ms;
      if(label)gap[kind+'Name']=label;
    }
  }
  function record(start,end,kind,label){
    if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)return;
    const item={start,end,kind,label};
    // Board stages finish synchronously before their next RAF. Browser
    // observations may arrive after several frames and even after a pause.
    if(kind!=='stage'){
      for(const gap of peaks)overlap(gap,item);
      for(const gap of brief)overlap(gap,item);
    }
    if(priorTime!==undefined&&end>priorTime&&!interrupted){
      if(tasks.length<MAX_TASKS)tasks.push(item);
      else{
        // A long wait can include many callbacks. Do not evict an early
        // main-thread stall for a shorter activity at the end of the gap.
        let min=0;
        for(let i=1;i<tasks.length;i++){
          if(tasks[i].end-tasks[i].start<tasks[min].end-tasks[min].start)min=i;
        }
        if(end-start>tasks[min].end-tasks[min].start)tasks[min]=item;
      }
    }
  }
  function stage(key,start,end){
    if(!closed&&end-start>=1&&typeof key==='string'&&Object.hasOwn(stageNames,key))record(start,end,'stage',key);
  }
  function collect(entries){
    if(closed)return;
    for(const entry of entries){
      const start=entry.startTime,end=start+entry.duration;
      if(!Number.isFinite(end)||entry.duration<50)continue;
      if(entry.entryType!=='long-animation-frame'){
        record(start,end,'task');
        continue;
      }
      for(const script of entry.scripts||[]){
        const label=functions.has(script.sourceFunctionName)?script.sourceFunctionName:
          invokers.has(script.invokerType)?script.invokerType:'unknown';
        record(Math.max(start,script.startTime),Math.min(end,script.startTime+script.duration),'script',label);
      }
    }
  }
  function listen(){
    try{
      const Observer=globalThis.PerformanceObserver;
      const types=['longtask','long-animation-frame'].filter(type=>Observer?.supportedEntryTypes?.includes(type));
      if(!types.length)return;
      observer=new Observer(list=>collect(list.getEntries()));
      observer.observe({entryTypes:types});
      observed=types.includes('longtask');loaf=types.includes('long-animation-frame');
    }catch{observer?.disconnect?.();observer=undefined;}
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
    pulses=longestPulse=queueMs=0;queueApproximate=false;
    for(const key of keys)notes[key]=0;
  }
  function queue(ms,approximate){
    queueMs+=ms;queueApproximate||=approximate;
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
    }else if(dt>0){
      const lost=sample.fps===priorFps?missedFrames(dt,sample.fps):0;
      if(same){
        if(dt>50)count++;else if(lost)short++;
        missed+=lost;
        if(notes.queue)withQueue+=lost;
        if(notes.map)withMap+=lost;
      }else{
        if(dt>50)transitions++;else if(lost)shortTransitions++;
        transitionMissed+=lost;
      }
      const list=dt>50?peaks:brief,limit=dt>50?PEAKS:BRIEF;
      if((lost||dt>50)&&(list.length<limit||dt>list.at(-1).ms)){
        const gap={start:priorTime,end:now,ms:dt,phase,from:priorPhase,transition:!same,steady,
          cpu:priorCPU,readback:priorGPU,pulses,longestPulse,task:0,...notes,queueMs,queueApproximate,
          missed:sample.fps===priorFps?lost:null,
          changed:actors!==priorActors};
        // The two samples may straddle a round or movement boundary.
        // Record only the round number and public model types, never actor IDs.
        if(priorRound)gap.fromRound=priorRound;
        if(round)gap.round=round;
        if(priorMovement)gap.fromMovement=priorMovement;
        if(movement)gap.movement=movement;
        if(sample.resize||width!==priorWidth||height!==priorHeight)gap.resize=Math.max(1,gap.resize);
        for(const t of tasks)overlap(gap,t);
        list.push(gap);list.sort((a,b)=>b.ms-a.ms);
        if(list.length>limit)list.pop();
      }
    }
    for(let i=tasks.length-1;i>=0;i--)if(tasks[i].end<=now)tasks.splice(i,1);
    priorTime=now;priorPhase=phase;priorCPU=cpu;
    priorRound=round;priorMovement=movement;priorFps=sample.fps;
    priorWidth=width;priorHeight=height;priorActors=actors;
    interrupted=false;clear();
    // Readbacks belong to the preceding submission, even when received
    // asynchronously after the next frame or while closing the report.
    priorGPU=sample.drain?{}:null;
    return priorGPU;
  }
  function read(){
    flush();
    const publicGap=({start,end,readback,stages,...data})=>({...data,at:start-origin,gpu:readback?.ms??null,
      stages:{...stages}});
    return {count,transitions,pauses,pausedMs,maxPause,reasons:{...reasons},observed,loaf,
      short,missed,shortTransitions,transitionMissed,withQueue,withMap,
      peaks:peaks.map(publicGap),brief:brief.map(publicGap)};
  }
  return {pulse,note,queue,stage,interrupt,frame,read,close};
}
