import {afterEach,expect,it,vi} from 'vitest';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {showReport} from '../features/map/prometheus/measurement-ui.js';

afterEach(()=>vi.unstubAllGlobals());

function submit(m,now,extra={}){
  const {phase='action',clip='clip',camera='fight',actors=3,width=1888,
    software=false,drain,resize,cpu=1}=extra;
  m.scenePulse(now);
  const s=m.sceneSample(phase,clip,now,60);
  Object.assign(s,{camera,drain,resize,software,round:extra.round,movement:extra.movement,start:performance.now()-cpu});
  m.sceneFrame(s,'WebGPU',width,1888,actors);
  return s;
}

it('keeps the entire 1866.6 ms stall and distinguishes a late RAF from repeated queue waits',()=>{
  const results=[];
  for(const stalled of ['queue','pulse']){
    const m=frameMeter();
    m.start();
    submit(m,0);submit(m,33.4);
    if(stalled==='queue')for(let i=1;i<=111;i++){
      m.scenePulse(33.4+i*1000/60);
      m.sceneNote('queue');
    }
    submit(m,1900);
    const report=m.stop();
    const [gap]=report.gaps.peaks;
    expect(report.scene[0].interval.max).toBeCloseTo(1866.6,6);
    expect(report.gaps.count).toBe(1);
    expect(gap.ms).toBeCloseTo(1866.6,6);
    expect(gap.queue).toBe(stalled==='queue'?111:0);
    expect(gap.longestPulse).toBeCloseTo(stalled==='queue'?1000/60:1866.6,6);
    results.push(report.scene[0].fps);
  }
  expect(results[0]).toBe(results[1]);
});

it('relates map, size, loading and restart observations to their exact gap and omits private data',()=>{
  const m=frameMeter();m.start();
  submit(m,0,{clip:'private-1'});
  m.sceneNote('map');m.sceneNote('assets');m.sceneNote('empty');m.sceneNote('restart');
  m.sceneNote('private-2');m.sceneNote('__proto__');
  submit(m,124,{clip:'private-1',actors:4,width:1870});
  submit(m,226,{clip:'private-1',actors:4,width:1870});
  const r=m.stop();
  expect(r.gaps.peaks[0]).toMatchObject({map:1,assets:1,empty:1,resize:1,changed:true,restart:1});
  expect(r.gaps.peaks[1]).toMatchObject({map:0,assets:0,empty:0,resize:0,changed:false,restart:0});
  expect(JSON.stringify(r)).not.toContain('private');
});

it('reports phase and clip boundaries separately from true interruptions and steady intervals',()=>{
  const m=frameMeter();m.start();
  submit(m,0);submit(m,50);
  submit(m,500,{phase:'duel'});submit(m,850,{phase:'duel',clip:2});
  m.sceneNote('assets');m.interrupt('hidden');m.interrupt('pause');
  submit(m,6000);submit(m,6260);
  const r=m.stop();
  expect(r.gaps).toMatchObject({count:1,transitions:2,pauses:1,pausedMs:5150,maxPause:5150,reasons:{hidden:1,pause:0}});
  expect(r.gaps.peaks.map(p=>[p.ms,p.steady,p.transition])).toEqual([
    [450,false,true],[350,false,true],[260,true,false]]);
  expect(r.gaps.peaks[2].assets).toBe(0);
  expect(r.scene[0].interval.max).toBe(260);
  expect(r.scene[0].steady.over50).toBe(1);
  expect(r.scene[1].interval).toBeNull();
});

it('uses only the prior submission for a delayed GPU result, keeping an unsampled gap unknown',async()=>{
  const m=frameMeter();m.start();
  const first=submit(m,0,{cpu:22,drain:async()=>first.receiveGPU(57)});
  submit(m,64);
  const last=submit(m,123,{drain:async()=>last.receiveGPU(88)});
  const before=m.snapshot();
  const r=await m.finish();
  expect(before.gaps.peaks[0].gpu).toBeNull();
  expect(r.gaps.peaks[0].cpu).toBeGreaterThanOrEqual(22);
  expect(r.gaps.peaks.map(g=>g.gpu)).toEqual([57,null]);
  expect(r.scene[0].gpu.max).toBe(88);
});

