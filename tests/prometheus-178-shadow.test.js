import {expect,it,vi} from 'vitest';
import {Container3D,Geometry3D,Material3D,Mesh3D,RenderPassBit,Skeleton,View3D} from '@pixi/3d';
import {MaterialSystemGpu,MeshAdaptorGpu} from '@pixi/3d/webgpu';
import {finish} from '../features/map/prometheus/pixi-surfaces.js';
import {cameraHitBit} from '../features/map/prometheus/hit-zone-pulse.js';
import {pair178,shadow178} from '../dev-tests/prometheus-173/shadow178.js';

const who={shown:true,id:'evalin',model:'evalin'};
const passes=[
  {bit:RenderPassBit.OPAQUE,name:'opaque',level:'color',materialBits:[]},
  {bit:RenderPassBit.SHADOW,name:'shadow',level:'cutout',materialBits:[]}
];
function fixture(single=false){
  const weights=single?new Uint8Array([255,0,0,0,255,0,0,0,255,0,0,0]):
    new Float32Array([1,0,0,0,0,0,.5,.5,.25,0,.75,0]);
  const geometry=new Geometry3D({positions:new Float32Array([1,2,3,4,5,6,7,8,9]),normals:new Float32Array(9),
    colors:new Float32Array(12),colors1:new Uint8Array(12),indices:new Uint16Array([0,1,2]),
    joints:new Uint8Array([1,0,0,0,0,0,0,1,1,0,0,0]),interleave:false,quantizeNormals:false,
    weights,dynamic:true});
  const matrices=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1, 1,0,0,0,0,1,0,0,0,0,1,0,1,2,3,1]);
  const skeleton=new Skeleton({parent:new Int16Array([-1,-1]),joints:new Int16Array([0,1]),inverseBindMatrices:matrices});
  const material=new Material3D({vertexColors:true,
    extraBits:[finish('evalin',{name:'feather',metallic:0,evalinMax:true,evalin134:true,evalin136:true},true),cameraHitBit]});
  const mesh=new Mesh3D({label:'body/feather',geometry,skeleton,material,castShadow:true,receiveShadow:true});
  const view=new View3D(),actor={node:view.root.addChild(new Container3D()),skeleton};
  actor.node.addChild(mesh);
  const logs=[],uploads=[],buffers=new Set();
  const pass={setBindGroup(){},setPipeline(){},dispatchWorkgroups(n){logs.push('dispatch '+n);},end(){logs.push('end');}};
  const device={limits:{maxStorageBuffersPerShaderStage:8,maxSamplersPerShaderStage:16,maxSampledTexturesPerShaderStage:16},
    createShaderModule:vi.fn(o=>o),createComputePipeline:()=>({getBindGroupLayout(){}}),createBindGroup:o=>o,
    queue:{writeBuffer:(b,o,v)=>uploads.push([...v]),submit:vi.fn()}};
  const renderer={gpu:{device},buffer:{getGPUBuffer:b=>{buffers.add(b);return b;}},
    encoder:{commandEncoder:{beginComputePass:()=>pass},finishRenderPass(){}}};
  const system=renderer.material3d=new MaterialSystemGpu(renderer);
  const adaptor=Object.assign(Object.create(MeshAdaptorGpu.prototype),{_renderer:renderer,_view3d:view});
  const pipe=view._meshPipe;
  function draw(){
    return passes.map(p=>{
      logs.push(p.name);
      pipe._ensurePassShader(mesh,{},p,adaptor);
      return mesh._passCache[p.bit].shader.gpuProgram.vertex.source;
    });
  }
  pipe.update=draw;
  function render(test,person=who){
    test.inspectActor(actor,person);
    try{
      test.beforeRender(view,{},[person]);
      return pipe.update({renderer});
    }finally{test.afterRender();}
  }
  return {draw,render,logs,uploads,buffers,device,system,renderer,mesh,geometry,matrices,skeleton,pipe};
}

