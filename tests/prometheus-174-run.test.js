import {afterEach,expect,it,vi} from 'vitest';
import {plan174,splitPlantsPlan} from '../dev-tests/prometheus-173/plan174.js';
import {run174} from '../dev-tests/prometheus-173/run174.js';
import {createWorld} from '../dev-tests/prometheus-173/world.js';
import {warm,measure} from '../dev-tests/prometheus-173/runner.js';
import {createScene} from '../features/map/prometheus/pixi-scene.js';

vi.mock('../features/map/prometheus/pixi-scene.js',()=>({createScene:vi.fn()}));
vi.mock('../dev-tests/prometheus-173/selection.js',()=>({
  createSelection:()=>({prepare(){},bind(){},destroy(){}})
}));
vi.mock('../dev-tests/prometheus-173/runner.js',()=>({warm:vi.fn(),measure:vi.fn()}));
afterEach(()=>vi.resetAllMocks());

function setup(){
  const scenes=[],owner=new AbortController(),rows=[];
  function render(options,paired){
    const lens=!!options.profile.camera2;
    const scene={options,name:'WebGPU',software:false,paired,pairedSlots:!!options.sharedBudget,limit:8192,canvas:{setAttribute(){}},
      canDraw:()=>true,villageReady:()=>true,pending158:()=>false,destroy:vi.fn(),
      draw:vi.fn(items=>items)};
    if(!lens)scene.openCamera=async opts=>render({...opts,sharedBudget:options.sharedBudget},options.queueMode!=='split');
    scenes.push(scene);
    return scene;
  }
  createScene.mockImplementation(async options=>render(options));
  measure.mockImplementation(async({views,world,trial})=>{
    const data=views.draw(world.frame(10000,trial.stage),10000);
    expect(data.complete).toBe(true);
    return {...trial,frames:1};
  });
  const host={replaceChildren(){}};
  const ctx={signal:owner.signal,world:createWorld(),onRow:r=>rows.push(r),onStep:vi.fn(),onLost:vi.fn(),
    ui:{board:host,lens:host,lensBox:{},hardware:{},battle:{reset:vi.fn()}}};
  return {scenes,owner,rows,ctx};
}

it('opens real view orchestration for all A–J, changing only output pixels in B',async()=>{
  const {scenes,rows,ctx}=setup();
  const plan=plan174();
  await run174({...ctx,plan});
  expect(rows).toHaveLength(plan.length);
  expect(rows.some(r=>r.error)).toBe(false);
  expect(warm).toHaveBeenCalledTimes(plan.length-2);
  expect(measure).toHaveBeenCalledTimes(plan.length);
  const runs=measure.mock.calls.map(([r])=>r);
  for(const {trial,views} of runs){
    expect(trial.stage).toBe('I');
    const [items,rect,sample]=views.board.draw.mock.calls[0];
    expect(items.length).toBe(8);
    expect(rect).toMatchObject({w:1014,h:1014,trialTime:10000});
    if(trial.part==='B')expect(sample.rasterEdge).toBe(trial.rasterEdge);
    if(trial.part==='E')expect(views.board.options.diagnostic).toBe(trial.diagnostic);
    if(trial.part==='D'&&trial.key!=='reference')expect(sample.inspectActor).toBeTypeOf('function');
    if(trial.variant==='sharedGround'){
      expect(sample.groundPose).toBeTypeOf('function');
      expect(views.camera.draw.mock.calls[0][2].groundPose).toBeTypeOf('function');
    }
    if(trial.dual){
      expect(views.camera.paired).toBe(trial.queue!=='split');
      const budget=views.board.options.sharedBudget;
      if(['split','independent'].includes(trial.queue))expect(budget).toBeUndefined();
      else expect(budget.state().overlap).toBe(trial.queue==='overlap');
    }
  }
  expect(new Set(runs.filter(r=>r.trial.part==='I').map(r=>r.views)).size).toBe(1);
  expect(scenes.every(s=>s.destroy.mock.calls.length===1&&s.options.signal.aborted)).toBe(true);
});

it('cancels the active renderer, keeps completed records and skips all subsequent tests',async()=>{
  const {scenes,rows,ctx,owner}=setup();
  warm.mockResolvedValueOnce().mockImplementationOnce(()=>owner.abort());
  await expect(run174({...ctx,plan:plan174()})).rejects.toMatchObject({name:'AbortError'});
  expect(rows).toHaveLength(1);
  expect(scenes.every(s=>s.destroy.mock.calls.length===1&&s.options.signal.aborted)).toBe(true);
});
it('keeps an unavailable split device explicit and continues with the next control',async()=>{
  const {rows,ctx}=setup();
  createScene.mockRejectedValueOnce(Error('No second device'));
  const plan=plan174().filter(t=>t.part==='H').slice(-2);
  await run174({...ctx,plan});
  expect(rows[0].error).toBe('No second device');
  expect(rows[1].key).toBe('reference');
});

it('keeps split WebGPU and gives each view its own plant mask only in the middle trial',async()=>{
  const {ctx,rows,scenes}=setup();
  await run174({...ctx,plan:splitPlantsPlan()});
  expect(rows.map(r=>r.key)).toEqual(['reference','plantsOff','reference']);
  expect(rows.every(r=>r.sharedDevice===false&&r.sharedBudget===false)).toBe(true);
  expect(scenes).toHaveLength(6);
  const masks=scenes.map(s=>s.draw.mock.calls[0][2].experiment);
  expect(masks.map(Boolean)).toEqual([false,false,true,true,false,false]);
  expect(masks[2]).not.toBe(masks[3]);
  expect(scenes.every(s=>s.destroy.mock.calls.length===1)).toBe(true);
});