it('matches only overlapping long tasks even if reported before, after or at the end of a capture',()=>{
  let onRecords,drain=[],stops=0,starts=0;
  vi.stubGlobal('PerformanceObserver',class{
    static supportedEntryTypes=['longtask'];
    constructor(fn){onRecords=records=>fn({getEntries:()=>records});}
    observe(options){expect(options.entryTypes).toEqual(['longtask']);starts++;}
    takeRecords(){return drain.splice(0);}
    disconnect(){stops++;}
  });
  const m=frameMeter();
  m.scenePulse(1);m.sceneNote('map');
  expect(starts).toBe(0);
  m.start();submit(m,100);
  onRecords([{startTime:75,duration:80,name:'private-url'}]);
  submit(m,200);
  submit(m,290);
  onRecords([{startTime:206,duration:55.5}]);
  submit(m,373);
  drain=[{startTime:309,duration:90}];
  const r=m.stop();
  expect(r.gaps.peaks.map(g=>g.task)).toEqual([55,55.5,64]);
  expect(r.gaps.peaks.map(g=>g.mainThreadMs)).toEqual([55,55.5,64]);
  expect(r.gaps.observed).toBe(true);
  expect(stops).toBe(1);
  onRecords([{startTime:110,duration:87}]);
  expect(m.snapshot()).toEqual(r);
  expect(JSON.stringify(r)).not.toContain('private');
});

it('bounds the detail list while counting every slow interval and preserving the worst after the ring rolls',()=>{
  vi.stubGlobal('PerformanceObserver',class{
    static supportedEntryTypes=['longtask'];
    observe(){throw Error('disabled');}
  });
  const m=frameMeter();m.start();
  submit(m,0);submit(m,1866.6);
  for(let i=1;i<=7300;i++)submit(m,1866.6+75*i);
  const r=m.stop();
  expect(r.gaps.observed).toBe(false);
  expect(r.gaps.count).toBe(7301);
  expect(r.scene[0].over50).toBe(7301);
  expect(r.gaps.peaks).toHaveLength(24);
  expect(r.gaps.peaks[0].ms).toBe(1866.6);
  m.start();
  expect(m.stop().gaps.peaks).toHaveLength(0);
});

function reportText(report){
  let all='';
  const el=()=>({style:{},append(){},insertRow:el,set textContent(value){all+=value+'\n';}});
  vi.stubGlobal('document',{createElement:el});
  showReport(el(),report,{mode:'film3d'});
  return all;
}
it('shows only observed round and movement boundaries, without actor names or IDs',()=>{
  const m=frameMeter();m.start();
  submit(m,0,{round:2,movement:'private-id'});
  submit(m,100,{round:3,movement:'evalin'});
  submit(m,250,{round:3,movement:'lyra'});
  submit(m,1566.5,{round:3,movement:'lyra'});
  const report=m.stop();
  expect(report.gaps.peaks[0]).toMatchObject({fromRound:3,round:3,fromMovement:'lyra',movement:'lyra'});
  expect(JSON.stringify(report)).not.toContain('private-id');
  const ui=reportText(report);
  expect(ui).toContain('Runda 3 · Lyra i rörelse');
  expect(ui).toContain('Runda 2 → 3 · Evalin i rörelse efter avbrottet');
  expect(ui).toContain('Evalin i rörelse före avbrottet · Lyra i rörelse efter avbrottet');
});

it.each([['stress',false],['stress',true],['action',true]])('never declares parity for %s or software=%s', (phase,software)=>{
  const m=frameMeter();m.start();
  for(let i=0;i<240;i++)submit(m,i*1000/60,{phase,software,actors:8});
  m.sceneNote('map');
  submit(m,4150,{phase,software,actors:8});
  const ui=reportText(m.stop());
  expect(ui).not.toContain('uppnådda');
  expect(ui).toContain('Längsta bildintervall');
  expect(ui).toContain('kartlagret ersattes');
  expect(ui).toContain('GPU-prov saknas');
  if(phase==='stress'){
    expect(ui).toContain('Åttafigursprov');
    expect(ui).not.toContain('Ingen duell');
  }
});

