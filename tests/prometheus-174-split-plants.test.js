import {it,expect} from 'vitest';
import {splitPlantsPlan} from '../dev-tests/prometheus-173/plan174.js';
import {analyze174} from '../dev-tests/prometheus-173/analysis174.js';

const analyze=rows=>analyze174(rows,{study:'splitPlants'});
function example(){
  return splitPlantsPlan().map(t=>{
    const off=t.key==='plantsOff';
    const frames=off?3600:2700;
    const stream={frames,answers:frames,fps:frames/60,p95:off?16.7:33.3,latency:{p95:off?16:56},
      gpu:{count:450,median:off?11:15}};
    const layer={applied:true,hidden:58,measuredFrames:frames,measuredAppliedFrames:frames};
    const samples=[1000,10000,15400].flatMap(time=>[1,2].map(camera=>({
      t:time,camera,width:camera===1?1014:706,height:camera===1?1014:528,triangles:100,sun:1024
    })));
    return {...t,hardware:true,sharedDevice:false,sharedBudget:false,elapsed:60000,
      dimensions:['1014 × 1014','706 × 528'],adapter:'test',lensAdapter:'test',
      map:{...stream},lens:{...stream},pairs:{...stream},verdict:off?'within':'miss',
      ...(off?{experiment:layer,lensExperiment:{...layer,hidden:79}}:{}),
      proof:{valid:true,baseId:t.id?0:undefined,identical:!off,samples}};
  });
}

it('compares seconds and signed deltas with stable controls without certifying full-quality 60/60',()=>{
  const plan=splitPlantsPlan();
  expect(plan.every(t=>t.part==='H'&&t.queue==='split'&&t.dual&&t.config.seconds===60)).toBe(true);
  expect(new Set(plan.map(r=>JSON.stringify(r.config))).size).toBe(1);
  const a=analyze(example());
  expect(a).toMatchObject({referenceFps:45,complete:true,masked:true,split:true,withinTarget:true,verified:false,
    delta:{fps:15,gpu:-4,latency:-40,images:false}});
});
it('does not score software, missing plant masks, device sharing, missing views or changed controls',()=>{
  for(const tweak of [
    r=>r.pop(),r=>r[1].hardware=false,r=>r[1].lensExperiment.measuredAppliedFrames--,
    r=>r[0].sharedDevice=true,r=>r[2].sharedBudget=true,r=>r[1].experiment.hidden=0,
    r=>r[1].pairs.answers--,r=>r[2].lensAdapter='other',r=>r[2].elapsed=59000,
    r=>r[1].proof.samples[3].triangles++,r=>r[1].proof.valid=false,r=>r[2].pairs.fps=35,
    r=>r[2].pairs.gpu.median=19,r=>r[0].limited=true,r=>r[2].experiment=r[1].experiment
  ]){
    const rows=example();tweak(rows);
    const a=analyze(rows);
    expect(a.reason).toBeTruthy();
    expect(a.delta).toBeUndefined();
    expect(a.withinTarget).not.toBe(true);
  }
});

it('distinguishes hidden vegetation from a partial lens draw that never became a complete pair',()=>{
  const rows=example(),b=rows[1];
  b.incomplete=1;
  b.lensExperiment.measuredFrames++;
  b.lensExperiment.measuredAppliedFrames++;
  expect(analyze(rows)).toMatchObject({masked:true,reason:expect.stringMatching(/Ofullständiga bildpar/)});
  b.hardware=false;
  expect(analyze(rows)).toMatchObject({masked:true,reason:expect.stringMatching(/Mjukvarurendering/)});
  b.lensExperiment.measuredAppliedFrames--;
  expect(analyze(rows).masked).toBe(false);
});
