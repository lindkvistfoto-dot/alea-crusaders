import {afterEach,expect,it,vi} from 'vitest';
import {plan176} from '../dev-tests/prometheus-173/plan176.js';
import {run174} from '../dev-tests/prometheus-173/run174.js';
import {openViews} from '../dev-tests/prometheus-173/views.js';
import {warm,measure} from '../dev-tests/prometheus-173/runner.js';
import {poses} from '../dev-tests/prometheus-173/proof174.js';

vi.mock('../dev-tests/prometheus-173/views.js',()=>({openViews:vi.fn()}));
vi.mock('../dev-tests/prometheus-173/runner.js',()=>({warm:vi.fn(),measure:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});

// Keep real proof comparisons and contact tracking, replacing the device
// and the clock. Each window contributes one distinct pair of contacts.
function setup(hardware=true){
  const rows=[],opened=[],owner=new AbortController();
  vi.stubGlobal('document',{hidden:false,createElement:()=>({
    getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8Array(8).fill(255,4)})})
  })});
  openViews.mockImplementation(async(config,test,world,ui,signal,{experiment,lost})=>{
    const scenes=['map','lens'].map(k=>{
      const [width,height]=test.rasters[k];
      return {canvas:{width,height}};
    });
    const views={hardware,scenes,signal,lost,experiment,board:{},close:vi.fn(),
      camera:{paired:true,pairedSlots:test.queue==='overlap'}};
    opened.push(views);
    return views;
  });
  function contact(views){
    if(!views.experiment)return;
    const pair=views.experiment.beginPair(),surface=()=>0,p={id:1,model:'lyra',x:0,y:0};
    pair.map(surface,p,1);
    pair.lens(surface,p,1);
  }
  warm.mockImplementation(async({views,trial,proof})=>{
    contact(views);
    for(const t of poses)proof?.(t,views.scenes,{triangles:100,lensTriangles:200,sun:2048,lensSun:4096});
    if(trial.prewarm)return {lyraReady:true,firstLyra:8450,peakLens:200,ms:90};
  });
  measure.mockImplementation(async({trial,views,config})=>{
    contact(views);
    return {...trial,elapsed:1000*config.seconds};
  });
  const onLost=vi.fn();
  const run=plan=>run174({plan,signal:owner.signal,world:{},onStep:vi.fn(),onLost,onRow:r=>rows.push(r),
    ui:{battle:{reset:vi.fn()},hardware:{},lensBox:{}}});
  return {run,rows,opened,owner,onLost};
}

it('keeps reference pixels across letters, with fresh views per trial and two clocks per renderer',async()=>{
  const {run,opened,rows}=setup();
  const plan=plan176();
  await run(plan);
  expect(opened).toHaveLength(plan.length);
  for(const [i,t] of plan.entries()){
    const row=rows[i];
    expect(row).toMatchObject({stage:t.part,attempts:1,failures:[],elapsed:60000,first:{elapsed:20000},
      sharedDevice:true,sharedBudget:t.queue==='overlap',proof:{valid:true}});
    expect(row.proof.samples).toHaveLength(6);
    expect(row.proof.identical).toBe(i&&t.proofGroup?true:null);
    expect(row.warmTurn?.firstLyra).toBe(t.prewarm?8450:undefined);
    if(t.variant==='sharedGround')expect(row.experiment).toMatchObject({sharedContacts:1,applied:true});
    else expect(row.experiment).toBeUndefined();
    expect(measure.mock.calls[2*i][0].views).toBe(opened[i]);
    expect(measure.mock.calls[2*i+1][0].views).toBe(opened[i]);
    expect(opened[i].close).toHaveBeenCalledOnce();
    expect(opened[i].signal.aborted).toBe(true);
  }
  expect(JSON.stringify(rows)).not.toContain('bytes');
});

