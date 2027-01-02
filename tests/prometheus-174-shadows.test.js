import {afterEach,expect,it,vi} from 'vitest';
import {RenderPassBit} from '@pixi/3d';
import {lighting} from '../features/map/prometheus/pixi-light.js';
import {gpuTimer} from '../features/map/prometheus/pixi-timing.js';
import {tracedRender} from '../features/map/prometheus/render-trace.js';

afterEach(()=>vi.unstubAllGlobals());

function scene(diagnostic,quality='film'){
  const nodes=[];
  const update=lighting({root:{addChild(node){nodes.push(node);return node;}}},quality,{},diagnostic);
  const actor={model:'fire',x:2,y:4,angle:0,shown:true,marker:{fire:{x:0,y:1,z:0,strength:1}}};
  function draw(sample,items=[actor]){
    update(0,items,{cx:0,cy:0,r:1,w:1014,h:1014,timeOfDay:'day'},sample);
  }
  const sample={};
  draw(sample);
  return {sample,draw,sun:nodes.find(n=>n.type==='directional'),fire:nodes.find(n=>n.type==='spot')};
}

it.each([
  [undefined,true,true],['noFire',true,false],['noSun',false,true],['noShadows',false,false]
])('changes shadow passes independently while preserving emitter power (%s)',(variant,sunOn,fireOn)=>{
  const {sun,fire,sample}=scene(variant),reference=scene();
  expect(sun.castShadow).toBe(sunOn);
  expect(fire.castShadow).toBe(fireOn);
  expect(sun.intensity).toBe(reference.sun.intensity);
  expect(fire.intensity).toBe(reference.fire.intensity);
  expect(fire.intensity).toBeGreaterThan(0);
  expect(sample.sunSize).toBe(sunOn?4096:undefined);
  expect(!!sample.fireOnly).toBe(!sunOn&&fireOn);
});

it('does not request a fire probe after the emitter disappears or on Realism',()=>{
  const {draw,sample,fire}=scene('noSun');
  draw(sample,[]);
  expect(fire.visible).toBe(false);
  expect(sample.fireOnly).toBe(false);
  const real=scene('noSun','real');
  expect(real.fire.castShadow).toBe(false);
  expect(real.sample.fireOnly).toBeUndefined();
});

it('times a lone spotlight in physical layer zero as fire, never sun',async()=>{
  vi.stubGlobal('GPUBufferUsage',{QUERY_RESOLVE:1,COPY_SRC:2,COPY_DST:4,MAP_READ:8});
  vi.stubGlobal('GPUMapMode',{READ:1});
  const {sample}=scene('noSun');
  sample.mark=()=>1;
  sample.receiveShadowGPU=vi.fn();
  const device={features:new Set(['timestamp-query']),createQuerySet:()=>({destroy(){}}),
    createBuffer:()=>({destroy(){},async mapAsync(){},
      getMappedRange:()=>new BigUint64Array([0n,8000000n,1000000n,6000000n]).buffer})};
  const encoder={finishRenderPass(){},commandEncoder:{
    beginComputePass:()=>({end(){}}),resolveQuerySet(){},copyBufferToBuffer(){}}};
  const runner=()=>({items:[encoder],remove(){}});
  const runners={renderStart:runner(),postrender:runner()};
  const adaptor={_buildDescriptor:()=>({descriptor:{depthStencilAttachment:{},colorAttachments:[]}})};
  const renderer={gpu:{device},encoder,runners,renderTarget:{adaptor}};
  const target={},view={passByBit:{[RenderPassBit.SHADOW]:{_renderTarget:target}},
    lights:[{type:'spot',castShadow:true,_worldVisible:true,_shadowDataIndex:0}]};
  const timer=gpuTimer(renderer);
  try{
    const stamp=timer.begin(sample);
    runners.renderStart.items[1].renderStart();
    tracedRender(renderer,()=>adaptor._buildDescriptor(target,null,null,null,0),sample.mark,false,view,stamp);
    runners.postrender.items[0].postrender();
    timer.end();
    await sample.drain();
    expect(sample.receiveShadowGPU.mock.calls).toEqual([[5,1]]);
  }finally{timer.destroy();}
});