it('counts short hitches and missed submissions across the full run at the nominal rate',()=>{
  const m=frameMeter();m.start();
  let time=0;
  submit(m,time);
  for(const ms of [16.7,33.3,50,100]){
    if(ms===33.3){m.sceneNote('map');m.sceneNote('queue');}
    submit(m,time+=ms);
  }
  for(let i=0;i<7300;i++)submit(m,time+=1000/59.94);
  const r=m.stop();
  expect(r.scene[0]).toMatchObject({over50:1,short:2,missed:8,longest:100});
  expect(r.scene[0].interval.max).toBeLessThan(17);
  expect(r.scene[0].steady).toMatchObject({over50:0,short:0,missed:0});
  expect(r.gaps).toMatchObject({missed:8,short:2,withMap:1,withQueue:1,transitionMissed:0});
  expect(r.gaps.brief.map(g=>g.missed)).toEqual([2,1]);
  expect(r.gaps.peaks[0].missed).toBe(5);
  const text=reportText(r);
  expect(text).toContain('Korta hack upp till 50 ms · 2');
  expect(text).toContain('längsta intervall i hela gruppen 100,0 ms');
});

it('does not count intentional 30 fps pacing, tab pauses or phase transitions as in-group losses',()=>{
  const m=frameMeter();m.start();
  const idle=now=>m.sceneFrame(m.sceneSample('idle',null,now,30),'WebGPU',100,100,2);
  idle(0);idle(33.34);idle(66.67);
  submit(m,300); // different target rate, report the gap without a lost-frame estimate
  submit(m,333.33,{phase:'duel'});
  submit(m,400,{phase:'duel',clip:2});
  m.interrupt('hidden');submit(m,10000);
  const r=m.stop();
  expect(r.scene.every(row=>!row.missed&&!row.short)).toBe(true);
  expect(r.gaps).toMatchObject({missed:0,short:0,transitionMissed:4,transitions:2,shortTransitions:1,pauses:1});
  expect(r.gaps.peaks[0].missed).toBeNull();
});

it('retains a bounded, separate selection of brief gaps including the round, without requiring a 50 ms stop',()=>{
  const m=frameMeter();m.start();
  for(let i=0;i<101;i++)submit(m,33*i,{round:3,movement:'evalin'});
  const r=m.stop();
  expect(r.gaps).toMatchObject({missed:100,short:100,peaks:[]});
  expect(r.gaps.brief.length).toBe(12);
  expect(reportText(r)).toContain('Runda 3 · Evalin i rörelse');
});

it('correlates synchronous stages and GPU pressure observations but never adds up overlapping causes',()=>{
  const m=frameMeter();
  m.stage('reach',0,10);m.sceneQueue(20);
  m.start();submit(m,10);
  m.stage('boardSync',18,49);m.stage('reach',20,32);m.stage('private-name',15,200);
  m.sceneNote('queue');m.sceneQueue(12,true);
  submit(m,43);m.sceneNote('queue');m.sceneQueue(20);submit(m,111);
  m.sceneQueue(-5);m.sceneQueue(NaN);
  const r=m.stop();
  expect(r.stages.reach.max).toBe(12);
  expect(r.stages.boardSync.count).toBe(1);
  expect(JSON.stringify(r)).not.toContain('private-name');
  expect(r.queue).toEqual({count:2,total:32,max:20,approximate:1});
  expect(r.gaps.brief[0]).toMatchObject({stage:25,stageName:'boardSync',queueMs:12,queueApproximate:true});
  expect(r.gaps.brief[0].stages).toEqual({boardSync:25,reach:12});
  expect(r.gaps.peaks[0]).toMatchObject({stage:6,stageName:'boardSync',queueMs:20,queueApproximate:false});
  expect(reportText(r)).toContain('observerad kötid cirka 12,0 ms');
  expect(reportText(r)).toContain('Räckviddsberäkning 12,0 ms');
  m.start();
  expect(m.snapshot()).toMatchObject({queue:{count:0,total:0},stages:{}});
  expect(Object.keys(m.stop().stages)).toEqual([]);
});

