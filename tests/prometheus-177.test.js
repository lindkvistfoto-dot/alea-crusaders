import {expect,it} from 'vitest';
import {plan177} from '../dev-tests/prometheus-173/plan177.js';
import {analyze177,options177} from '../dev-tests/prometheus-173/analysis177.js';
import {extra177,proof177,trace177} from '../dev-tests/prometheus-173/warm177.js';
import {trace175} from '../dev-tests/prometheus-173/trace175.js';

function fixtures(){
  const plan=plan177(),base=plan.find(t=>t.key==='reference');
  return plan.map(t=>{
    const frames=t.config.seconds*60;
    const gpu={count:frames,median:t.key==='control'||['reference','check','before','after'].includes(t.key)?10:9};
    const stream=()=>({frames,answers:frames,fps:60,missed:0,over50:0,p95:16.67,p99:16.67,
      response:{count:frames,p95:8,over50:0},latency:{count:frames,p95:12},gpu});
    const dimensions=[t.rasters.map,t.rasters.lens].map(r=>r.join(' × '));
    const poses=extra177.slice(0,-1).map(t=>({t,ready:true,principal:t<5800?'evalin':t<9150?'astrid':t<13300?'d':'lyra'}));
    const samples=proof177.flatMap(t=>[[1014,1014],[883,660]].map(([width,height],i)=>({
      t,camera:i+1,sun:i?4096:2048,width,height,triangles:123,delta:{changed:0,peak:0,mae:0,total:width*height}})));
    const byProbe=Object.fromEntries(plan.filter(p=>p.group===t.group).map(p=>[p.key,{gpu}]));
    const all=['target','endurance'].includes(t.key);
    const enabled=all?['shadow','reuse','frustum']:['shadow','reuse','frustum'].includes(t.key)?[t.key]:[];
    const experiments={};
    if(enabled.includes('shadow')||enabled.includes('frustum'))experiments.terrain={applied:true,shadowDraws:9,opaqueDraws:5};
    if(enabled.includes('reuse'))experiments.reuse={applied:true,colourCompiles:1,shadowCompiles:1,rigidVertices:100};
    return {...t,dimensions,adapter:'test',sharedDevice:true,sharedBudget:false,hardware:true,
      elapsed:t.config.seconds*1000,planned:frames,incomplete:0,invalid:false,limited:false,blocked:0,missedPulses:0,
      map:stream(),lens:stream(),pairs:stream(),verdict:frames>=3600?'within':'insufficient',
      warmTurn:{lyraReady:true,rehearsed:poses},enabled,experiments,
      first:t.firstSeconds?{elapsed:20000,adapter:'test',dimensions}:undefined,
      proof:t.pixels177?{baseId:base.id,valid:true,samples,identical:true}:undefined,
      diagnostic:t.diagnosis?{key:t.key,applied:true,byProbe}:undefined};
  });
}
it('covers every individual in portrait, brackets groups, locks quality and separates the queues',()=>{
  const plan=plan177();
  expect(plan.map(t=>t.part).filter((v,i,a)=>v!==a[i-1]).join('')).toBe('ABCDEFGHIJ');
  expect(plan.filter(t=>t.part==='A'&&t.key!=='control').map(t=>t.focus).sort())
    .toEqual(['a','astrid','b','c','d','evalin','fire','lyra']);
  for(const t of plan){
    expect(t).toMatchObject({queue:'independent',dual:true,rasters:{map:[1014,1014],lens:[883,660]},
      config:{profile:'real3d',lens:'max3d'}});
    if(t.diagnosis){
      const group=plan.filter(p=>p.group===t.group);
      expect([group[0].key,group.at(-1).key]).toEqual(['control','control']);
    }
  }
  expect(plan.reduce((sum,t)=>sum+t.config.seconds+t.firstSeconds,0)).toBe(1138);
  expect(plan.find(t=>t.key==='old')).toMatchObject({expanded:false,pixels177:false,firstSeconds:20});
});
it('reports 14 isolated costs and scores only the nine-loop run plus the fresh J candidate',()=>{
  const rows=fixtures(),r=analyze177(rows);
  expect(r.verified).toBe(true);
  expect(r.costs).toHaveLength(14);
  expect(r.costs.every(d=>d.savedMs===1)).toBe(true);
  expect(r.target).toEqual({frames:14400,planned:14400,fps:60});
  expect(r.results.filter(x=>x.withinTarget).map(x=>rows[x.id].key)).toEqual(['endurance','target']);
  expect(analyze177(rows.slice(0,-1)).verified).toBe(false);
  expect(analyze177(rows,{short:true}).verified).toBe(false);
  expect(analyze177([{...rows[0],error:'Stop'}]).verified).toBe(false);
});
it.each([
  r=>{r.proof.samples.at(-1).delta.changed=1;},r=>{r.sharedBudget=true;},r=>{r.proof.samples[1].sun=2048;},
  r=>{r.warmTurn.rehearsed.pop();},r=>{r.hardware=false;},r=>{r.dimensions[1]='706 × 528';},
  r=>{r.enabled.pop();},r=>{r.lens.latency.p95=20;},r=>{r.diagnostic={key:'control'};},
  r=>{r.experiments.terrain.shadowDraws=0;},r=>{r.pairs.frames--;},r=>{r.blocked++;},r=>{r.limited=true;}
])('rejects invalid I or J evidence (%#)',mutate=>{
  for(const k of ['endurance','target']){
    const rows=fixtures();
    mutate(rows.find(r=>r.key===k));
    expect(analyze177(rows).verified).toBe(false);
  }
});
it('omits a slower, changed or inactive optimization and declines noisy comparisons',()=>{
  const rows=fixtures(),find=key=>rows.find(r=>r.key===key);
  find('reuse').proof.samples[3].delta.peak=1;
  find('frustum').lens.gpu.median=11;
  find('shadow').experiments.terrain.shadowDraws=0;
  expect(options177(rows).enabled).toEqual([]);
  find('check').lens.gpu.median=13;
  find('shadow').experiments.terrain.shadowDraws=1;
  expect(options177(rows).tests[0].reason).toContain('10 %');
  rows[0].diagnostic.byProbe.lyra.gpu=null;
  expect(analyze177(rows).costs[0].savedMs).toBeUndefined();
});
it('preserves local gaps at all three transitions across nine loops, including skipped and blocked pulses',()=>{
  const trace=trace175(trace177(180000));
  for(let i=0;i<9;i++){
    for(const t of [2586,8450,13480]){
      trace.pair(i*20000+t-110,'före',{});
      trace.pulse(4,false);
      trace.pair(i*20000+t+110,'efter',{});
    }
  }
  const {turns}=trace.end(180000);
  expect(turns).toHaveLength(27);
  expect(turns.at(-1)).toMatchObject({loop:9,transition:'lyra',target:173480,blocked:1,skipped:3,ms:220});
});
