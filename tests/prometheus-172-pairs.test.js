import {afterEach,expect,it,vi} from 'vitest';
import {pairBudget,submissionGate} from '../features/map/prometheus/pixi-timing.js';
import {nextPair,pairStep} from '../features/map/prometheus/pair-clock.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {showReport} from '../features/map/prometheus/measurement-ui.js';
import {battleCadence,battleVerdict} from '../features/map/prometheus/battle-cadence.js';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

it('bounds overlap to a trailing lens and one fresh pair and cannot wake on only a board receipt',async()=>{
  const ready=[],budget=pairBudget(true);
  const device={queue:{onSubmittedWorkDone:()=>new Promise(r=>ready.push(r))}};
  const map=submissionGate(device,null,null,null,budget);
  const lens=submissionGate(device,null,null,null,budget,true);
  const send=()=>{expect(map.canDraw()).toBe(true);map.submitted();expect(lens.canDraw()).toBe(true);lens.submitted();};
  send();
  const first=vi.fn();
  expect(map.canDraw(first)).toBe(false);
  ready[0]();await Promise.resolve();
  expect(first).toHaveBeenCalledOnce();
  send();
  expect(map.state()).toMatchObject({maps:1,lenses:2});
  const wake=vi.fn();
  expect(map.canDraw(wake)).toBe(false);
  ready[2]();await Promise.resolve();
  expect(wake).not.toHaveBeenCalled();
  ready[1]();await Promise.resolve();
  expect(wake).toHaveBeenCalledOnce();
  send();
  map.detach();
  ready.slice(3).forEach(f=>f());await Promise.resolve();
  expect(map.canDraw()).toBe(true);
});

// Replay the same acknowledgement schedule for each policy. This is a
// stress test of admission and recovery, not a graphics benchmark.
function replay(split,overlap,retry){
  const budget=pairBudget(overlap);
  let stamp=0,sent=0,recovered=0,peak=0,delay=0;
  const jobs=[];
  function device(){
    let last=0;
    return {queue:{onSubmittedWorkDone:()=>({then(done){last=Math.max(last,stamp+delay);jobs.push({at:last,done});}})}};
  }
  const gpu=device(),map=submissionGate(gpu,null,null,null,budget);
  const lens=submissionGate(split?device():gpu,null,null,null,budget,true);
  function until(t){
    while(jobs.length){
      jobs.sort((a,b)=>a.at-b.at);
      if(jobs[0].at>t)break;
      const task=jobs.shift();stamp=task.at;task.done();
    }
    stamp=t;
  }
  for(let i=0;i<3600;i++){
    const now=i*pairStep;
    until(now);
    let used=false;
    function draw(){
      if(used||stamp-now>=6||!map.canDraw())return;
      used=true;
      delay=6;map.submitted();
      if(!lens.canDraw())throw Error('Missing close-up');
      delay=i%16===0?24:i%16===8?19:10;
      lens.submitted();
      sent++;peak=Math.max(peak,jobs.length);
      if(stamp>now)recovered++;
    }
    if(map.canDraw(retry?draw:null))draw();
  }
  until(61000);
  return {sent,recovered,peak};
}
it('compares identical simulated 60 Hz runs, including waits inside and outside the retry window',()=>{
  expect(replay(false,false,false)).toEqual({sent:3150,recovered:0,peak:2});
  expect(replay(false,false,true)).toEqual({sent:3375,recovered:225,peak:2});
  for(const split of [true,false])for(const retry of [true,false]){
    expect(replay(split,true,retry)).toEqual({sent:3600,recovered:0,peak:3});
  }
});

it.each([60,75,90,120,144])('keeps phase and skips obsolete slots after an isolated stall at %i Hz',hz=>{
  let due=0,after=0;
  for(let i=0;i<10*hz;i++){
    const now=1000*i/hz;
    if(i===2*hz||now+1<due)continue;
    due=nextPair(now,due);
    expect(due).toBeGreaterThan(now+1);
    if(now>=3000)after++;
  }
  expect(after).toBe(420);
});

