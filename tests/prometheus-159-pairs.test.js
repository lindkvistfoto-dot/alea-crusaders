import {afterEach,expect,it,vi} from 'vitest';
import {receipt,pairedResult} from '../dev-tests/prometheus-158/pairs.js';
import {spellActors,trial} from '../dev-tests/prometheus-158/trial.js';
import {presets} from '../features/map/prometheus/quality.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {submissionGate} from '../features/map/prometheus/pixi-timing.js';
import {nextPair} from '../features/map/prometheus/pair-clock.js';
import {nextModel,shareModules,warmPasses} from '../features/map/prometheus/lens-warmup.js';

afterEach(()=>vi.unstubAllGlobals());

it.each([60,75,90,120,144,165])('keeps phase for %i Hz without catch-up after a stall',refresh=>{
  let due=0,count=0;
  for(let i=0;i<refresh*5;i++){
    const now=i*1000/refresh;
    if(now+1<due)continue;
    count++;due=nextPair(now,due);
  }
  expect(count).toBe(300);
  expect(nextPair(5500,due)).toBeCloseTo(5500+1000/60);
});

it('does not pool shader code across devices or share the mutable pipeline',()=>{
  const device={};
  const make=()=>({gpu:{device},pipeline:{_getModule(){},_moduleCache:Object.create(null)}});
  const board=make(),lens=make();
  board.pipeline._moduleCache.a={};
  lens.pipeline._moduleCache.b={};
  expect(shareModules({...board,gpu:{device:{}}},lens)).toBe(false);
  expect(shareModules(board,lens)).toBe(true);
  expect(lens.pipeline).not.toBe(board.pipeline);
  expect(lens.pipeline._moduleCache).toBe(board.pipeline._moduleCache);
  expect(Object.keys(lens.pipeline._moduleCache)).toEqual(['a','b']);
});

it('warms a single material pass per step, on the lens renderer without a draw or attachment',()=>{
  const make=vi.fn((mesh,batch,pass)=>({shader:{gpuProgram:{vertex:{source:pass},fragment:{source:pass}}}}));
  const view={_meshPipe:{sceneBatch:{},adaptor:{compilePassShader:make}},passByBit:{1:'colour',4:'depth'}};
  const renderer={gpu:{device:{}},pipeline:{_getModule:vi.fn()}};
  const rig={children:[{geometry:{},material:{},renderPassMask:7}]};
  const job=warmPasses(view,renderer,rig);
  expect(job.next().done).toBe(false);
  expect(make).toHaveBeenCalledOnce();
  expect(job.next().done).toBe(false);
  expect(job.next().done).toBe(true);
  expect(renderer.pipeline._getModule.mock.calls.map(x=>x[0])).toEqual(['colour','depth']);
  expect([...warmPasses({},renderer,rig)]).toEqual([]);
});

it('prepares only the next visible combatant in the confirmed initiative without wrapping',()=>{
  const items=spellActors(0),fight={active_actor_id:'Lyra',initiative:{order:['Lyra','absent','Eldsalamander','Pitcher','Catcher']}};
  expect(nextModel(fight,items,()=>true)).toBe('fire');
  expect(nextModel(fight,items,p=>p.model!=='fire')).toBe('guard');
  items[0].shown=false;
  items[1].held=true;
  expect(nextModel(fight,items,()=>true)).toBeUndefined();
  fight.active_actor_id='Catcher';
  expect(nextModel(fight,items,()=>true)).toBeUndefined();
});

it('stresses 20 unique moving rigs and four cuts including casting and an elemental at PC sizes',()=>{
  const pose=trial('spell',1888,[presets.film3d.pixi,{...presets.max3d.pixi,camera2:true}],true);
  const cuts=new Set();
  for(let i=0;i<360;i++){
    const [board,shot]=pose(i*1000/60);
    cuts.add(shot.subject);
    expect(new Set(board.items.map(p=>p.id)).size).toBe(20);
    expect(board.items.filter(p=>p.active).map(p=>p.id)).toEqual([shot.subject]);
    expect(board.rect.w).toBe(1888);
    expect(shot.rect).toMatchObject({w:883,h:660,cam:{cw:353,ch:264}});
    if(i===90)expect(board.items[9].data.preparation.kind).toBe('spirit');
    if(i===108)expect(board.items[9].data.charge).toBeGreaterThan(.9);
    if(i===180)expect(board.rect.cam.s).toBeCloseTo(Math.sin(35*Math.PI/180));
  }
  expect(cuts.size).toBe(4);
});

it('counts joint latency once at the later fence even if another attempt finishes first',async()=>{
  let t=100;
  vi.stubGlobal('performance',{now:()=>t});
  const tasks=[Promise.withResolvers(),Promise.withResolvers()];
  const queue={onSubmittedWorkDone:vi.fn().mockReturnValueOnce(tasks[0].promise).mockReturnValueOnce(tasks[1].promise)};
  const gate=submissionGate({queue}),r=receipt(t);
  gate.submitted(r.finish(0));gate.submitted(r.finish(1));
  t+=5;tasks[1].resolve();await Promise.resolve();
  expect(pairedResult([r,r],0,true)).toBeNull();
  t+=4;tasks[0].resolve();await Promise.resolve();
  expect(r.cost).toBe(9);
  expect(gate.canDraw(undefined,1)).toBe(true);
  expect(queue.onSubmittedWorkDone).toHaveBeenCalledTimes(2);
});

it('refuses 60/60 for software, retries, incomplete runs and an isolated long freeze',()=>{
  const frames=Array.from({length:360},(_,i)=>({end:i*1000/60+10,cost:10}));
  expect(pairedResult(frames,0,true).withinBudget).toBe(true);
  expect(pairedResult(frames,0,false).withinBudget).toBeNull();
  expect(pairedResult(frames.slice(0,8),0,true).withinBudget).toBeNull();
  expect(pairedResult(frames,1,true).withinBudget).toBe(false);
  frames[8].cost=51;
  expect(pairedResult(frames,0,true).withinBudget).toBe(false);
});

it('attributes same-pulse active hardware only, in the local clock and generation',()=>{
  let t=100;
  vi.stubGlobal('performance',{now:()=>t});
  const meter=frameMeter();
  meter.start();
  function pair(now,options){
    const map=meter.sceneSample('action',null,now,60);
    meter.sceneFrame(map,'WebGPU',1888,1888,6);
    const lens=meter.secondSample(now,true,60);
    Object.assign(lens,{backend:'WebGPU'},options);
    meter.secondFrame(lens,883,660);
    return [map,lens];
  }
  const [a,b]=pair(100);
  t+=3;b.onComplete(99999);t+=7;a.onComplete(199999);
  pair(116,{independent:true});pair(133,{software:true});
  expect(meter.secondSample(150,true,60).onComplete).toBeUndefined();
  expect(meter.secondSample(133,false,15).onComplete).toBeUndefined();
  const [x,y]=pair(150);
  expect(meter.stop().pairs).toMatchObject({submitted:2,cost:{count:1,median:10}});
  meter.start();x.onComplete();y.onComplete();
  expect(meter.stop().pairs).toBeUndefined();
});
