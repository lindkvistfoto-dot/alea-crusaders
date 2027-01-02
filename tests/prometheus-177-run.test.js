import {afterEach,expect,it,vi} from 'vitest';
import {RenderPassBit} from '@pixi/3d';
import {createScene} from '../features/map/prometheus/pixi-scene.js';
import {createWorld} from '../dev-tests/prometheus-173/world.js';
import {plan177} from '../dev-tests/prometheus-173/plan177.js';
import {run177} from '../dev-tests/prometheus-173/run177.js';
import {measure} from '../dev-tests/prometheus-173/runner.js';
import {proof177,extra177} from '../dev-tests/prometheus-173/warm177.js';

vi.mock('../features/map/prometheus/pixi-scene.js',()=>({createScene:vi.fn()}));
vi.mock('../dev-tests/prometheus-173/selection.js',()=>({
  createSelection:()=>({prepare(){},bind(){},destroy(){}})
}));
vi.mock('../dev-tests/prometheus-173/runner.js',async original=>({...await original(),measure:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});

// Real combat, K2 director, warmup, shadow guard, actor callbacks,
// proof comparison and orchestration. Only the device and clock are fake.
function setup(){
  let now=0,key;
  const rows=[],opened=[],times=[],subject={},owner=new AbortController();
  vi.stubGlobal('requestAnimationFrame',fn=>queueMicrotask(()=>fn(now+=17)));
  vi.stubGlobal('cancelAnimationFrame',()=>{});
  const harness={};
  vi.stubGlobal('document',{hidden:false,createElement:()=>({
    getContext:()=>({drawImage(){},getImageData(){
      return {data:new Uint8Array([0,0,0,0,255,255,255,harness.diff===key?254:255])};
    }})
  })});
  const depthStencilTexture={pixelWidth:4096,pixelHeight:4096};
  function renderer(lens){
    const canvas={setAttribute(){}};
    const view={passByBit:{[RenderPassBit.SHADOW]:{renderTarget:{depthStencilTexture}}},
      _meshPipe:{onShaderSettingsChanged(){}}};
    return {canvas,limit:8192,name:'WebGPU',paired:true,pairedSlots:false,adapterLabel:'fixture',destroy:vi.fn(),
      canDraw:()=>true,pending158:()=>false,villageReady:()=>true,
      draw(items,rect,sample){
        [canvas.width,canvas.height]=sample.raster;
        sample.triangles=items.length*100;
        sample.sunSize=lens?4096:2048;
        if(!lens&&sample.inspectActor)throw Error('K1 should be unmodified');
        if(lens){
          subject[key]??=items[0].id;
          times.push([key,rect.trialTime]);
          const actors=items.map(()=>({node:{visible:true,children:[],
            material:{},geometry:{originalTriangles:100,indices:[]}}}));
          items.forEach((p,i)=>sample.inspectActor(actors[i],p,rect));
          sample.experiment.beforeRender(view,null,items,rect,sample);
          if(view.shadowQuality!=='ultra')throw Error('K2 shadow mismatch');
          sample.experiment.afterRender();
          if(actors.some(a=>!a.node.visible))throw Error('Hidden actor survived a draw');
        }
        return items;
      }};
  }
  createScene.mockImplementation(async opts=>{
    const board=renderer(false),camera=renderer(true);
    board.openCamera=async()=>camera;
    opened.push({board,camera,opts});
    return board;
  });
  measure.mockImplementation(async({views,world,trial,config})=>{
    views.draw(world.frame(1000,'I'),1000);
    return {...trial,elapsed:1000*config.seconds,adapter:'fixture',
      dimensions:views.scenes.map(s=>s.canvas.width+' × '+s.canvas.height)};
  });
  const host={replaceChildren(){}};
  async function run(plan){
    await run177({plan,signal:owner.signal,world:createWorld(),
      ui:{board:host,lens:host,battle:{reset(){}},hardware:{},lensBox:{}},onStep:t=>{key=t.key;},
      onRow:r=>rows.push(r),onLost:vi.fn()});
  }
  return Object.assign(harness,{run,rows,opened,times,subject,owner,depthStencilTexture});
}

it('replays all 47 cases with isolated controls and no diagnostic in the final scenes',async()=>{
  const {run,rows,opened,times,subject}=setup();
  const plan=plan177();
  await run(plan);
  expect(rows).toHaveLength(47);
  expect(rows.map(r=>r.error).filter(Boolean)).toEqual([]);
  expect(opened).toHaveLength(new Set(plan.map(r=>r.batch)).size);
  expect(opened.every(o=>o.opts.signal.aborted&&o.board.destroy.mock.calls.length===1)).toBe(true);
  for(const t of plan.filter(t=>t.part==='A'&&t.key!=='control')){
    expect(subject[t.key]).toBe(t.key);
    expect(rows[t.id].diagnostic).toMatchObject({key:t.key,frames:1,affectedFrames:1});
  }
  const by=k=>rows.find(r=>r.key===k);
  expect(by('old').first.elapsed).toBe(20000);
  expect(by('warm').warmTurn.rehearsed.map(x=>x.t)).toEqual(extra177.slice(0,-1));
  expect(times.filter(([key])=>key==='old').some(([,t])=>t===2586||t===13480)).toBe(false);
  expect(by('endurance').elapsed).toBe(180000);
  expect(by('target').diagnostic).toBeUndefined();
  expect(by('target').proof.identical).toBe(true);
  expect(by('target').proof.samples.map(p=>p.t)).toEqual(proof177.flatMap(t=>[t,t]));
  expect(JSON.stringify(rows)).not.toContain('bytes');
});

it('stops the timed target on a single changed pixel and still collects its final control',async()=>{
  const h=setup();
  h.diff='target';
  await h.run(plan177().filter(t=>['reference','target','after'].includes(t.key)));
  expect(h.rows[1]).toMatchObject({errorPhase:'proof',proof:{identical:false}});
  expect(h.rows[1].error).toContain('Bildskillnad');
  expect(measure).toHaveBeenCalledTimes(4);
  expect(h.rows[2].proof.identical).toBe(true);
});

it('retries only opening network errors and never replays a timed window',async()=>{
  const h=setup();
  createScene.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  measure.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await h.run(plan177().slice(0,2));
  expect(h.rows[0].failures.map(s=>s.phase)).toEqual(['open','measure']);
  expect(h.rows[1].diagnostic.applied).toBe(true);
  expect(measure).toHaveBeenCalledTimes(2);
});

it('keeps already timed rows after cancellation and releases the active view',async()=>{
  const h=setup();
  measure.mockImplementationOnce(async()=>{h.owner.abort();return {};});
  await expect(h.run(plan177())).rejects.toMatchObject({name:'AbortError'});
  expect(h.rows[0]).toMatchObject({errorPhase:'measure'});
  expect(h.opened[0].camera.destroy).toHaveBeenCalledOnce();
});
