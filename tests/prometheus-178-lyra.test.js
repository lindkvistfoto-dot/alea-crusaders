import {expect,it} from 'vitest';
import {Buffer,BufferUsage,Texture} from 'pixi.js';
import {Geometry3D,Mesh3D,RenderPassBit,View3D} from '@pixi/3d';
import {MaterialSystemGpu,MeshAdaptorGpu} from '@pixi/3d/webgpu';
import {makeMaterial} from '../features/map/prometheus/lyra-139/shader.js';
import {performer} from '../features/map/prometheus/lyra-139/motion.js';
import {compactHairMaterial,hairContext,ribbons} from '../features/map/prometheus/lyra-139/hair.js';
import {lyra178} from '../dev-tests/prometheus-173/lyra178.js';

const {OPAQUE,SHADOW}=RenderPassBit;
const cloth=['hood','sjal','cloak','skirt','sleeves','belt','boots','lace'];
function fixture(){
  const view=new View3D(),palette=performer(new Float32Array(462*241)).texture;
  const limits={maxStorageBuffersPerShaderStage:8,maxSamplersPerShaderStage:16,maxSampledTexturesPerShaderStage:16};
  const renderer={gpu:{device:{limits}},limits:{minUniformBufferOffsetAlignment:256}};
  renderer.material3d=new MaterialSystemGpu(renderer);
  const adaptor=Object.assign(Object.create(MeshAdaptorGpu.prototype),{_renderer:renderer,_view3d:view});
  const passes=[{bit:OPAQUE,name:'opaque',level:'color',materialBits:[]},
    {bit:SHADOW,name:'shadow',level:'shape',materialBits:[]}];
  const attr=(data,format,stride)=>({buffer:new Buffer({data,usage:BufferUsage.VERTEX|BufferUsage.COPY_DST}),format,stride,offset:0});
  const garment=new Geometry3D({indices:new Uint16Array([0,1,2]),dynamic:true,attributes:{
    aPosition:attr(new Float32Array(9),'float32x3',12),aBasis:attr(new Int16Array(12),'snorm16x4',8),
    aWeight:attr(new Uint8Array([255,0,0,0,123,132,0,0,1,1,1,252]),'unorm8x4',4),
    aDye:attr(new Uint8Array(12),'unorm8x4',4),
    aStudio:attr(new Uint8Array(12),'unorm8x4',4),aDetail:attr(new Uint8Array(12),'unorm8x4',4)
  }});
  function mesh(id){
    const hair=id==='hair';
    let material=makeMaterial(id,palette,Texture.WHITE,null,null,'full',true,true),geometry=garment;
    if(hair){
      const size={x:1,y:1,z:1};
      [geometry]=ribbons({height:1,raw:new Uint8Array(2048*4),center:size,size,
        runs:[{start:0,len:5,count:1,points:5}]},hairContext());
      material=compactHairMaterial(geometry,material);
    }
    const m=new Mesh3D({geometry,material,castShadow:!hair,receiveShadow:false});
    m.label='131/'+id;
    return m;
  }
  function draw(node){
    return passes.filter(p=>node.renderPassMask&p.bit).map(pass=>{
      view._meshPipe._ensurePassShader(node,{},pass,adaptor);
      const program=node._passCache[pass.bit].shader.gpuProgram;
      const code=program.fragment.source;
      return {vertex:program.vertex.source,fragment:code.slice(code.indexOf('@fragment'))};
    });
  }
  return {palette,mesh,draw};
}
const subject={model:'lyra',id:'lyra'};
it('keeps hair ribbons, shadow policy and colours unchanged and restores the original programs',()=>{
  const {mesh,draw}=fixture(),strand=mesh('hair'),hood=mesh('hood');
  const actor={node:{visible:true,children:[strand,hood]}};
  const stock=draw(strand),bits=strand.material.extraBits,initial=hood.material.extraBits;
  const test=lyra178({hair:true});
  test.inspectActor(actor,subject);
  test.beforeRender();
  const next=draw(strand);
  test.afterRender();
  expect(next).toHaveLength(1);
  expect(next[0].vertex).toContain('let lyra178Joint=vec4<i32>(4,6,0,0)');
  expect(next[0].vertex).not.toContain('output.vStudio=textureLoad');
  expect(next[0].vertex).toContain('output.vStudio=vec4<f32>(rest131,1.);');
  expect(next[0].vertex).toContain('if(influence131.y != 0.0)');
  expect(next[0].fragment).toBe(stock[0].fragment);
  expect(hood.material.extraBits).toBe(initial);
  expect(test.stats()).toMatchObject({applied:true,hair:{frames:1,meshes:1,peakTriangles:8,shadow:false}});
  test.reset();
  expect(test.stats().applied).toBe(false);
  test.destroy();
  expect(strand.material.extraBits).toBe(bits);
  expect(draw(strand)).toEqual(stock);
});
it('specializes all eight garments in both actual Pixi shader passes, preserving weights and colour',()=>{
  const {mesh,draw}=fixture(),body=mesh('body'),original=body.material.extraBits;
  const meshes=cloth.map(mesh),actor={node:{visible:true,children:[...meshes,body]}};
  const stock=meshes.map(draw),test=lyra178({clothes:true});
  test.inspectActor(actor,subject);
  test.beforeRender();
  for(const [i,m] of meshes.entries()){
    const src=draw(m);
    expect(src).toHaveLength(2);
    for(const [j,{vertex,fragment}] of src.entries()){
      expect(vertex).toContain('let lyra178Joint=');
      expect(vertex).toMatch(/fn samplePoseMapDirect[\s\S]*?textureSampleGrad\(uMaterialTexture1,/);
      expect(vertex.match(/textureLoad\(uMaterialTexture1,/g)).toHaveLength(16);
      expect(vertex.match(/if\(influence131\.[xyzw] != 0.0\)/g)).toHaveLength(3);
      expect(vertex).toContain('let real131=qr178x*(influence131.x / 32766.0)+qr178y*(influence131.y / 32766.0)');
      expect(vertex).toContain('qd178w*(influence131.w / 2048.0)');
      expect(vertex.slice(vertex.indexOf('let inv131='))).toBe(stock[i][j].vertex.slice(stock[i][j].vertex.indexOf('let inv131=')));
      expect(fragment).toBe(stock[i][j].fragment);
    }
  }
  test.afterRender();
  expect(test.stats().clothes).toMatchObject({applied:true,meshes:8,colour:true,shadow:true});
  expect(body.material.extraBits).toBe(original);
  test.destroy();
  expect(meshes.map(draw)).toEqual(stock);
});
it('declines extras, invisible roles, non-nearest palettes and unsupported shaders',()=>{
  const {mesh,palette}=fixture(),strand=mesh('hair'),bits=strand.material.extraBits;
  const test=lyra178({hair:true});
  const actor={node:{visible:true,children:[strand]}};
  for(const p of [{...subject,background:true},{model:'astrid'}]){
    test.inspectActor(actor,p);test.beforeRender();test.afterRender();
    expect(strand.material.extraBits).toBe(bits);
  }
  actor.node.visible=false;
  test.inspectActor(actor,subject);test.beforeRender();test.afterRender();
  expect(strand.material.extraBits).toBe(bits);
  actor.node.visible=true;
  palette.source.scaleMode='linear';
  test.inspectActor(actor,subject);test.beforeRender();test.afterRender();
  expect(test.stats()).toMatchObject({applied:false,hair:{unsupported:1}});
  expect(strand.material.extraBits).toBe(bits);
  test.destroy();
});

it('fully removes texture reads for unused weight channels without dropping tiny nonzero weights',()=>{
  const {mesh,draw}=fixture(),hood=mesh('hood');
  hood.geometry.attributes.aWeight.buffer.data.set([255,0,0,0,254,1,0,0,255,0,0,0]);
  const actor={node:{visible:true,children:[hood]}},test=lyra178({clothes:true});
  test.inspectActor(actor,subject);test.beforeRender();
  for(const {vertex} of draw(hood)){
    expect(vertex.match(/textureLoad\(uMaterialTexture1,/g)).toHaveLength(8);
    expect(vertex).toContain('if(influence131.y != 0.0)');
    expect(vertex).not.toContain('lyra178Joint.z');
    expect(vertex).not.toContain('lyra178Joint.w');
  }
  test.afterRender();
  expect(test.stats().clothes).toMatchObject({applied:true,weightSlots:12,zeroSlots:8});
  test.destroy();
});
