import {afterEach,expect,it,vi} from 'vitest';
import {RenderPassBit} from '@pixi/3d';
import {createScene} from '../features/map/prometheus/pixi-scene.js';
import {openViews} from '../dev-tests/prometheus-173/views.js';
import {createWorld} from '../dev-tests/prometheus-173/world.js';
import {warm} from '../dev-tests/prometheus-173/runner.js';
import {turnTrace} from '../dev-tests/prometheus-173/warm176.js';
import {trace175} from '../dev-tests/prometheus-173/trace175.js';

vi.mock('../features/map/prometheus/pixi-scene.js',()=>({createScene:vi.fn()}));
vi.mock('../dev-tests/prometheus-173/selection.js',()=>({
  createSelection:()=>({prepare(){},bind(){},destroy(){}})
}));
afterEach(()=>{vi.unstubAllGlobals();vi.resetAllMocks();});

it('rehearses the actual Astrid/Lyra cut before replaying the unchanged comparison poses',async()=>{
  let now=0;
  vi.stubGlobal('requestAnimationFrame',fn=>queueMicrotask(()=>fn(now+=17)));
  vi.stubGlobal('cancelAnimationFrame',()=>{});
  const world=createWorld(),host={replaceChildren(){}},signal=new AbortController().signal;
  function renderer(){
    return {canvas:{setAttribute(){}},limit:8192,name:'WebGPU',paired:true,destroy(){},
      canDraw:()=>true,pending158:()=>false,villageReady:()=>true,
      draw(items,rect,sample){
        sample.triangles=items.length*100;
        sample.sunSize=sample.experiment?4096:2048;
        const depthStencilTexture={pixelWidth:4096,pixelHeight:4096};
        sample.experiment?.beforeRender({passByBit:{[RenderPassBit.SHADOW]:{renderTarget:{depthStencilTexture}}}});
        return items;
      }};
  }
  async function replay(prewarm){
    const board=renderer(),camera=renderer(),checks=[],extras=[];
    board.openCamera=async()=>camera;
    createScene.mockResolvedValueOnce(board);
    const submit=camera.draw;
    camera.draw=(items,rect,sample)=>{
      if(items[0].id==='astrid'&&items.some(p=>p.model==='lyra'&&p.background)){
        extras.push(rect.trialTime);
        // A pending background rig must be retried before timing starts.
        if(extras.length===1)return items.slice(0,-1);
      }
      return submit(items,rect,sample);
    };
    const trial={study:'hybrid176',dual:true,stage:'I',queue:'independent',prewarm};
    const config={profile:'real3d',lens:'max3d',size:'1014'};
    const views=await openViews(config,trial,world,{board:host,lens:host,lensBox:{}},signal,{});
    try{
      const evidence=await warm({views,trial,world,signal,proof:(t,scenes,data)=>{
        checks.push([t,data.lensCast.map(p=>p.id)]);
      }});
      return {evidence,checks,extras};
    }finally{views.close();}
  }
  const control=await replay(false),warmed=await replay(true);
  expect(control.extras).toEqual([]);
  expect(control.evidence).toBeUndefined();
  expect(warmed.extras.slice(0,2)).toEqual([8400,8400]);
  expect(warmed.evidence).toMatchObject({lyraReady:true,firstLyra:8400,peakLens:300});
  expect(warmed.evidence.ms).toBeGreaterThan(0);
  expect(warmed.checks).toEqual(control.checks);
  expect(warmed.checks.map(([t])=>t)).toEqual([1000,7000,10000,12000,15400,17400,0]);
});

it('retains the Astrid interval in each loop even if the biggest global hitches are elsewhere',()=>{
  const trace=trace175(turnTrace(60000));
  const empty={lensCast:[],triangles:40,lensTriangles:10};
  const extra={lensCast:[{model:'lyra',background:true,shown:true}],triangles:40,lensTriangles:50};
  for(let i=0;i<14;i++)trace.pair(i*300,'Evalin',empty);
  trace.pair(8300,'Astrid',empty);
  trace.pair(8400,'Astrid',extra);
  trace.pulse(1,false);
  trace.pulse(56,true);
  trace.pair(9340,'Parering',empty);
  trace.pair(28200,'Astrid',empty);
  trace.pair(28320,'Astrid',empty);
  trace.pair(28410,'Astrid',extra);
  trace.pair(28530,'Astrid',extra);
  trace.pair(28600,'Astrid',empty);
  trace.pair(48300,'Astrid',empty);
  trace.pair(49400,'Vakt',empty);
  const {turns,gaps}=trace.end(60000);
  expect(gaps).toHaveLength(12);
  expect(gaps.every(g=>g.ms>120)).toBe(true);
  expect(turns).toHaveLength(3);
  expect(turns[0]).toMatchObject({target:8450,loop:1,ms:940,before:'Astrid',after:'Parering',
    lensBefore:50,lensAfter:10,blocked:1,skipped:55,firstLyra:8400,peakLens:50});
  expect(turns[1]).toMatchObject({target:28450,loop:2,ms:120,firstLyra:28410});
  expect(turns[2]).toMatchObject({target:48450,loop:3,ms:1100,firstLyra:null,lyraReady:false});
  expect(JSON.stringify(turns)).not.toContain('lensCast');
});

it('does not inject turns into 175 or extrapolate unseen turns in short runs',()=>{
  expect(trace175().end(9000)).not.toHaveProperty('turns');
  expect(trace175(turnTrace(2000)).end(2000).turns).toEqual([]);
  expect(trace175(turnTrace(20000)).end(20000).turns).toMatchObject([
    {target:8450,firstLyra:null,lyraReady:null,ms:20000}
  ]);
});
