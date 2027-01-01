import {afterEach,expect,it,vi} from 'vitest';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {battleVerdict} from '../features/map/prometheus/battle-cadence.js';
import {pairBudget,submissionGate,maxUpload} from '../features/map/prometheus/pixi-timing.js';
import {presentationCounts} from '../features/map/prometheus/combat-presentation.js';
import {textureTrace,stageTexture} from '../features/map/prometheus/texture-trace.js';

afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});

function rehearsal(){
  let time=0;
  vi.spyOn(performance,'now').mockImplementation(()=>time);
  const m=frameMeter();
  m.start();
  function frame(t,{map=true,lens=true,blocked=false,retry=false,wait=0,work=8,hardware=true,
    complete=true,independent=false,idle=false,constrained=false}={}){
    time=t;
    m.scenePulse(t);
    let s=m.sceneSample('action',null,t,60);
    if(blocked||retry)m.sceneNote('queue');
    if(retry){
      time+=wait;
      s=m.sceneSample('action',null,t,60,s);
    }
    Object.assign(s,{boardProfile:'film3d',terrainTier:'3d',objectTier:'3d',retryEnabled:true,software:!hardware});
    if(map)m.sceneFrame(s,'WebGPU',1888,1888,5);
    if(!blocked||lens)m.secondDue(t,!idle,idle?15:60);
    const v=m.secondSample(t,!idle,idle?15:60);
    Object.assign(v,{backend:'WebGPU',software:!hardware,cameraMax:false,cssWidth:353,cssHeight:264,independent,constrained});
    if(lens)m.secondFrame(v,706,528);
    const finish=()=>{
      time+=work;
      if(map)s.onComplete();
      if(lens)v.onComplete?.();
    };
    if(complete)finish();
    return finish;
  }
  return {m,frame};
}

it('keeps the original start across retries and includes all four delivery outcomes',()=>{
  const {m,frame}=rehearsal();
  frame(10,{retry:true,wait:4,work:9});
  frame(27,{map:false,blocked:true,lens:false});
  frame(44,{map:false,independent:true,blocked:true});
  frame(61,{lens:false});
  frame(78,{idle:true});
  const result=m.stop();
  expect(result.delivery).toMatchObject({planned:4,board:2,lens:2,neither:1,both:1,retried:1,
    inferred:1,independent:1,latency:{count:1,max:13}});
  expect(result.pairs).toMatchObject({submitted:1,cost:{count:1,max:13}});
  expect(battleVerdict(result)).toBe('insufficient');
});

it('collects outstanding receipts on Stop without spilling into a new run',async()=>{
  const {m,frame}=rehearsal();
  frame(5);
  const finish=frame(22,{complete:false});
  const pending=m.finish();
  finish();
  expect((await pending).pairs.cost.count).toBe(2);
  m.start();expect(m.stop().pairs).toBeUndefined();
});

it('runs 60 seconds of deterministic moving frames and rejects stalls, soft GPU and loss of detail',()=>{
  const {m,frame}=rehearsal();
  for(let i=0;i<=3600;i++)frame(100+i*1000/60);
  const clean=m.stop();
  expect(clean.delivery.fps).toBeCloseTo(60);
  expect(battleVerdict(clean)).toBe('within');
  for(const [key,value] of Object.entries({peak:500,limited:1,placeholder:1,missingSurface:1,neither:1,changes:1,fallback:1})){
    const d={...clean.delivery,[key]:value};
    if(key==='neither')d.both--;
    expect(battleVerdict({...clean,delivery:d})).not.toBe('within');
  }
  expect(battleVerdict({...clean,camera2:{...clean.camera2,profiles:[{backend:'WebGPU',software:true}]}})).toBe('insufficient');
  m.start();
  for(let i=0;i<=3600;i++)frame(65000+i*1000/60+(i>=20?90:0));
  const delayed=m.stop();
  expect(delayed.delivery.fps).toBeGreaterThan(59.5);
  expect(battleVerdict(delayed)).toBe('miss');
});

it('requires per-view P99, pulse timestamps and both follow-throughs for a passing run',()=>{
  const {m,frame}=rehearsal();
  for(let i=0;i<=3600;i++)frame(100+i*1000/60);
  const r=m.stop();
  expect(r.scene[0].interval.p99).toBeCloseTo(1000/60);
  expect(battleVerdict({...r,delivery:{...r.delivery,latency:null}})).toBe('insufficient');
  const combat={parries:[{total:1}],audit:{both:1,follow:0}};
  expect(battleVerdict({...r,combat})).toBe('miss');
  combat.audit.follow=1;
  expect(battleVerdict({...r,combat})).toBe('within');
  for(const view of [r.scene[0],r.camera2.motion]){
    const before=view.interval.p99;
    view.interval.p99=28;
    expect(battleVerdict(r)).toBe('miss');
    view.interval.p99=before;
  }
});

