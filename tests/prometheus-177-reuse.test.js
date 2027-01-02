import {expect,it,vi} from 'vitest';
import {Geometry3D,Material3D,Mesh3D,RenderPassBit,Skeleton,View3D} from '@pixi/3d';
import {MaterialSystemGpu,MeshAdaptorGpu,meshShaderBitsGpu,skinningBitGpu} from '@pixi/3d/webgpu';
import {reuse177} from '../dev-tests/prometheus-173/reuse177.js';

const passes=[
  {bit:RenderPassBit.OPAQUE,name:'opaque',level:'color',materialBits:[]},
  {bit:RenderPassBit.SHADOW,name:'shadow',level:'shape',materialBits:[]}
];
function actor(){
  const geometry=new Geometry3D({positions:new Float32Array(9),normals:new Float32Array(9),
    indices:new Uint16Array([0,1,2]),joints:new Uint8Array(12),interleave:false,quantizeNormals:false,
    weights:new Float32Array([1,0,0,0, .99999994,0,0,0, .5,.5,0,0]),dynamic:true});
  const skeleton=new Skeleton({parent:new Int16Array([-1]),joints:new Int16Array([0]),
    inverseBindMatrices:new Float32Array(16)});
  return {node:new Mesh3D({geometry,skeleton,material:new Material3D(),castShadow:true,receiveShadow:true})};
}

it('switches real Pixi colour and shadow programs on and off on the same renderer',()=>{
  const limits={maxStorageBuffersPerShaderStage:8,maxSamplersPerShaderStage:16,maxSampledTexturesPerShaderStage:16};
  const renderer={gpu:{device:{limits}},limits:{minUniformBufferOffsetAlignment:256}};
  const system=renderer.material3d=new MaterialSystemGpu(renderer);
  const stock=system.compilePassShader,view=new View3D(),board=new View3D();
  const previous=view.onRender=vi.fn(),rig=actor(),mesh=rig.node,other=actor().node;
  // Use Pixi's real per-mesh and per-material caches, adaptor and WGSL
  // generator. No GPU device or bind group is needed to choose a program.
  function draw(target,node){
    const adaptor=Object.assign(Object.create(MeshAdaptorGpu.prototype),{_renderer:renderer,_view3d:target});
    return passes.map(pass=>{
      target._meshPipe._ensurePassShader(node,{},pass,adaptor);
      return node._passCache[pass.bit].shader.gpuProgram.vertex.source;
    });
  }
  const basic=draw(view,mesh),test=reuse177();
  function frame(){
    test.inspectActor(rig);
    try{
      test.beforeRender(view);
      view._onRender(renderer);
      const source=draw(view,mesh);
      expect(meshShaderBitsGpu(mesh)).toContain(skinningBitGpu);
      expect(draw(board,other)).toEqual(basic);
      return source;
    }finally{test.afterRender();}
  }
  const fast=frame();
  expect(system.compilePassShader).toBe(stock);
  expect(Object.hasOwn(system,'compilePassShader')).toBe(false);
  expect(view.onRender).toBe(previous);
  expect(previous).toHaveBeenCalledWith(renderer);
  for(const [i,source] of fast.entries()){
    expect(source).toContain('if (any(input.aWeights != vec4<f32>(1.0, 0.0, 0.0, 0.0)))');
    const fetch='getBoneRows(input.aJoints.x, renderable.bonePitIndex)';
    expect(source).toContain('var skinRows = '+fetch+';');
    // Expand the fallback branch and compare against stock through the
    // remainder of each shader, including normals, tangents and projection.
    const fallback=source.slice(source.indexOf('skinRows * input.aWeights.x'))
      .replace('skinRows',fetch).replace(/;\s*}/,';');
    expect(fallback.replace(/\s/g,'')).toBe(basic[i].slice(basic[i].indexOf(fetch)).replace(/\s/g,''));
  }
  test.reset();
  expect(test.stats()).toMatchObject({frames:0,applied:false,rigidVertices:0});
  expect(frame()).toEqual(fast);
  expect(test.stats()).toMatchObject({frames:1,applied:true,colourCompiles:1,shadowCompiles:1,
    rigidVertices:1,inspectedVertices:3});
  test.disable();
  expect(draw(view,mesh)).toEqual(basic);
  expect(frame()).toEqual(fast);
  test.destroy();
  expect(draw(view,mesh)).toEqual(basic);
});

it('counts rigid inputs once per weight buffer and never confirms a trial from inputs alone',()=>{
  const test=reuse177(),rig=actor(),packed=actor();
  const data=new Uint8Array([255,0,0,0, 250,5,0,0, 255,0,0,1]);
  packed.node.geometry.attributes.aWeights={format:'unorm8x4',buffer:{data},stride:4,offset:0};
  test.inspectActor(rig);test.inspectActor(rig);test.inspectActor(packed);
  test.inspectActor({node:packed.node});
  expect(test.stats()).toMatchObject({applied:false,rigidVertices:2,inspectedVertices:6});
  test.destroy();
});

it('restores a pre-existing compiler and callback even if rendering aborts',()=>{
  const view=new View3D(),previous=view.onRender=vi.fn(),test=reuse177();
  const stock=vi.fn(()=>{throw Error('interrupted');});
  const renderer={material3d:{compilePassShader:stock}};
  expect(()=>{
    try{
      test.beforeRender(view);
      view._onRender(renderer);
      renderer.material3d.compilePassShader(null,passes[0],view,[skinningBitGpu]);
    }finally{test.afterRender();}
  }).toThrow('interrupted');
  expect(renderer.material3d.compilePassShader).toBe(stock);
  expect(view.onRender).toBe(previous);
  expect(test.stats().applied).toBe(false);
  test.destroy();
});
