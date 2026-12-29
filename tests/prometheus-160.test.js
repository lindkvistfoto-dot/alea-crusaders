import {it,expect,vi,afterEach} from 'vitest';
import {Geometry3D} from '@pixi/3d';
import {boardDetail} from '../features/map/prometheus/actor-overview.js';
import {overviewMesh} from '../features/map/prometheus/actor-reduce.js';
import {boardProfile} from '../features/map/prometheus/quality.js';
import {submissionGate} from '../features/map/prometheus/pixi-timing.js';
import {setup} from '../dev-tests/prometheus-160/scene.js';
import {ribbons} from '../dev-tests/prometheus-160/models.js';
import {plan,stats,config,review,names} from '../dev-tests/prometheus-160/plan.js';

afterEach(()=>vi.unstubAllGlobals());

it.each([1,2,3])('drains a queue of %i before changing the test budget',depth=>{
  const signals=[];
  const gate=submissionGate({queue:{onSubmittedWorkDone:()=>({then:r=>signals.push(r)})}},null,null,{depth});
  for(let i=0;i<depth;i++){
    expect(gate.canDraw()).toBe(true);
    gate.submitted();
    expect(gate.canDraw(undefined,1)).toBe(false);
  }
  expect(gate.canDraw()).toBe(false);
  const open=vi.fn();
  expect(gate.canDraw(open)).toBe(false);
  signals.forEach(f=>f());
  expect(open).toHaveBeenCalledOnce();
  expect(gate.canDraw(undefined,1)).toBe(true);
});

it('keeps the production two-frame budget and does not measure WebGL as a third WebGPU queue',()=>{
  const gate=submissionGate({queue:{onSubmittedWorkDone:()=>new Promise(()=>{})}});
  gate.submitted();expect(gate.canDraw()).toBe(true);gate.submitted();expect(gate.canDraw()).toBe(false);
  expect(plan('all','webgpu').sort()).toEqual(Object.keys(names).sort());
  expect(plan('queue','webgl')).toEqual(['empty','ref','meter','again']);
  expect(config('ref')).toMatchObject({skipGuard:false,depth:2,measured:false});
  expect(config('read')).toMatchObject({skipGuard:false,depth:2,measured:true,read:true});
});

it('replays the same mobile 80 degree shot, including isolated identities and camera centre',()=>{
  const groups=[['lyra','astrid','evalin'],['lyra','astrid','evalin','guard','guard','guard'],
    ['lyra','astrid','evalin'],['astrid'],['lyra'],['evalin'],['evalin']];
  groups.forEach((list,i)=>{
    const {pose}=setup(1014,i);
    const {rect,items}=pose(0);
    expect(items.map(p=>p.model)).toEqual(list);
    expect(rect).toMatchObject({w:1014,h:1014,cam:{ortho:true,mode:'map'}});
    expect(rect.cam.k*rect.h/rect.cam.ch).toBeCloseTo(135.2);
    expect(rect.cam.s).toBeCloseTo(Math.sin(80*Math.PI/180));
    expect(!!rect.room).toBe(i<2||i===6);
    expect(pose(0,true).items).toHaveLength(0);
    expect(pose(1500).rect.cam.tx).toBeCloseTo(i===1?1:0);
  });
});

it.each([false,true])('preserves winding, fibre boundaries and tips for Astrid style %s',astrid=>{
  const spec={count:2,len:19,balanced:true,size:216,segments:6};
  if(astrid)spec.lengths=[19,19];
  const src=overviewMesh(spec);
  expect(ribbons(src)).toEqual(overviewMesh({...spec,segments:3}));
  expect(ribbons(src.subarray(0,7))).toBeUndefined();
});

it('keeps the same geometry after bounded batched mobile jobs, even across a close-up',()=>{
  const nodes=Array.from({length:25},()=>{
    const g=new Geometry3D({positions:new Float32Array(2*22*30*3),indices:new Uint16Array(21*6*30),dynamic:true});
    g.hairData={len:22,count:30};return {geometry:g};
  });
  const source=nodes.map(n=>n.geometry),queue=[];
  const end=vi.fn();
  vi.stubGlobal('Worker',class{
    postMessage(data){queue.push(()=>this.onmessage({data:overviewMesh(data)}));}
    terminate(){end();}
  });
  const profile={...boardProfile('max3d'),mobileBoard155:true};
  const d=boardDetail({children:nodes},'lyra',profile,new AbortController().signal);
  const map={cam:{ortho:true,k:135,ch:1014},h:1014},pos={x:0,y:0,z:0};
  d.update(map,pos);
  d.update({cam:{face:true}},pos);
  queue[0]();
  expect(nodes.map(n=>n.geometry)).toEqual(source);
  d.update(map,pos);
  for(let i=1;i<queue.length;i++)queue[i]();
  const original=overviewMesh({len:22,count:30,size:21*30*6,segments:6,balanced:true});
  for(const node of nodes)expect(node.geometry.indices).toEqual(original);
  expect(queue.length).toBe(3);
  d.destroy();
  nodes.forEach((n,i)=>expect(n.geometry).toBe(source[i]));
  source.forEach(g=>g.destroy(true));
});

it('rejects missing receipts, reports the later GPU answer and refuses drifting references',()=>{
  const result=stats([1,10,19],[2,2,2],[5,20,76],[4,10,57],1);
  expect(result).toMatchObject({p95:56,long:1,latency95:57,blocked:1});
  expect(()=>stats([1,10,19],[1,1,1],[5,,76],[4,10,57],1)).toThrow();
  const row={key:'ref',adapter:'test',frames:120,fps:30,p95:40};
  const sample=[row,{...row,key:'one',fps:43},{...row,key:'again'}];
  expect(review([...sample,{...row,key:'meter',fps:23},{...row,key:'read',fps:19,coverage:{samples:120,rows:[]}}])).toContain('figuravläsning');
  expect(review(sample)).toContain(names.one);
  expect(review([...sample.slice(0,2),{...sample[2],fps:40}])).toContain('10 %');
  expect(review(sample.map(r=>({...r,software:true})))).toContain('funktionsprov');
});
