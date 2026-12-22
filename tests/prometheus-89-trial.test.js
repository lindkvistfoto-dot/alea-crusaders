import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {sceneModels} from '../features/map/prometheus/pixi-scene.js';
import {presets} from '../features/map/prometheus/quality.js';
import {advance,center,duration,positions,poses,radius,scoreSummary,verdict,warmup} from '../dev-tests/prometheus-89/trial.js';

afterEach(()=>vi.unstubAllGlobals());

it('keeps eight independent Film actors visible throughout four simultaneous duels',async()=>{
  expect(new Set(positions.map(p=>p.id)).size).toBe(8);
  expect(new Set(positions.map(p=>p.x+'/'+p.y)).size).toBe(8);
  for(let i=0;i<8;i+=2){
    const a=positions[i],b=positions[i+1];
    expect(b.model).toBe('guard');
    expect(b.x-a.x).toBeCloseTo(radius*Math.sqrt(3));
    expect(b.y).toBe(a.y);
    expect(b.angle).toBe(-a.angle);
  }
  vi.stubGlobal('fetch',vi.fn(async url=>new Response(readFileSync(url))));
  const root=new Container3D(),signal=new AbortController().signal;
  const cast=sceneModels({root},signal,presets.film3d.pixi);
  const rect={cx:center[0],cy:center[1],r:radius,cam:{mode:'fight'}};
  const totals=new Set();
  try{
    await vi.waitFor(()=>expect(cast.update(poses(0),rect)).toHaveLength(8),{timeout:10000});
    for(let ms=0;ms<=3050;ms+=50){
      const sample={drawn:0,triangles:0};
      const ready=cast.update(poses(ms),rect,sample);
      expect(sample.drawn).toBe(8);
      expect(ready.every(p=>Number.isFinite(p.t)&&p.shown)).toBe(true);
      for(const actor of root.children){
        expect([actor.position.x,actor.position.y,actor.position.z,actor.rotation.y].every(Number.isFinite)).toBe(true);
      }
      totals.add(sample.triangles);
    }
    // Lyra lights a small halo while preparing the spell.
    expect([...totals].sort()).toEqual([1335667,1335967]);
    expect(fetch).toHaveBeenCalledTimes(6);
  }finally{cast.destroy();}
  expect(root.children).toHaveLength(0);
},15000);

it('does not count a stalled warm-up as part of the minute or hide a final long interval',()=>{
  const run={},meter=frameMeter();
  meter.start();
  function submit(t){
    const sample=meter.sceneSample('stress',1,t,60);
    Object.assign(sample,{camera:'fight',software:false,drawn:8});
    meter.sceneFrame(sample,'WebGPU',3840,1945,8);
    return advance(run,t);
  }
  for(let i=0;i<=114;i++)submit(i*1000/60);
  expect(submit(60000)).toBe(warmup);
  for(let i=1;i<120;i++)submit(60000+i*1000/60);
  expect(submit(62000)).toBe(warmup+2000);
  const [short]=meter.snapshot().scene;
  expect(verdict(short,run.elapsed,true)).toMatch(/Otillräckligt/);
  expect(submit(122000)).toBeGreaterThanOrEqual(warmup+duration);
  const [row]=meter.stop().scene;
  expect(row.steady.interval.max).toBe(60000);
  expect(row.steady.over50).toBe(1);
  expect(verdict(row,run.elapsed,true)).toMatch(/utanför/);
});

it('keeps one long stall visible even when the average and P95 look normal',()=>{
  const score={interval:{count:3489,p95:16.8,max:1866.6},over50:1,fps:58.15};
  const text=scoreSummary(score).replace(/\s/g,' ');
  expect(text).toContain('1 av 3 489 intervall över 50 ms (0,03 %)');
  expect(text).toContain('Längsta intervall 1 866,6 ms');
});

it('applies all three Labb 05 bounds only to complete hardware runs',()=>{
  const score={interval:{count:3500,p95:18.5},over50:35,fps:57};
  const row={actors:8,drawn:8,steady:score};
  const result=(change={},steady={},elapsed=64000,complete=true)=>
    verdict({...row,...change,steady:{...score,...steady}},elapsed,complete);
  expect(result()).toMatch(/klarade/);
  expect(result({software:true})).toMatch(/Mjukvarurendering/);
  expect(result({drawn:7})).toMatch(/Otillräckligt/);
  expect(result({}, {},61999)).toMatch(/Avbrutet/);
  expect(result({}, {},64000,false)).toMatch(/Avbrutet/);
  for(const delta of [{over50:36},{fps:56.99},{interval:{count:3500,p95:18.51}}]){
    expect(result({},delta)).toMatch(/utanför/);
  }
});