it('keeps the active joint order, raw float weights and tiny nonzero influences',()=>{
  const epsilon=2**-23;
  const j=new Uint8Array([1,2,3,4,4,3,2,1]);
  const w=new Float32Array([0,0,1,0,epsilon,0,1-epsilon,0]);
  const {data,single}=pair178(j,w,5),f=new Float32Array(data.buffer);
  expect(single).toBe(false);
  expect([data[0],data[3]]).toEqual([3,4+(2<<8)]);
  expect([f[1],f[2],f[4],f[5]]).toEqual([1,0,epsilon,1-epsilon]);
  for(const a of [[.5,.25,.25,0],[0,0,0,0],[1,NaN,0,0],[-.1,.9,.2,0]])
    expect(pair178(j.slice(0,4),new Float32Array(a),5)).toBeUndefined();
  expect(pair178(j,w,4)).toBeUndefined();
});

it.each([true,false])('switches only the real opaque shadow program, preserving full colour and restoring stock (rigid %s)',single=>{
  const h=fixture(single),stock=h.draw(),compiler=h.system.compilePassShader;
  const test=shadow178({shadow:true});
  const [colour,depth]=h.render(test);
  expect(colour).toBe(stock[0]);
  expect(depth).toContain('input.aPair178');
  expect(depth).not.toContain('input.aWeights');
  expect(depth.includes('bitcast<f32>(input.aPair178.y)')).toBe(!single);
  expect(h.mesh.geometry).toBe(h.geometry);
  expect(h.system.compilePassShader).toBe(compiler);
  expect(h.draw()).toEqual(stock);
  expect(test.stats()).toMatchObject({applied:true,frames:1,rigidVertices:single?3:0,colourCompiles:0,dispatches:0});
  test.reset();
  expect(test.stats().applied).toBe(false);
  test.destroy();
  expect(h.geometry.indexBuffer.destroyed).toBe(false);
});

it('dispatches H once per new pose on the measured encoder before both passes, reusing buffers but not positions',()=>{
  const h=fixture(),test=shadow178({shared:true});
  for(let i=0;i<2;i++){
    h.matrices[28]=i+1;
    h.skeleton.dirty=true;
    const [colour,depth]=h.render(test);
    for(const src of [colour,depth])expect(src).toContain('input.aPosed178');
    expect(colour).toContain('output.vAleaBind=input.aPosition.xyz');
    expect(colour).toContain('input.aPair178');
    expect(depth).not.toContain('input.aPair178');
  }
  expect(h.logs).toEqual(Array(2).fill(['dispatch 1','end','opaque','shadow']).flat());
  expect(h.uploads[0]).not.toEqual(h.uploads[1]);
  expect(h.device.queue.submit).not.toHaveBeenCalled();
  expect(h.device.createShaderModule).toHaveBeenCalledOnce();
  expect(h.buffers.size).toBe(4);
  expect(test.stats()).toMatchObject({applied:true,frames:2,dispatches:2,triangles:2,vertices:6});
  test.destroy();
  expect([...h.buffers].every(b=>b.destroyed)).toBe(true);
  expect(h.geometry.attributes.aPosition.buffer.destroyed).toBe(false);
});

it('verifies cached pass shaders on a later trial with fresh position buffers',()=>{
  const h=fixture();
  for(const shared of [false,true])for(let i=0;i<2;i++){
    const trial=shadow178({shared,shadow:!shared});
    h.render(trial);
    expect(trial.stats()).toMatchObject({applied:true,verified:1,shadowCompiles:i===0?1:0});
    trial.destroy();
    h.draw();
  }
});

it('ignores unknown parts and backgrounds, restoring all state after an interrupted render',()=>{
  const h=fixture(),test=shadow178({shared:true}),stock=h.draw();
  expect(h.render(test,{...who,background:true})).toEqual(stock);
  h.mesh.label='spear/oak';
  expect(h.render(test)).toEqual(stock);
  expect(test.stats().applied).toBe(false);
  h.mesh.label='body/feather';
  const fail=()=>{throw Error('interrupted');};
  const original=h.system.compilePassShader;
  h.pipe.update=fail;
  expect(()=>h.render(test)).toThrow('interrupted');
  expect(h.pipe.update).toBe(fail);
  expect(h.mesh.geometry).toBe(h.geometry);
  expect(h.system.compilePassShader).toBe(original);
  test.destroy();
  expect(()=>shadow178({shared:true,shadow:true})).toThrow();
});