it('uses only safe script labels from overlapping long animation frames, independently of long tasks',()=>{
  let send;
  vi.stubGlobal('PerformanceObserver',class{
    static supportedEntryTypes=['long-animation-frame','longtask'];
    constructor(fn){send=records=>fn({getEntries:()=>records});}
    observe(options){expect(options.entryTypes).toContain('long-animation-frame');}
    takeRecords(){return [];}
    disconnect(){}
  });
  const script=(sourceFunctionName,startTime,duration,invokerType='event-listener')=>({
    sourceFunctionName,startTime,duration,invokerType,sourceURL:'private-url',invoker:'private-invoker'
  });
  const m=frameMeter();m.start();
  submit(m,0);submit(m,90);submit(m,120);
  send([{entryType:'longtask',startTime:5,duration:72},
    {entryType:'long-animation-frame',startTime:0,duration:150,scripts:[
      script('private',0,8),script('combatReachableHexes',40,62),script('private-token',102,45)
    ]}]);
  submit(m,180);
  send([{entryType:'long-animation-frame',startTime:128,duration:70,scripts:[
    script('constructor',130,55,'private-kind')
  ]}]);
  const r=m.stop();
  expect(r.gaps).toMatchObject({loaf:true,observed:true});
  expect(r.gaps.peaks[0]).toMatchObject({task:72,script:50,scriptName:'combatReachableHexes'});
  expect(r.gaps.brief[0]).toMatchObject({task:0,script:18,scriptName:'event-listener'});
  expect(r.gaps.peaks[1]).toMatchObject({script:50,scriptName:'unknown'});
  expect(JSON.stringify(r)).not.toMatch(/private|constructor/);
  expect(reportText(r)).toContain('combatReachableHexes');
});

it('aligns the parent timeline, reports synchronous pauses and discards private labels',()=>{
  let send;
  const disconnect=vi.fn(),location={origin:'https://example.test'};
  vi.stubGlobal('location',location);
  vi.stubGlobal('parent',{location,performance:{timeOrigin:performance.timeOrigin-500},PerformanceObserver:class{
    static supportedEntryTypes=['longtask','long-animation-frame'];
    constructor(fn){send=entries=>fn({getEntries:()=>entries});}
    observe(){}
    takeRecords(){return [];}
    disconnect=disconnect;
  }});
  const m=frameMeter();m.start();submit(m,100);
  m.sceneNote('db');m.sceneNote('refresh');m.sceneNote('poll');
  m.stage('dbParse',120,145);
  submit(m,2633.3);
  send([{entryType:'longtask',startTime:604,duration:2526.8,name:'self'},
    {entryType:'long-animation-frame',startTime:600,duration:2530,styleAndLayoutStart:3100,scripts:[
      {window:globalThis.parent,sourceFunctionName:'private-name',invokerType:'private-id',startTime:608,duration:2000,pauseDuration:123},
      {sourceFunctionName:'loadActiveCombat',startTime:2700,duration:350,forcedStyleAndLayoutDuration:50}]}]);
  const r=m.stop(),g=r.gaps.peaks[0];
  expect(g.parentTask).toBeCloseTo(2526.8);
  expect(g.mainThreadMs).toBeCloseTo(2526.8);
  expect(g).toMatchObject({parentTaskOwner:'outer',parentScriptOwner:'outer',parentScript:2000,parentScriptName:'unknown',parentLayout:30,
    pausedScriptName:'unknown',forcedScriptName:'loadActiveCombat',db:1,refresh:1,poll:1,missed:151,stages:{dbParse:25}});
  expect(disconnect).toHaveBeenCalledOnce();
  expect(JSON.stringify(r)).not.toContain('private');
  expect(reportText(r)).toContain('synkron paus');
});
it('bounds heap changes to a sampling window and resets them across tab pauses',()=>{
  const memory={usedJSHeapSize:18*1048576};
  vi.stubGlobal('performance',{now:()=>0,memory});
  const m=frameMeter();m.start();submit(m,0);submit(m,17);
  memory.usedJSHeapSize-=1048576;
  submit(m,1500);m.interrupt('hidden');submit(m,3000);
  memory.usedJSHeapSize+=2097152;submit(m,3200);
  const r=m.stop();
  expect(r.gaps.peaks[0]).toMatchObject({heapDelta:-1048576,heapWindow:1500});
  expect(r.gaps.peaks[1]).toMatchObject({heapDelta:2097152,heapWindow:200});
  expect(reportText(r)).toContain('minnesstädning');
});
it('drains independent camera samples without adding a frame to the map or leaking into a new run',async()=>{
  const m=frameMeter();m.start();
  submit(m,10);const aux=m.secondSample();aux.drain=async()=>aux.receiveGPU(6);
  m.secondFrame(aux,640,480);m.secondYield();m.secondBusy();m.release('equipment');m.release('private');
  submit(m,26.67);
  const done=m.finish();m.start();
  const r=await done;
  expect(r.camera2).toMatchObject({frames:1,width:640,height:480,busy:1,yielded:1,gpu:{median:6}});
  expect(r.releases).toEqual({equipment:1});
  expect(r.scene).toHaveLength(1);
  expect(r.scene[0]).toMatchObject({frames:2,gpu:null});
  expect(reportText(r)).toContain('Kamera 2 · separat mätning');
  expect(m.stop().camera2).toBeNull();
});

