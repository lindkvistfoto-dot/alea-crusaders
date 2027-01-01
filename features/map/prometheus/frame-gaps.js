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
  'loadActiveCombat','loadMovementTerrain','adventureCombatTerrain','tick','dbJson','authFetch',
  'combatSyncActiveSpellArtwork','combatRememberBoard','combatLoadActorImageSources',
  'combatHydrateFigureIdentity','combatBuildIndicatorSnapshot','combatAnimateCommittedMovement',
  'flushBoard','publishHealth','refreshBoard','renderCombatGmControls','combatSlControlBoardHtml',
  'combatMapFrameStyle','combatParticipantListHtml','combatAttackProfile','combatantDetailsPopupHtml',
  'combatMapTokenHtml','combatHitLocationFigureHtml','combatBindSpellCarousel'
]);
const invokers=new Set(['event-listener','user-callback','resolve-promise','reject-promise','classic-script','module-script']);

// Event Timing gives the synchronous dispatch boundaries even if the script
// is anonymous. A click can replace its target before the observer runs.
// Retain only the dispatch timestamp and an allowlisted action in that case.
const actions=new Set([
  'combatTokenClick','selectCombatTarget','combatantRowClick','combatMovementButton',
  'previewCombatMovementToHex','commitCombatMovementPlan','combatAttackButton','rollCombatAttack',
  'combatSubmitDefenseChoice','combatMagicButton','combatSetMagicAreaCenter','combatMapSetPreset',
  'combatMapFitCombatants','combatMapZoomStep','combatMapResetView','chooseCombatPrimaryAction'
]);
const inputs=new Set(['pointerdown','pointerup','click','dblclick','keydown','keyup','touchstart','touchend','contextmenu']);
function clickAction(target){
  const command=target?.closest?.('[onclick]')?.getAttribute('onclick');
  const name=command?.match(/^\s*(?:return\s+)?(?:window\.)?(\w+)\s*\(/)?.[1];
  return actions.has(name)?name:undefined;
}

// The browser may include the target, an element id or other text. Derive
// only a constant event category, even for anonymous and minified code.
function scriptLabel(script){
  if(functions.has(script.sourceFunctionName))return script.sourceFunctionName;
  if(script.invokerType==='event-listener'&&typeof script.invoker==='string'){
    const event=script.invoker;
    if(/(?:^|\.)on(?:click|pointerdown|pointerup|tap|touchend|keydown)$/.test(event))return 'control';
    if(/(?:^|\.)on(?:pointermove|mousemove|touchmove|wheel|scroll)$/.test(event))return 'pan';
    if(/(?:^|\.)onmessage$/.test(event))return /^Worker\./.test(event)?'workerMessage':'message';
    if(/(?:^|\.)on(?:load|loadend|readystatechange)$/.test(event))return 'loaded';
    if(/(?:^|\.)on(?:change|input|resize)$/.test(event))return 'change';
  }
  return invokers.has(script.invokerType)?script.invokerType:'unknown';
}

export const stageNames=Object.freeze({
  fireWarm:'Förbered eld i bakgrunden',
  mapTarget:'Karta · hämta rityta',lensTarget:'Kamera 2 · hämta rityta',
  mapTexture:'Karta · ny textur',lensTexture:'Kamera 2 · ny textur',
  mapMeshes:'Karta · uppdatera geometri',lensMeshes:'Kamera 2 · uppdatera geometri',
  mapPass:'Karta · rita geometri',lensPass:'Kamera 2 · rita geometri',
  mapPipeline:'Karta · ny grafikpipeline',lensPipeline:'Kamera 2 · ny grafikpipeline',
  mapShader:'Karta · ny shader',lensShader:'Kamera 2 · ny shader',
  mapBuffer:'Karta · ny GPU-buffert',lensBuffer:'Kamera 2 · ny GPU-buffert',
  mapSubmit:'Karta · skicka GPU-kommandon',lensSubmit:'Kamera 2 · skicka GPU-kommandon',
  mapBuild:'Karta · bygg terräng',lensBuild:'Kamera 2 · bygg terräng',
  mapModels:'Karta · uppdatera modeller',lensModels:'Kamera 2 · uppdatera modeller',
  mapRender:'Karta · Pixi-rendering',lensRender:'Kamera 2 · Pixi-rendering',
  health:'Synkstatus för SL',shell:'Bygg stridsvy',dom:'Ersätt stridsvy',live:'Synka stridsdata',prometheus:'Synka 3D',
  gridPatch:'Ersätt vy · behåll hexlager',gridFull:'Ersätt vy · nytt hexlager',
  mapHtml:'Bygg kartans SVG',gmPanel:'Bygg SL-kontroller',mapView:'Placera kartan',rollLayout:'Placera tärningslagret',
  bindLayout:'Återanslut · läs kartstorlek',effectFire:'Eld i rummet',effectEarth:'Jordväg',
  effectDoor:'Öppna',effectWall:'Stenvägg',effectFlight:'Flygning',effectSpell:'ELD · synk',
  magic:'Synka magi',bind:'Återanslut figurer',dbParse:'Tolka databassvar',details:'Kombatantdetaljer',
  camera2:'Kamera 2 · CPU',boardHtml:'Stridsvyns HTML',boardSync:'Synk av karta och 3D',boardEffects:'Karteffekter',
  boardArt:'Bilder och paneler',boardLayout:'Placering av karta och tärningar',target:'Målval',
  reach:'Räckviddsberäkning',road:'Visning av gångväg',sidebar:'Turordning',terrain:'Terräng',
  diceServer:'Server till spelarbild (uppskattat)',diceReceive:'Mottagning till spelarbild',
  diceFocus:'Kamera 2 · klick till skickad målbild',diceFire:'ELD · start till första ritning',diceSample:'Beräkna slag',diceDispatch:'Slag till RPC-start',diceDisplay:'Slag till lokal landning',
  cast:'Figurernas positioner',camera:'Kamera',draw:'Inlämning av 3D',projection:'Projektion och markörer'
});

// Estimate at the selected cadence (60 for MAX). Rounding each interval
// tolerates normal RAF jitter and a display running at 59.94 Hz.
export function missedFrames(dt,fps){
  return fps>0?Math.max(0,Math.round(dt*fps/1000)-1):0;
}

export function frameGaps(measuredFrom){
  const notes={spirit:0,arrival:0,poll:0,refresh:0,db:0,queue:0,camera2Busy:0,independent:0,
    map:0,assets:0,empty:0,resize:0,busy:0,cancel:0,restart:0};
  const keys=Object.keys(notes),peaks=[],brief=[],tasks=[];
  let priorTime,priorPhase,priorCPU,priorGPU,priorWidth,priorHeight,priorActors,origin;
  let priorRound,priorMovement,priorFps,queueMs=0,queueApproximate=false;
  let shortLoss=0,longLoss=0,priorPulse;
  let missed=0,short=0,shortTransitions=0,transitionMissed=0,withQueue=0,withMap=0;
  const reasons={hidden:0,scene:0,pause:0};
  let previousPulse,longestPulse=0,pulses=0,count=0,transitions=0,maxPause=0;
  const observers=[];
  let heap,heapAt;
  let observed=false,loaf=false,closed=false,interrupted,pauses=0,pausedMs=0;

  // Long Task entries may arrive before or after their RAF. Keep the overlap
  // with the interval, never the full duration of a task crossing a boundary.
  function overlap(gap,{start,end,kind,label,owner}){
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
      if(owner)gap[kind+'Owner']=owner;
      else if(gap[kind+'Owner'])delete gap[kind+'Owner'];
    }
  }
  function record(start,end,kind,label,owner){
    if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)return;
    const item={start,end,kind,label,owner};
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
  function collect(entries,offset,parent,clicks){
    if(closed)return;
    for(const entry of entries){
      if(entry.entryType==='event'){
        // Exclude input delay before dispatch, GPU wait and presentation.
        // An event can overlap a long task, but never counts as one itself.
        if(!inputs.has(entry.name)||!(entry.processingEnd-entry.processingStart>=1))continue;
        const action=entry.name==='click'&&(clicks.get(entry.startTime)||clickAction(entry.target));
        record(entry.processingStart+offset,entry.processingEnd+offset,'input',action||entry.name,parent?'outer':'local');
        continue;
      }
      const start=entry.startTime+offset,end=start+entry.duration;
      if(!Number.isFinite(end)||entry.duration<50)continue;
      if(entry.entryType!=='long-animation-frame'){
        const owner=entry.name==='self'?(parent?'outer':'local'):
          !parent&&entry.name==='same-origin-ancestor'?'outer':undefined;
        record(start,end,parent?'parentTask':'task',null,owner);
        continue;
      }
      const style=entry.styleAndLayoutStart;
      if(style>0)record(style+offset,end,parent?'parentLayout':'layout');
      for(const script of entry.scripts||[]){
        const label=scriptLabel(script);
        const from=Math.max(start,script.startTime+offset),to=Math.min(end,script.startTime+offset+script.duration);
        const owner=script.window===globalThis?'local':
          script.window&&script.window===globalThis.parent?'outer':undefined;
        record(from,to,parent?'parentScript':'script',label,owner);
        // The API gives a duration but no exact location within the script.
        // Mark only its presence. Never assign all paused time to this gap.
        if(script.pauseDuration>0)record(from,to,'pausedScript',label);
        if(script.forcedStyleAndLayoutDuration>0)record(from,to,'forcedScript',label);
      }
    }
  }
  function watch(win,offset,parent){
    let observer;
    try{
      const Observer=win.PerformanceObserver;
      const types=['longtask','long-animation-frame','event'].filter(type=>Observer?.supportedEntryTypes?.includes(type));
      if(!types.length||!Number.isFinite(offset))return;
      const clicks=new Map();
      const remember=event=>{
        if(!event.isTrusted||!Number.isFinite(event.timeStamp))return;
        clicks.set(event.timeStamp,clickAction(event.target));
        if(clicks.size>16)clicks.delete(clicks.keys().next().value);
      };
      const accept=entries=>collect(entries,offset,parent,clicks);
      observer=new Observer(list=>accept(list.getEntries()));
      observer.observe({entryTypes:types});
      const listener=types.includes('event')&&typeof win.addEventListener==='function';
      if(listener)win.addEventListener('click',remember,true);
      observers.push({observer,accept,dispose(){
        if(listener)win.removeEventListener('click',remember,true);
        clicks.clear();
      }});
      observed||=types.includes('longtask');loaf||=types.includes('long-animation-frame');
    }catch{observer?.disconnect?.();}
  }
  function listen(){
    watch(globalThis,0,false);
    // The top document owns the animation timeline in some browsers.
    // Origins differ even when the iframe and parent share a main thread.
    try{
      const outer=globalThis.parent;
      if(outer&&outer!==globalThis&&outer.location.origin===globalThis.location.origin)
        watch(outer,outer.performance.timeOrigin-performance.timeOrigin,true);
    }catch{}
  }
  function flush(){
    for(const {observer,accept} of observers)try{accept(observer.takeRecords());}catch{}
  }
  function close(){
    if(closed)return;
    flush();closed=true;
    for(const {observer,dispose} of observers)try{observer.disconnect();dispose();}catch{}
    observers.length=tasks.length=0;
  }
  function memory(now,dt){
    if(heapAt!==undefined&&dt<=50&&now-heapAt<500)return;
    try{
      const bytes=performance.memory?.usedJSHeapSize;
      if(!(bytes>0&&Number.isFinite(bytes)))return;
      const change=heapAt===undefined?null:{heapDelta:bytes-heap,heapWindow:now-heapAt};
      heap=bytes;heapAt=now;
      return change;
    }catch{}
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
    clear();heapAt=undefined;previousPulse=undefined;tasks.length=0;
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
    const memorySample=memory(now,dt);
    if(interrupted){
      // Report a single boundary even if hide, stop and return all signalled it.
      if(dt>0){pauses++;pausedMs+=dt;maxPause=Math.max(maxPause,dt);reasons[interrupted]++;}
    }else if(dt>0){
      const lost=sample.fps===priorFps?missedFrames(dt,sample.fps):0;
      if(same){
        if(dt>50)count++;else if(lost)short++;
        missed+=lost;
        if(dt>50)longLoss+=lost;
        else shortLoss+=lost;
        if(notes.queue)withQueue+=lost;
        if(notes.map)withMap+=lost;
      }else{
        if(dt>50)transitions++;else if(lost)shortTransitions++;
        transitionMissed+=lost;
      }
      const list=dt>50?peaks:brief,limit=dt>50?PEAKS:BRIEF;
      if((lost||dt>50)&&(list.length<limit||dt>list.at(-1).ms)){
        const gap={...memorySample,pulse:priorPulse,measured:priorTime-measuredFrom,start:priorTime,end:now,ms:dt,phase,from:priorPhase,transition:!same,steady,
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
    priorPulse=sample.pulse;priorTime=now;priorPhase=phase;priorCPU=cpu;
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
    // Both observers may report the same task and can arrive after the
    // frame. Keep the longest overlap, distinct from a missing pulse or
    // elapsed queue wait. None of these durations should be added.
    const publicGap=({start,end,readback,stages,...data})=>({...data,at:start-origin,gpu:readback?.ms??null,
      mainThreadMs:observed?Math.max(data.task,data.parentTask||0):null,stages:{...stages}});
    return {count,shortLoss,longLoss,transitions,pauses,pausedMs,maxPause,reasons:{...reasons},observed,loaf,
      short,missed,shortTransitions,transitionMissed,withQueue,withMap,
      peaks:peaks.map(publicGap),brief:brief.map(publicGap)};
  }
  return {pulse,note,queue,stage,interrupt,frame,read,close};
}
