import {afterEach,expect,it,vi} from 'vitest';
import {plan175,analyze175} from '../dev-tests/prometheus-173/max175.js';
import {run174} from '../dev-tests/prometheus-173/run174.js';
import {trace175} from '../dev-tests/prometheus-173/trace175.js';
import {openViews} from '../dev-tests/prometheus-173/views.js';
import {report174} from '../dev-tests/prometheus-173/report174.js';

vi.mock('../dev-tests/prometheus-173/views.js',()=>({openViews:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();vi.resetAllMocks();});

it('varies raster dimensions independently, repeats the control and locks both MAX views',()=>{
  const plan=plan175();
  expect(plan).toHaveLength(9);
  expect(new Set(plan.map(r=>JSON.stringify(r.rasters))).size).toBe(8);
  expect(plan.at(-1).rasters).toEqual(plan[0].rasters);
  expect(plan.every(t=>t.dual&&t.queue==='overlap'&&t.config.profile==='max3d'&&
    t.config.lens==='max3d'&&t.firstSeconds===20&&t.config.seconds===60)).toBe(true);
  expect(plan.slice(0,4).map(r=>r.rasters.map[0])).toEqual([1014,1440,1888,2560]);
  expect(plan.filter(r=>r.rasters.map[0]===1888).map(r=>r.rasters.lens[0])).toEqual([706,883,1059,1412]);
  expect(plan175({short:true}).every(t=>!t.firstSeconds&&t.config.seconds===2)).toBe(true);
});

function clock(hardware=true){
  // Synthetic deterministic timing exercises the real warm-up, meter, two
  // measurement windows, scene lifetime and export, never GPU performance.
  let tick=0,now=0;
  const owner=new AbortController(),rows=[],scenes=[],events=[];
  vi.spyOn(performance,'now').mockImplementation(()=>now);
  vi.stubGlobal('requestAnimationFrame',fn=>{
    const i=tick++;
    queueMicrotask(()=>{now=i*1000/60;fn(now);});
    return i;
  });
  vi.stubGlobal('cancelAnimationFrame',()=>{});
  const host=()=>({children:[],append(el){this.children.push(el);},replaceChildren(){this.children=[];},
    getContext(){return {drawImage(){},getImageData(){return {data:new Uint8Array(8).fill(255,4)};}};}});
  vi.stubGlobal('document',{createElement:host});
  openViews.mockImplementation(async(config,trial)=>{
    const surfaces=['map','lens'].map(key=>{
      const [width,height]=trial.rasters[key];
      return {canvas:{width,height}};
    });
    const scene={hardware,scenes:surfaces,board:{adapterLabel:'example'},camera:{paired:true,pairedSlots:true},
      prepared:()=>true,available:()=>true,settled:()=>true,reset:vi.fn(),close:vi.fn(),
      draw(frame,t,pulse){
        if(pulse)for(const lens of [false,true]){
          const sample=pulse.sample(lens);
          pulse.accepted(lens);
          sample.receiveGPU(lens?2:4);
          sample.onComplete(now+8);
        }
        return {complete:true,triangles:120,lensTriangles:80,sun:2048,lensSun:4096};
      }};
    scenes.push(scene);return scene;
  });
  const ctx={signal:owner.signal,world:{frame:()=>({event:'Gång'})},onRow:r=>rows.push(r),
    onStep:(test,state)=>events.push(state),onLost(){},
    ui:{hardware:{},lensBox:{},progress(){},battle:{show(){},reset(){}}}};
  return {ctx,rows,scenes,events,host};
}

it('keeps the first 20 s separate on the same renderer, then measures both streams for a minute',async()=>{
  const {ctx,rows,scenes,events,host}=clock();
  await run174({...ctx,plan:plan175()});
  expect(events).toEqual(Array(9).fill(['värmer upp','första varvet','mäter']).flat());
  expect(scenes).toHaveLength(9);
  expect(scenes.every(s=>s.close.mock.calls.length===1)).toBe(true);
  for(const row of rows){
    expect(row.first.elapsed).toBeGreaterThanOrEqual(20000);
    expect(row.first.pairs.frames).toBeGreaterThanOrEqual(1200);
    expect(row.elapsed).toBeGreaterThanOrEqual(60000);
    expect(row.pairs.frames).toBeGreaterThanOrEqual(3600);
    expect(row.trace.peakPair).toBe(200);
    expect(row.proof).toMatchObject({valid:true,identical:null});
    expect(row.proof.samples).toHaveLength(6);
    expect(row.pairs.gpu.median).toBe(6);
  }
  const data=analyze175(JSON.parse(JSON.stringify(rows)));
  expect(data).toMatchObject({study:'maxPair',version:175,complete:true,verified:true});
  const report=host();
  report174(report,data);
  expect(report.children[0].textContent).toContain('9 av 9');
  expect(JSON.stringify(data)).not.toContain('bytes');
  for(const change of [
    r=>r.config.lens='real3d',r=>r.dimensions[1]='320 × 240',r=>r.hardware=false,r=>r.pairs=null,
    r=>r.limited=true,r=>r.proof.samples[1].triangles--,r=>r.proof.samples[0].sun=512,
    r=>r.lens.answers--,r=>r.sharedDevice=false,r=>r.sharedBudget=false,r=>r.incomplete++,
    r=>r.adapter='different',r=>r.proof.valid=false,r=>r.elapsed=59999,r=>r.error='cancelled'
  ]){
    const copy=structuredClone(rows);change(copy[4]);
    const d=analyze175(copy);
    expect(d.verified).toBe(false);expect(d.results[4].withinTarget).toBeNull();
  }
  const interrupted=structuredClone(rows);
  interrupted[3].first.incomplete=42;
  interrupted[3].first.lens.frames-=42;
  interrupted[3].verdict='miss';
  const separated=analyze175(interrupted);
  expect(separated.results[3]).toMatchObject({reason:null,firstComplete:false,withinTarget:false});
  expect(separated.verified).toBe(false);
  expect(analyze175(rows.slice(0,-1)).verified).toBe(false);
  rows[2].verdict='miss';
  expect(analyze175(rows).results[2].withinTarget).toBe(false);
  rows[2].verdict='within';
  rows[8].pairs.gpu.median=8;
  expect(analyze175(rows).reason).toContain('10 %');
  rows[8].pairs.gpu=null;
  expect(analyze175(rows).drift.gpu).toBeNull();
});

it('does not benchmark software or certify the short path',async()=>{
  const {ctx,rows}=clock(false);
  await expect(run174({...ctx,plan:plan175()})).rejects.toThrow('hårdvaruaccelererad');
  expect(rows[0].error).toBeTruthy();
  rows.length=0;
  await run174({...ctx,plan:plan175({short:true})});
  expect(rows.every(r=>r.functional&&!r.first)).toBe(true);
  expect(analyze175(rows,{short:true})).toMatchObject({complete:true,verified:false});
});
it('isolates stalls, action context, trailing gaps and actual simultaneous triangle peaks',()=>{
  const trace=trace175();
  trace.pair(0,'Gång',{triangles:5,lensTriangles:2});
  trace.pulse(1,false);trace.pulse(6,true);
  trace.pair(120,'Hugg',{triangles:2,lensTriangles:8});
  const result=trace.end(180);
  expect(result).toMatchObject({peakMap:5,peakLens:8,peakPair:10});
  expect(result.gaps).toEqual([
    {from:0,to:120,ms:120,before:'Gång',after:'Hugg',blocked:1,skipped:5},
    {from:120,to:180,ms:60,before:'Hugg',after:null,blocked:0,skipped:0}
  ]);
});