it('measures moving camera 2 submissions across pressure, excluding rest, gallery and tab pauses',()=>{
  const m=frameMeter();m.start();
  function frame(t,moving=true,rate=60){
    m.secondFrame(m.secondSample(t,moving,rate),640,480);
  }
  frame(10);frame(27);m.secondYield();frame(77,true,30);
  frame(110,false,15);frame(1000);m.secondBreak();frame(2000);
  m.interrupt('hidden');frame(5000);frame(5017);
  const r=m.stop();
  expect(r.camera2.motion.interval).toMatchObject({count:3,median:17,max:50});
  expect(r.camera2.motion.fps).toBeCloseTo(3000/84);
  expect(r.scene).toHaveLength(0);
  expect(reportText(r)).toContain('Bildintervall i rörelse');
});

it('counts rendered camera 2 profiles and geometry per backend independently of the board and rate',()=>{
  const m=frameMeter();m.start();
  const frame=(now,cameraMax,backend,triangles,drawn,software=false)=>{
    const sample=m.secondSample(now,true,cameraMax?30:60);
    m.secondFrame(Object.assign(sample,{cameraMax,backend,triangles,drawn,software}),800,600);
  };
  frame(10,true,'WebGPU',10728652,7);
  const first=m.snapshot();
  frame(43,true,'WebGPU',9876543,1);
  m.secondBreak();
  frame(500,false,'WebGPU',234567,2);
  m.secondBreak();
  frame(1500,true,'WebGL2',9567890,1,true);
  const r=m.stop();
  expect(first.camera2.profiles[0].frames).toBe(1);
  expect(r.camera2.frames).toBe(4);
  expect(r.camera2.motion.interval.count).toBe(1);
  expect(r.camera2.profiles).toEqual([
    {mode:'max3d',backend:'WebGPU',software:false,frames:2,peakTriangles:10728652,drawnAtPeak:7},
    {mode:'real3d',backend:'WebGPU',software:false,frames:1,peakTriangles:234567,drawnAtPeak:2},
    {mode:'max3d',backend:'WebGL2',software:true,frames:1,peakTriangles:9567890,drawnAtPeak:1}
  ]);
  const ui=reportText(r);
  expect(ui).toMatch(/MAX · WebGPU · 2 bilder · som mest 10\s728\s652 figurtrianglar \(7 figurer\)/);
  expect(ui).toContain('Realism · WebGPU · 1 bild');
  expect(ui).toContain('MAX · WebGL2 · mjukvarurendering · 1 bild');
  expect(ui).toContain('alla lägen tillsammans');
});

it('does not infer camera 2 quality or geometry from a delayed, unlabelled or invalid sample',()=>{
  const m=frameMeter();m.start();
  const old=Object.assign(m.secondSample(0,true,60),{cameraMax:true,backend:'WebGPU'});
  m.interrupt('hidden');m.secondFrame(old,960,720);
  m.secondFrame(Object.assign(m.secondSample(10,true,60),{backend:'private-id',triangles:NaN}),640,480);
  const r=m.stop();
  expect(r.camera2.profiles).toMatchObject([{mode:null,backend:null,frames:1,peakTriangles:null}]);
  expect(JSON.stringify(r)).not.toContain('private-id');
  const ui=reportText(r);
  expect(ui).toContain('Okänd profil');
  expect(ui).not.toContain('figurtrianglar');
});

