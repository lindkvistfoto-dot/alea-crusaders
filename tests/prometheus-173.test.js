import {afterEach,expect,it,vi} from 'vitest';
import {compare,plan,preset,stages,lightingChanges} from '../dev-tests/prometheus-173/plan.js';
import {drive,difference,measure,preview,warm} from '../dev-tests/prometheus-173/runner.js';
import {snapshot} from '../dev-tests/prometheus-173/panel.js';

afterEach(()=>vi.unstubAllGlobals());

it('keeps diagnostic changes local and honours manual camera choices in I and J',()=>{
  const runs=Object.keys(stages).flatMap(k=>plan(k));
  expect(runs.map(r=>r.stage).join('')).toBe('ABCDEFFFFFGHIJJJ');
  expect(runs.filter(r=>r.dual).map(r=>r.key)).toEqual(['lens','panel','classic','rebirth','control']);
  expect(runs.filter(r=>r.diagnostic).map(r=>r.key)).toEqual(['noShadows','noEffects']);
  expect(plan('I',false)[0].dual).toBe(false);
  expect(plan('H',false)[0].dual).toBe(true);
  expect(plan('J',false).some(r=>r.dual)).toBe(false);
  expect(preset('1014').center).toEqual(preset('1888').center);
  expect(()=>preset(900)).toThrow();
  expect(()=>plan('K')).toThrow();
});

it('counts whole changed pixels and rejects mismatched reference surfaces',()=>{
  const shot={width:2,height:1,pixels:new Uint32Array([0x00ffffff,0xaaaaaaaa])};
  const b={...shot,pixels:new Uint32Array([0x00ffffff,0x11111111])};
  expect(difference([shot,shot],[shot,b])).toEqual([{changed:0,total:2},{changed:1,total:2}]);
  expect(()=>difference([shot],[{...shot,height:2}])).toThrow();
  expect(()=>difference([shot,shot],[shot])).toThrow();
});

it('refuses to decide J on a short run, drift, lower detail, missing answers or a pixel mismatch',()=>{
  const sample=()=>plan('J').map((trial,i)=>({...trial,pairs:{frames:3000,answers:3000,fps:[50,59,52][i],over50:0},
    settings:'film',hardware:true,verdict:'miss',elapsed:60000,pixels:[{changed:0,total:110},{changed:0,total:90}]}));
  expect(compare(sample())).toMatchObject({comparable:true,delta:8,images:true});
  for(const key of [{settings:'max'},{elapsed:10000},{hardware:false},{limited:true},{incomplete:1},
    {invalid:true},{pixels:[]},{pixels:[{changed:0,total:1}]},{pixels:[{changed:1,total:110},{changed:0,total:90}]}]){
    const rows=sample();
    Object.assign(rows[1],key);
    expect(compare(rows).comparable).toBe(false);
  }
  const rows=sample();
  rows[2].pairs.fps=44;
  expect(compare(rows).comparable).toBe(false);
  rows[2].pairs.fps=50;
  rows[0].pairs.answers--;
  expect(compare(rows).comparable).toBe(false);
  expect(compare(rows.slice(1))).toBeUndefined();
});

it('replays the same simulated delayed T20 sequence on each loop',()=>{
  expect(snapshot(0).roll).toBeNull();
  expect(snapshot(159).waiting).toBe(true);
  expect(snapshot(160)).toMatchObject({roll:6,waiting:false});
  expect(snapshot(2500).roll).toBe(6);
  expect(snapshot(2660).roll).toBe(17);
  expect(snapshot(20160).roll).toBe(6);
});

function clock(){
  const controller=new AbortController();
  const trial=plan('I')[0];
  const frames=[],callbacks=new Set();
  vi.stubGlobal('requestAnimationFrame',fn=>{callbacks.add(fn);return fn;});
  vi.stubGlobal('cancelAnimationFrame',id=>callbacks.delete(id));
  const views={
    reset(){},board:{},hardware:true,prepared:()=>true,available:()=>true,settled:()=>true,
    scenes:[{canvas:{width:1014,height:1014}},{canvas:{width:706,height:528}}],
    draw(frame,t,pulse){
      frames.push(t);
      if(pulse)for(const lens of [false,true]){
        const sample=pulse.sample(lens);
        pulse.accepted(lens);
        sample.onComplete();
      }
      return {complete:true};
    }
  };
  const ctx={views,trial,config:{seconds:1},signal:controller.signal,world:{frame:t=>({t})},
    ui:{battle:{show:vi.fn()},event(){},progress(){}}};
  function tick(t){
    const list=[...callbacks];
    callbacks.clear();
    for(const run of list)run(t);
  }
  return {ctx,frames,controller,tick,callbacks};
}

it('warms each camera cut before starting the clock and counts real stalls without catch-up',async()=>{
  const {ctx,frames,tick}=clock();
  const pre=warm(ctx);
  for(let i=0;i<8;i++)tick(i*20);
  await pre;
  expect(frames.splice(0)).toEqual([1000,7000,10000,12000,15400,17400,0]);
  const run=measure(ctx);
  tick(200);tick(208);
  ctx.views.available=()=>false;
  tick(217);
  ctx.views.available=()=>true;
  tick(250);tick(1200);
  const r=await run;
  expect(frames).toEqual([0,50]);
  expect(r).toMatchObject({blocked:1,planned:60,missedPulses:57,pairs:{frames:2,answers:2,missed:58}});
  expect(ctx.ui.battle.show).toHaveBeenCalledTimes(2);
});

it('renders a paused selection once, then cancels the sole loop including the next callback',async()=>{
  const {ctx,frames,tick,controller,callbacks}=clock();
  const controls={paused:true,time:1000,dirty:true};
  const run=preview(ctx,controls);
  tick(0);tick(20);
  controls.dirty=true;
  tick(40);
  expect(frames).toEqual([1000,1000]);
  controller.abort();
  await expect(run).rejects.toMatchObject({name:'AbortError'});
  expect(callbacks.size).toBe(0);
  const later=drive(ctx,()=>{throw Error('must not run');});
  await expect(later).rejects.toMatchObject({name:'AbortError'});
});

it('isolates light changes between two neighbouring full passes and leaves unknown GPU times blank',()=>{
  const f=plan('F').map((trial,i)=>({...trial,elapsed:60000,hardware:true,
    map:{frames:3000,answers:3000,fps:[50,59,52,55,50][i],gpu:{count:80,median:[18,12,16,14,18][i]}}}));
  expect(lightingChanges(f)).toEqual([{key:'noShadows',fps:8,gpu:-5},{key:'noEffects',fps:4,gpu:-3}]);
  f[1].map.gpu=null;
  f[4].map.fps=30;
  expect(lightingChanges(f)).toMatchObject([{gpu:null},{drift:true}]);
  f[4].hardware=false;
  expect(lightingChanges(f)).toBeUndefined();
});