it('isolates proof groups, including the ungrouped profile matrix and a new run',async()=>{
  const {run,rows}=setup();
  const [a,b,c,d]=plan176({short:true});
  await run([a,{...b,key:'reference',proofGroup:'second'},c,{...d,proofGroup:'second'}]);
  await run([c]);
  expect(rows.map(r=>r.proof.baseId)).toEqual([undefined,undefined,a.id,b.id,undefined]);
  expect(rows.every(r=>!r.first&&r.elapsed===2000)).toBe(true);
});

it('retries one transient warm-up error with new owners and ignores loss events from retired devices',async()=>{
  const {run,rows,opened,onLost}=setup();
  warm.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await run([plan176()[4]]);
  expect(opened).toHaveLength(2);
  expect(opened[0].signal).not.toBe(opened[1].signal);
  expect(opened[0].experiment).not.toBe(opened[1].experiment);
  expect(opened.every(v=>v.signal.aborted&&v.close.mock.calls.length===1)).toBe(true);
  opened[0].lost();
  expect(onLost).not.toHaveBeenCalled();
  expect(rows[0]).toMatchObject({attempts:2,failures:[{phase:'warm',attempt:1,error:'Failed to fetch'}],
    warmTurn:{lyraReady:true},elapsed:60000});
  expect(measure).toHaveBeenCalledTimes(2);
});

it('records both failed attempts and continues even if the opening reference and next trial cannot load',async()=>{
  const {run,rows}=setup();
  for(let i=0;i<4;i++)openViews.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await run(plan176().slice(0,3));
  expect(openViews).toHaveBeenCalledTimes(5);
  for(const r of rows.slice(0,2)){
    expect(r).toMatchObject({attempts:2,error:'Failed to fetch',errorPhase:'open'});
    expect(r.failures.map(f=>f.attempt)).toEqual([1,2]);
    expect(r.pairs).toBeUndefined();
  }
  expect(rows[2]).toMatchObject({attempts:1,proof:{identical:null},elapsed:60000});
});

it.each(['first','measure'])('never retries failed timed window %s',async phase=>{
  const {run,rows}=setup();
  if(phase==='measure')measure.mockResolvedValueOnce({elapsed:20000});
  measure.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await run(plan176().slice(0,2));
  expect(openViews).toHaveBeenCalledTimes(2);
  expect(rows[0]).toMatchObject({attempts:1,errorPhase:phase,error:'Failed to fetch'});
  expect(rows[0].first?.elapsed).toBe(phase==='measure'?20000:undefined);
  expect(rows[0].elapsed).toBeUndefined();
  expect(rows[1].elapsed).toBe(60000);
});

it('cancels a pending load before considering a network retry',async()=>{
  const {owner,run,opened,rows}=setup();
  warm.mockImplementationOnce(async()=>{owner.abort();throw new TypeError('Failed to fetch');});
  await expect(run(plan176())).rejects.toMatchObject({name:'AbortError'});
  expect(opened).toHaveLength(1);
  expect(opened[0].signal.aborted).toBe(true);
  expect(opened[0].close).toHaveBeenCalledOnce();
  expect(rows[0].elapsed).toBeUndefined();
  expect(measure).not.toHaveBeenCalled();
});

it('never accepts a timing result from a hidden tab, retaining the completed first loop',async()=>{
  const {run,rows}=setup();
  measure.mockResolvedValueOnce({elapsed:20000}).mockImplementationOnce(async()=>{
    document.hidden=true;
    return {elapsed:60000,verdict:'within'};
  });
  await expect(run(plan176())).rejects.toMatchObject({name:'AbortError'});
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({errorPhase:'measure',first:{elapsed:20000}});
  expect(rows[0].verdict).toBeUndefined();
  expect(openViews).toHaveBeenCalledOnce();
});

it('refuses software timing while allowing a short functional run',async()=>{
  const {run,rows}=setup(false);
  await expect(run(plan176())).rejects.toThrow('hårdvaruaccelererad');
  expect(openViews).toHaveBeenCalledOnce();
  expect(measure).not.toHaveBeenCalled();
  await run(plan176({short:true}).slice(0,1));
  expect(rows[1]).toMatchObject({functional:true,elapsed:2000});
  expect(rows[1].first).toBeUndefined();
});