it('distinguishes pulse stalls, elapsed map waits and lens slots, including late task records',()=>{
  let send;
  vi.stubGlobal('PerformanceObserver',class{
    static supportedEntryTypes=['longtask'];
    constructor(fn){send=entries=>fn({getEntries:()=>entries});}
    observe(){}
    takeRecords(){return [];}
    disconnect(){}
  });
  const m=frameMeter();m.start();submit(m,0);
  m.scenePulse(20);m.sceneNote('queue');
  m.secondBusy();m.secondBusy();
  m.secondFrame(Object.assign(m.secondSample(20,true,60),{independent:true}),600,450);
  m.scenePulse(40);m.sceneQueue(35);submit(m,60);
  const before=m.snapshot();
  submit(m,160);
  send([{startTime:65,duration:84,name:'private-url'}]);
  const r=m.stop();
  expect(before.gaps.peaks[0].mainThreadMs).toBe(0);
  expect(r.gaps.peaks).toMatchObject([
    {ms:100,longestPulse:100,mainThreadMs:84,queue:0,queueMs:0,camera2Busy:0,independent:0},
    {ms:60,longestPulse:20,mainThreadMs:0,queue:1,queueMs:35,camera2Busy:2,independent:1}
  ]);
  expect(r.events.queue).toBe(1);
  expect(r.camera2).toMatchObject({busy:2,independent:1,yielded:0});
  const ui=reportText(r);
  expect(ui).toContain('Mer än 50 ms mellan bildpulser · 1. Observerad kötid för kartan · 1.');
  expect(ui).toContain('Överlapp med lång uppgift på huvudtråden · 1.');
  expect(ui).toContain('1 bild medan kartkön var upptagen');
  expect(ui).toContain('Egen kö upptagen vid 2 ritförsök');
  expect(ui).not.toContain('företräde');
  expect(JSON.stringify(r)).not.toContain('private');
});

it('splits shared and separate WebGPU devices and reports extras from each profile’s actual peak',()=>{
  const m=frameMeter();m.start();
  function frame(t,paired,triangles,extras,backgroundTriangles){
    m.secondFrame(Object.assign(m.secondSample(t,true,60),
      {backend:'WebGPU',cameraBase:true,paired,triangles,drawn:4,extras,backgroundTriangles}),600,450);
  }
  frame(0,true,900,2,200);
  frame(17,true,850,3,300);
  frame(34,false,700,1,160);
  frame(51,false,750,'private-id',NaN);
  const r=m.stop();
  expect(r.camera2.profiles).toMatchObject([
    {paired:true,frames:2,peakTriangles:900,extrasAtPeak:2,backgroundTrianglesAtPeak:200},
    {frames:2,peakTriangles:750}
  ]);
  expect(r.camera2.profiles[1].extrasAtPeak).toBeUndefined();
  expect(JSON.stringify(r)).not.toContain('private');
  const ui=reportText(r);
  expect(ui).toContain('BAS · WebGPU');
  expect(ui).toContain('2 statister med 200 trianglar');
  expect(ui).toContain('samma WebGPU-enhet som kartan');
  expect(ui).toContain('separat WebGPU-enhet');
});

it('keeps the longest moving lens interval after rolling the percentile window and excludes pauses',()=>{
  const m=frameMeter();m.start();
  const frame=t=>m.secondFrame(m.secondSample(t,true,60),600,450);
  frame(0);frame(950);m.secondBreak();
  for(let i=0;i<7300;i++)frame(4000+17*i);
  const r=m.stop();
  expect(r.camera2.motion).toMatchObject({over50:1,longest:950,interval:{count:7300,samples:7200,max:17}});
  expect(reportText(r)).toContain('längsta 950,0 ms');
  expect(r.gaps.count).toBe(0);
});

it('separates worker replies from input stalls without exposing DOM text, ids or URLs',()=>{
  let send;
  vi.stubGlobal('PerformanceObserver',class{
    static supportedEntryTypes=['long-animation-frame'];
    constructor(fn){send=entry=>fn({getEntries:()=>[entry]});}
    observe(){}
    takeRecords(){return [];}
    disconnect(){}
  });
  const m=frameMeter();m.start();submit(m,0);
  for(const [i,invoker] of ['Worker.onmessage','BUTTON#private.onclick','Window.onmessage','Window.onprivate'].entries()){
    submit(m,(i+1)*100);
    send({entryType:'long-animation-frame',startTime:i*100,duration:90,scripts:[
      {sourceFunctionName:'private',invokerType:'event-listener',invoker,sourceURL:'private',startTime:i*100,duration:85}
    ]});
  }
  const r=m.stop();
  expect(r.gaps.peaks.map(p=>p.scriptName).sort()).toEqual(['control','event-listener','message','workerMessage']);
  expect(JSON.stringify(r)).not.toContain('private');
  expect(reportText(r)).toContain('svar från bakgrundstråd');
});
