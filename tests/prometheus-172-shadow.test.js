import {afterEach,expect,it,vi} from 'vitest';
import {RenderPassBit} from '@pixi/3d';
import {gpuTimer} from '../features/map/prometheus/pixi-timing.js';
import {tracedRender} from '../features/map/prometheus/render-trace.js';
import {sunBudget} from '../features/map/prometheus/shadow-budget.js';
import {shadowState} from '../features/map/prometheus/shadow-state.js';

afterEach(()=>vi.unstubAllGlobals());

it('reuses static Film depth only while every board caster stays omitted and the terrain clock is fixed',()=>{
  const sun={shadow:{}},budget=sunBudget({},sun,{},true),track=shadowState();
  const p={model:'evalin',shown:true,shadowOmitted:true,life:{time:0},data:{clip:0}};
  const rect={room:{village:{floor:true}},w:1888,h:1888,board:{image:{},coinCount:0}};
  function tick(){
    const sample={};
    budget(++p.life.time,[p],rect,sample,track([p],rect));
    expect(sample.sunSize).toBe(4096);
    expect(sun.shadow.update).toBe(sample.sunReuse?'manual':1);
    return sample.sunReuse;
  }
  expect([tick(),tick()]).toEqual([false,false]);
  rect.gaiaShadowTime=0;
  expect([tick(),tick()]).toEqual([false,true]);
  rect.gaiaShadowTime=.03;
  expect(tick()).toBe(false);
  rect.gaiaShadowTime=.04;
  expect([tick(),tick()]).toEqual([false,true]);
  rect.board.coinCount=1;
  expect([tick(),tick()]).toEqual([false,false]);
  rect.board.coinCount=0;
  expect([tick(),tick()]).toEqual([false,true]);
  rect.timeOfDay='evening';
  expect([tick(),tick()]).toEqual([false,true]);
  p.moving=true;
  expect(tick()).toBe(false);
  p.moving=false;
  expect([tick(),tick()]).toEqual([false,true]);
  p.shadowOmitted=false;
  expect([tick(),tick()]).toEqual([false,false]);
});

function setup(supported=true){
  vi.stubGlobal('GPUBufferUsage',{QUERY_RESOLVE:1,COPY_SRC:2,COPY_DST:4,MAP_READ:8});
  vi.stubGlobal('GPUMapMode',{READ:1});
  const times=[1n,9000001n,2000001n,3000001n,4000001n,6000001n];
  const cmd={beginComputePass:()=>({end(){}}),resolveQuerySet:vi.fn(),copyBufferToBuffer:vi.fn()};
  const encoder={commandEncoder:cmd,finishRenderPass(){}};
  const device={features:new Set(supported?['timestamp-query']:[]),
    createQuerySet:()=>({destroy(){}}),
    createBuffer:()=>({mapAsync:()=>Promise.resolve(),getMappedRange:()=>new BigUint64Array(times).buffer,destroy(){}})};
  const runner=()=>({items:[encoder],remove(){}});
  const descriptor=()=>({descriptor:{depthStencilAttachment:{},colorAttachments:[]}});
  const adaptor={_buildDescriptor:descriptor},atlas={};
  const renderer={gpu:{device},encoder,renderTarget:{adaptor},runners:{renderStart:runner(),postrender:runner()}};
  const light=(type,index)=>({type,shadow:{},castShadow:true,_worldVisible:true,_shadowDataIndex:index});
  const view={lights:[light('directional',0),light('spot',1)],passByBit:{[RenderPassBit.SHADOW]:{_renderTarget:atlas}}};
  const timer=gpuTimer(renderer);
  async function draw(layers){
    const sample={mark:()=>0,sunSize:4096,probe:'all',receiveGPU:vi.fn(),receiveShadowGPU:vi.fn()};
    const stamp=timer.begin(sample),writes=[];
    tracedRender(renderer,()=>{
      renderer.runners.renderStart.items[1]?.renderStart();
      for(const layer of layers){
        const target=layer===-1?{}:atlas;
        const {descriptor:d}=adaptor._buildDescriptor(target,0,0,0,layer);
        writes.push(d.timestampWrites?.beginningOfPassWriteIndex);
      }
      renderer.runners.postrender.items[0]?.postrender?.();
    },sample.mark,false,view,stamp);
    timer.end();
    await sample.drain?.();
    expect(adaptor._buildDescriptor).toBe(descriptor);
    return {writes,gpu:sample.receiveGPU.mock.calls,shadow:sample.receiveShadowGPU.mock.calls};
  }
  return {draw,cmd,timer,times};
}

it('timestamps only actual Pixi atlas layers without carrying old results into a skipped sun or spot pass',async()=>{
  const {draw,cmd,timer,times}=setup();
  expect(await draw([-1,0,1])).toEqual({writes:[undefined,2,4],gpu:[[9]],shadow:[[1,0],[2,1]]});
  expect(await draw([1])).toEqual({writes:[2],gpu:[[9]],shadow:[[1,1]]});
  expect(await draw([])).toEqual({writes:[],gpu:[[9]],shadow:[]});
  expect(cmd.resolveQuerySet.mock.calls.map(args=>args[2])).toEqual([6,4,2]);
  expect(cmd.copyBufferToBuffer.mock.calls.map(args=>args[4])).toEqual([48,32,16]);
  times[3]=times[1]+1n;
  expect((await draw([0])).shadow).toEqual([]);
  timer.destroy();
});

it('does not insert or infer timestamps when the adapter lacks timestamp-query',async()=>{
  const {draw,cmd,timer}=setup(false);
  expect(await draw([0,1])).toEqual({writes:[undefined,undefined],gpu:[],shadow:[]});
  expect(cmd.resolveQuerySet).not.toHaveBeenCalled();
  timer.destroy();
});
