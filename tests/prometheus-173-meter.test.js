import {afterEach,expect,it,vi} from 'vitest';
import {createMeter} from '../dev-tests/prometheus-173/meter.js';
import {cadence} from '../dev-tests/prometheus-173/plan.js';

afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});

function run(options={}){
  let time=0;
  vi.spyOn(performance,'now').mockImplementation(()=>time);
  const m=createMeter({start:0,duration:60000,dual:true,hardware:true,...options});
  const at=t=>{time=t;};
  function send(pulse,second=false){
    const sample=pulse.sample(second);
    time++;
    sample.submittedAt=sample.mark();
    pulse.accepted(second);
    return sample;
  }
  return {m,send,at};
}

it('counts skipped rAF slots and start/end gaps, without matching opposite single views on adjacent pulses',async()=>{
  const {m,send,at}=run();
  at(100);
  const p=m.pulse(100,6);
  p.blocked();p.blocked();
  send(p).onComplete();
  expect(m.read(115).map.max).toBe(100);
  at(125);
  send(m.pulse(125),true).onComplete();
  at(160);
  const both=m.pulse(160,2);
  send(both,true).onComplete();send(both).onComplete();
  const report=await m.finish(260);
  expect(report).toMatchObject({planned:15,missedPulses:12,blocked:1,verdict:'insufficient',
    map:{frames:2,answers:2,missed:13,over50:3,max:100},lens:{frames:2,answers:2,short:1,max:125},
    pairs:{frames:1,answers:1,missed:14,max:160,over50:2}});
  expect(report.pairs.fps).toBeCloseTo(1000/260);
});

it('attributes late receipts and isolated GPU samples to the actual submission, and waits for both drains',async()=>{
  const {m,send,at}=run();
  at(2);
  const p=m.pulse(0);
  const a=p.sample(),b=p.sample(true);
  a.drain=async()=>{await Promise.resolve();a.receiveGPU(6);a.receiveShadowGPU(1,0);a.receiveShadowGPU(.25,1);};
  b.drain=async()=>{b.receiveGPU(2);b.receiveShadowGPU(.5,0);};
  send(p);send(p,true);p.accepted(true);
  at(7);b.onComplete();b.onComplete();
  expect(m.read(10).pairs.answers).toBe(0);
  const pending=m.finish(10);
  at(13);a.onComplete();
  const r=await pending;
  expect(r.map).toMatchObject({frames:1,cpu:{median:1},response:{median:11},latency:{median:13},
    gpu:{median:6},sun:{median:1},fire:{median:.25}});
  expect(r.lens).toMatchObject({answers:1,gpu:{median:2},sun:{median:.5},fire:null});
  expect(r.pairs).toMatchObject({answers:1,cpu:{median:2},response:{median:11},latency:{median:13},gpu:{median:8},sun:{median:1.5},fire:null});
  a.receiveShadowGPU(20,0);
  expect(m.read(500)).toEqual(r);
});

it('bounds a lost receipt and stalled readback and seals the result against late replies',async()=>{
  vi.useFakeTimers();
  const {m,send}=run();
  const p=m.pulse(0);
  const a=p.sample();
  a.drain=()=>new Promise(()=>{});
  send(p);send(p,true).onComplete();
  const finish=m.finish(60000);
  await vi.advanceTimersByTimeAsync(310);
  const report=await finish;
  expect(report).toMatchObject({verdict:'pending',map:{answers:0},pairs:{answers:0}});
  a.onComplete();
  expect(m.read(90000)).toEqual(report);
});

it('never reports a fabricated pair for a map-only measurement',async()=>{
  const {m,send}=run({dual:false});
  send(m.pulse(0)).onComplete();
  expect(await m.finish(60000)).toMatchObject({verdict:'insufficient',map:{frames:1},lens:null,pairs:null});
});

it.each([
  ['hardware',0,10,'within'],
  ['software',0,10,'insufficient'],
  ['missing slot',0,10,'miss'],
  ['slow receipt',0,12,'miss'],
  ['late start',8,10,'miss'],
  ['limited',0,10,'miss']
])('requires complete same-pulse delivery and both P95 budgets over one minute (%s)',async(mode,delay,cost,verdict)=>{
  const {m,send,at}=run();
  for(let i=0;i<3600;i++){
    if(i===2&&mode==='missing slot')continue;
    const t=i*1000/60;
    const p=m.pulse(t,i===3&&mode==='missing slot'?2:1);
    at(t+delay);
    const a=send(p);
    const lens=p.sample(true);
    lens.software=mode==='software';
    lens.constrained=mode==='limited'&&i===5;
    send(p,true);
    at(t+delay+6);a.onComplete();
    at(t+delay+cost);lens.onComplete();
  }
  expect(m.read(60000).verdict).toBe('measuring');
  const r=await m.finish(60000);
  expect(r.verdict).toBe(verdict);
  expect(r.pairs.response.p95).toBeCloseTo(cost);
  expect(r.pairs.latency.p95).toBeCloseTo(delay+cost);
  if(verdict==='within')expect(r.pairs).toMatchObject({frames:3600,fps:60,answers:3600,missed:0,over50:0});
});

it('uses only due rAF slots even at double refresh, without mixing GPU readings from different pulses',async()=>{
  const {m,send,at}=run();
  const due=cadence();
  for(let i=0;i<120;i++){
    const t=i*1000/120;
    const steps=due(t);
    if(!steps)continue;
    at(t);
    const p=m.pulse(t,steps);
    const a=send(p),b=send(p,true);
    if(i===2)a.receiveGPU(1);
    if(i===4)b.receiveGPU(2);
    a.onComplete(t+4);b.onComplete(t+7);
  }
  expect(await m.finish(1000)).toMatchObject({planned:60,missedPulses:0,
    pairs:{fps:60,answers:60,gpu:null,latency:{p95:7}}});
});