it('shares two slots, waits for a complete pair and cancels an obsolete blocked callback',async()=>{
  const completions=[],budget=pairBudget();
  const device={queue:{onSubmittedWorkDone:()=>new Promise(r=>completions.push(r))}};
  const board=submissionGate(device,null,null,null,budget);
  const lens=submissionGate(device,null,null,null,budget,true);
  board.submitted();
  expect(lens.canDraw()).toBe(true);
  lens.submitted();
  const wake=vi.fn();
  expect(board.canDraw(wake)).toBe(false);
  completions.shift()();await Promise.resolve();
  expect(wake).not.toHaveBeenCalled();
  completions.shift()();await Promise.resolve();
  expect(wake).toHaveBeenCalledTimes(1);
  board.submitted();board.submitted();
  expect(lens.canDraw()).toBe(false);
  expect(board.canDraw(wake)).toBe(false);
  board.detach();
  completions.forEach(fn=>fn());await Promise.resolve();
  expect(wake).toHaveBeenCalledTimes(1);
  expect(board.canDraw()).toBe(true);
});

it('keeps invisible and preexisting attacks private and counts even a confirmed defence missed by both views',()=>{
  const counts=presentationCounts();
  const mk=id=>({id,combat_id:'privateFight',round_number:1,action_type:'attack',status:'resolved',player_visible:true,
    combatant_id:'one',target_combatant_id:'two',result:{resolution_id:'private-'+id,hit_resolved:true,
      awaiting_parry:false,parry_decision:'failed',parry:{item_kind:'weapon',success:false}}});
  const s={enabled:true,motion:true,fight:{id:'privateFight',round_number:1},actors:[{id:'one'},{id:'two'}],actions:[mk('past')]};
  counts.battle(s,()=>true);
  s.actions.push(mk('new'),{...mk('hidden'),player_visible:false});
  counts.battle(s,()=>true);
  counts.battle(s,()=>true);
  const out=counts.snapshot();
  expect(out.parries[0].total).toBe(1);
  expect(out.audit).toMatchObject({expected:1,unseen:1,both:0});
  expect(JSON.stringify(out)).not.toMatch(/private|hidden|past/);
});

it('refuses contact before guard and distinguishes a recovered guard-contact sequence',()=>{
  const counts=presentationCounts();
  const cue={row:{id:'fight1',combatant_id:'a',target_combatant_id:'b',action_type:'attack'}};
  const items=t=>[{id:'a',shown:true},{id:'b',target:true,kind:'parry',shown:true,t,beat:1}];
  for(const t of [1.01,.8,1.02])counts.draw('map',cue,items(t));
  for(const t of [.8,1,1.2])counts.draw('camera',cue,items(t),null,t===1);
  expect(counts.snapshot()).toMatchObject({parries:[{map:{complete:0},camera:{complete:1,recovered:1}}],
    audit:{both:0,reverse:1,natural:0}});
});

it('records asynchronous scenery resizes with a closed vocabulary and no resource names',()=>{
  const trace=textureTrace(0);
  const s={pixelWidth:2880,pixelHeight:512,format:'bgra8unorm',uploadMethodId:'image',label:'secret'};
  trace.record(stageTexture(s,'sky'),2,50,true,false,false,true);
  trace.record(stageTexture({...s},'secret'),10,13,true,false,false,false,5);
  expect(trace.read()).toMatchObject([{part:'sky',resize:true,width:2880,ms:48},{pulse:5}]);
  expect(JSON.stringify(trace.read())).not.toContain('secret');
});

it('lets a foreground draw win a warm-up race without replacing the fresh texture',async()=>{
  const image=n=>({texture:{source:{resource:{byteLength:n},_gpuData:{},uploadMethodId:'buffer'}}});
  const first=image(8*1024*1024),second=image(1);
  const initSource=vi.fn(),r={uid:3,gpu:{device:{}},buffer:{getGPUBuffer(){}},texture:{initSource}};
  let yields=0;
  vi.stubGlobal('scheduler',{yield:async()=>{if(++yields===2)second.texture.source._gpuData[3]={gpuTexture:{}};}});
  await maxUpload(r,new AbortController().signal,()=>true,{lens:true})({children:[second,first]});
  expect(initSource).toHaveBeenCalledExactlyOnceWith(first.texture.source);
});

it('drains a prior solo board after a denied lens instead of starving every future pair',()=>{
  const b=pairBudget();
  b.submit(false);b.submit(false);
  expect(b.enter(true)).toBe(false);
  b.finish(false);
  const wake=vi.fn();
  expect(b.enter(false,wake)).toBe(false);
  b.finish(false);
  expect(wake).toHaveBeenCalledOnce();
  expect(b.enter(false)).toBe(true);
  b.submit(false);
  expect(b.enter(true)).toBe(true);
});

it('matches a submitted independent lens and early map retry once even after an interruption',()=>{
  const m=frameMeter();
  m.start();
  const first=m.sceneSample('duel',1,10,60);
  m.sceneNote('queue');
  m.secondDue(10,true,60,true);
  const lens=m.secondSample(10,true,60);
  m.secondFrame(Object.assign(lens,{independent:true,backend:'WebGPU'}),706,528);
  lens.onComplete();lens.onComplete();
  const retry=m.sceneSample('duel',1,10,60,first);
  m.sceneFrame(retry,'WebGPU',1888,1888,2);
  m.interrupt('scene');
  retry.onComplete();retry.onComplete();
  expect(m.stop()).toMatchObject({delivery:{both:1,retried:1,independent:1},pairs:{submitted:1,cost:{count:1}}});
});
