import {expect,it} from 'vitest';
import {keys178,options178,analyze178,corner178} from '../dev-tests/prometheus-173/analysis178.js';
import {plan178,final178} from '../dev-tests/prometheus-173/plan178.js';
import {proof178,extra178,extra177,trace177} from '../dev-tests/prometheus-173/warm177.js';
import {trace175} from '../dev-tests/prometheus-173/trace175.js';

function fixtures(){
  const plan=plan178(),base=plan.find(t=>t.key==='reference');
  return plan.map(t=>{
    const frames=t.config.seconds*60;
    const enabled=final178(t)?['hair','fabric','armor','shared']:keys178(t);
    const gpu={count:frames,median:enabled.length?9:10};
    const stream=()=>({frames,answers:frames,fps:60,missed:0,over50:0,p95:16.67,p99:16.67,
      response:{count:frames,p95:8,over50:0},latency:{count:frames,p95:12},gpu});
    const dimensions=[t.rasters.map,t.rasters.lens].map(r=>r.join(' × '));
    const poses=(t.prepare?extra178:extra177).slice(0,-1).map(t=>({t,ready:true,near:['fire'],
      principal:t<5800?'evalin':t<9150?'astrid':t<13300?'d':'lyra'}));
    const samples=proof178.flatMap(t=>[[1014,1014],[883,660]].map(([width,height],i)=>({
      t,camera:i+1,sun:i?4096:2048,width,height,triangles:123,delta:{changed:0,peak:0,mae:0,total:width*height}})));
    const experiments={shots:{astrid:gpu,lyra:gpu,evalin:t.key==='shared'?{count:35,median:8}:gpu}};
    if(enabled.includes('shadow')||enabled.includes('shared'))experiments.evalin={applied:true,shared:enabled.includes('shared'),shadow:enabled.includes('shadow')};
    if(enabled.includes('hair')||enabled.includes('fabric'))
      experiments.lyra={hair:{applied:enabled.includes('hair')},clothes:{applied:enabled.includes('fabric')}};
    if(enabled.includes('armor'))experiments.armor={applied:true,peakRemoved:0};
    if(enabled.includes('legacy'))experiments.legacy={applied:true};
    return {...t,dimensions,adapter:'test',sharedDevice:true,sharedBudget:false,hardware:true,
      elapsed:t.config.seconds*1000,planned:frames,incomplete:0,invalid:false,limited:false,blocked:0,missedPulses:0,
      map:stream(),lens:stream(),pairs:stream(),verdict:frames>=3600?'within':'insufficient',
      warmTurn:{lyraReady:true,rehearsed:poses},enabled,experiments,
      first:t.firstSeconds?{elapsed:20000,adapter:'test',dimensions,trace:{turns:[{transition:'corner',ms:t.prepare?33:310}]}}:undefined,
      proof:t.pixels177?{baseId:base.id,valid:true,samples,identical:true}:undefined,
      diagnostic:t.diagnosis?{key:t.key,applied:true}:undefined};
  });
}
it('exercises the full sequence and keeps diagnostics and 177 F outside the final selection',()=>{
  const plan=plan178();
  expect([...new Set(plan.map(r=>r.part))].join('')).toBe('ABCDEFGHIJ');
  expect(plan.reduce((s,t)=>s+t.firstSeconds+t.config.seconds,0)).toBe(1242);
  expect(plan.every(t=>t.queue==='independent'&&t.config.profile==='real3d'&&t.config.lens==='max3d')).toBe(true);
  const rows=fixtures(),report=analyze178(rows);
  expect(report.verified).toBe(true);
  expect(report.selection.enabled).toEqual(['hair','fabric','armor','shared']);
  expect(report.target).toEqual({frames:14400,planned:14400,fps:60});
  expect(report.hitch).toEqual({cold:310,hot:33});
  expect(report.costs.length).toBe(5);
  expect(analyze178(rows.slice(0,-1)).verified).toBe(false);
  expect(analyze178(rows,{short:true}).verified).toBe(false);
  expect(analyze178([]).expected).toBe(26);
});
it('rejects unsafe, inactive and camera-wide regressions, and picks only one pose path',()=>{
  const rows=fixtures(),find=k=>rows.find(r=>r.key===k);
  find('shared').proof.samples[17].delta.changed=1;
  find('armor').experiments.armor.peakRemoved=1;
  find('hair').experiments.shots.lyra={median:1,count:2};
  find('fabric').lens.gpu={count:50,median:12};
  expect(options178(rows).enabled).toEqual(['shadow']);
  find('postShadow').lens.gpu={count:50,median:12};
  expect(options178(rows).enabled).toEqual([]);
  expect(analyze178(rows).verified).toBe(false);
});
it.each([
  r=>{r.proof.samples[1].delta.changed=1;},r=>{r.proof.samples.at(-1).sun=2048;},r=>{r.proof.samples[0].triangles=99;},
  r=>{r.enabled.push('legacy');},r=>{r.experiments.lyra.hair.applied=false;},r=>{r.warmTurn.rehearsed.find(p=>p.t===3700).near=[];},
  r=>{r.hardware=false;},r=>{r.lens.latency.p95=20;},r=>{r.sharedBudget=true;},r=>{r.diagnostic={key:'control'};},
  r=>{r.pairs.frames--;},r=>{r.blocked++;},r=>{r.limited=true;}
])('requires two valid final runs (%#)',mutate=>{
  for(const key of ['endurance','target']){
    const rows=fixtures();
    mutate(rows.find(r=>r.key===key));
    expect(analyze178(rows).verified).toBe(false);
  }
});
it('observes an interruption around 3.7 seconds even when many other intervals are longer',()=>{
  const trace=trace175(trace177(180000,true));
  for(let i=0;i<9;i++){
    trace.pair(i*20000+3400,'Evalin',{});
    trace.pair(i*20000+3682,'Evalin',{});
    trace.pulse(18,false);
    trace.pair(i*20000+4000,'Evalin',{});
    trace.pair(i*20000+4100,'Evalin',{});
  }
  const run={trace:trace.end(180000)};
  expect(corner178(run)).toBe(318);
  expect(run.trace.turns.filter(t=>t.transition==='corner')).toHaveLength(9);
  expect(run.trace.turns[1]).toMatchObject({blocked:1,skipped:17,ms:318});
});