it('measures submission, separate out-of-order receipts, shadow layers and gaps from one clock',async()=>{
  let t=1000;
  vi.spyOn(performance,'now').mockImplementation(()=>t);
  const m=frameMeter();
  m.start();
  function start(now,maps,lenses){
    t=now+1;
    const frame=m.sceneSample('action',1,now,60);
    m.sceneSlots({maps,lenses,overlap:true},'overlap');
    return frame;
  }
  function both(s,constrained=false){
    const now=s.now;
    t=now+4;
    Object.assign(s,{submittedAt:now+3,boardProfile:'film3d',retryEnabled:true,drain:async()=>{}});
    m.sceneFrame(s,'WebGPU',1888,1888,2);
    m.secondDue(now,true,60);
    const v=m.secondSample(now,true,60);
    t=now+6;
    Object.assign(v,{backend:'WebGPU',paired:true,constrained,submittedAt:now+5,drain:async()=>{}});
    m.secondFrame(v,706,528);
    return v;
  }
  const a=start(1010,0,0),b=both(a);
  t=1018;a.onComplete();
  a.receiveShadowGPU(1.3,0);a.receiveShadowGPU(.35,1);a.receiveShadowGPU(-1,0);
  b.receiveShadowGPU(.25,0);
  const c=start(1027,0,1),d=both(c,true);
  t=1034;d.onComplete();t=1035;b.onComplete();t=1036;c.onComplete();c.onComplete();
  start(1044,1,1);m.sceneNote('queue');
  const e=start(1060,0,1);
  m.sceneNote('queue');t=1063;
  const s=m.sceneSample('action',1,1060,60,e),v=both(s);
  t=1070;s.onComplete();v.onComplete();
  const x=start(1160,0,0),y=both(x);
  const pending=m.finish();t=1171;x.onComplete();y.onComplete();
  const result=await pending;
  expect(result.gaps).toMatchObject({shortLoss:1,longLoss:5});
  expect(result.gaps.peaks[0]).toMatchObject({measured:60,pulse:4});
  expect(result.scene[0]).toMatchObject({sunPass:{max:1.3},firePass:{max:.35}});
  expect(result.camera2.sunPass).toMatchObject({max:.25});
  expect(result.delivery.trace).toMatchObject({mode:'overlap',limitedMotion:1,short:1,long:1,
    recovered:1,waitingBoth:1,waitingLens:1,overlapped:2,
    mapSubmit:{count:4,max:3},lensSubmit:{count:4,max:5},mapDone:{count:4,max:11},lensDone:{count:4,max:25}});
  expect(result.delivery.trace.receipts[0]).toMatchObject({at:10,pulse:1,lensDone:25,mapDone:8});
  expect(result.delivery.trace.worst[0]).toMatchObject({at:160,pulse:5,ms:100,mapDone:11,lensDone:11});
  expect(battleVerdict(result)).not.toBe('within');
  let text='';
  const el=()=>({style:{},append(){},insertRow:el,set textContent(value){text+=value+'\n';}});
  vi.stubGlobal('document',{createElement:el});
  showReport(el(),result,{mode:'film3d'});
  expect(text).toContain('Puls 1 vid 0,010 s');
  expect(text).toContain('solens skuggpass');
  expect(text).toContain('eldens skuggpass');
  expect(text).not.toMatch(/NaN|undefined/);
});

it.each(['sync','async'])('releases the separate camera’s failed fences without false receipts (%s)',async mode=>{
  const budget=pairBudget(true),failed=vi.fn(),accepted=vi.fn();
  const map=submissionGate({queue:{}},null,failed,null,budget);
  const lens=submissionGate({queue:{onSubmittedWorkDone(){
    const error=Error('lost lens');
    if(mode==='sync')throw error;
    return Promise.reject(error);
  }}},null,failed,null,budget,true);
  lens.submitted(accepted);lens.submitted(accepted);
  lens.destroy();
  await Promise.resolve();
  expect(failed).toHaveBeenCalledTimes(2);
  expect(accepted).not.toHaveBeenCalled();
  expect(map.state().lenses).toBe(0);
  expect(map.canDraw()).toBe(true);
});

it.each([59.94,60,60.01])('does not turn sub-millisecond jitter into regular doubled frames at %d Hz',hz=>{
  let due=0,last=0,slow=0;
  for(let i=0;i<60*hz;i++){
    const now=1000*i/hz+.35*Math.sin(1.117*i);
    if(now+1<due)continue;
    due=nextPair(now,due);
    if(now-last>25)slow++;
    last=now;
  }
  expect(slow).toBeLessThanOrEqual(hz>60?1:0);
});

it('reports only scheduled queue modes and identifies mixed camera runs',()=>{
  const series=()=>({add(){},read(){}});
  const ledger=battleCadence(series);
  const lens=(now,policy,active)=>{
    ledger.pulse(now);
    ledger.slots({maps:0,lenses:0},policy);
    ledger.due(now,active);
  };
  lens(100,'overlap',true);
  lens(117,'overlap',true);
  lens(134,'separate',false);
  ledger.end();
  expect(ledger.read().trace.mode).toBe('overlap');
  lens(200,'split',true);
  ledger.end();
  expect(ledger.read().trace.mode).toBe('mixed');
});
