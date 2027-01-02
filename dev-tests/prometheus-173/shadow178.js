import {Buffer,BufferUsage} from 'pixi.js';
import {Geometry3D,Material3D,Mesh3D,RenderPassBit} from '@pixi/3d';
import {skinningBitGpu} from '@pixi/3d/webgpu';

// Only Evalin 136 MAX's immutable body surfaces. Never substitute the board
// proxy, a lower tier, a morph (grip), the spear or a different actor.
// H targets the three large mixed-weight batches checked against the MAX
// source. Restrict its additional storage to these rather than the full rig.
const surfaces=/^body\/(?:eyes|eyelids|beak|scales|leather|cloth(?:Trim|Wrap)?|brass|feather(?:Body|Neck|Cheek|Throat|Crest|Coverts)?)$/;
const sharedParts=new Set(['body/feather','body/featherNeck','body/leather']);
const {SHADOW,OPAQUE}=RenderPassBit;
const posed='position = vec4<f32>(input.aPosed178, 1.0);';
const position='position = vec4<f32>(dot(skinRows[0], position), dot(skinRows[1], position), dot(skinRows[2], position), position.w);';
const stock=skinningBitGpu.gpu.vertex.deform;
const normal=stock.slice(stock.indexOf('normal ='));
const compatible=stock.includes(position)&&normal.includes('dot(skinRows[0].xyz, normal)');
const pair='getBoneRows(input.aPair178.x & 255u, renderable.bonePitIndex)';
function bit(mode,deform,attributes){
  return {...skinningBitGpu,name:'evalin178'+mode,attributes,
    gpu:{vertex:{header:skinningBitGpu.gpu.vertex.header,deform}}};
}
const rigid=bit('Rigid','let skinRows = '+pair.replace('aPair178.x','aPair178')+';\n'+position,{aPair178:'uint32'});
const blend='let skinRows = '+pair+' * bitcast<f32>(input.aPair178.y) + '+
  'getBoneRows(input.aPair178.x >> 8u, renderable.bonePitIndex) * bitcast<f32>(input.aPair178.z);';
const dual=bit('Dual',blend+'\n'+position,{aPair178:'uint32x3'});
const depth=bit('Depth',posed,{aPosed178:'float32x3'});
const colour=bit('Colour',blend+'\n'+posed+'\n'+normal,{aPosed178:'float32x3',aPair178:'uint32x3'});

// Keep the input order and every non-zero Float32 weight, even a tiny
// one. Reject the entire batch if any vertex has more than two influences.
// Pack joint indices into one word; weights follow as raw IEEE-754 words.
export function pair178(j,w,joints){
  const one=w instanceof Uint8Array?255:1;
  if(!(j instanceof Uint8Array)||!(w instanceof Float32Array||w instanceof Uint8Array)||
    !j.length||j.length%4||j.length!==w.length||!(joints>0))return;
  let single=true;
  for(let i=0;i<j.length;i+=4){
    let n=0;
    for(let k=i;k<i+4;k++){
      if(j[k]>=joints||!(w[k]>=0&&w[k]<=one))return;
      if(w[k]!==0){
        if(w[k]!==one)single=false;
        n++;
      }
    }
    if(!n||n>2)return;
    if(n===2)single=false;
  }
  if(!single&&one===255)return;
  const stride=single?1:3,data=new Uint32Array(j.length/4*stride);
  const weights=new Float32Array(data.buffer);
  for(let i=0,p=0;i<j.length;i+=4,p+=stride){
    let lane=0;
    for(let k=i;k<i+4;k++)if(w[k]!==0){
      data[p]|=j[k]<<(8*lane);
      if(!single)weights[p+1+lane]=w[k];
      lane++;
    }
  }
  return {data,single,stride:stride*4,count:j.length/4};
}

function eligible(mesh,shared){
  const g=mesh.geometry,m=mesh.material;
  if(!mesh.visible||mesh.constructor!==Mesh3D||!surfaces.test(mesh.label)||
    shared&&!sharedParts.has(mesh.label)||!mesh.skeleton||mesh.renderPassMask!==(OPAQUE|SHADOW)||
    mesh.billboardMode!=='none'||g.constructor!==Geometry3D||!g.dynamic||g.extraBits.length||
    g.topology!=='triangle-list'||g.morphTargetCount||!g.indexBuffer||!g.indices?.length||
    m.constructor!==Material3D||m.alphaMode!=='opaque'||m._descriptorOptions||m._passes[SHADOW]||
    m._passes[OPAQUE]||!m.extraBits.every(b=>b.name.startsWith('alea05')||b.name==='aleaCameraZone91'))return false;
  const {aPosition:p,aJoints:j,aWeights:w}=g.attributes;
  return p?.format==='float32x3'&&!p.offset&&p.stride===12&&p.buffer.data instanceof Float32Array&&
    j?.format==='uint8x4'&&!j.offset&&j.stride===4&&w&&!w.offset&&
    (w.format==='float32x4'&&w.stride===16||w.format==='unorm8x4'&&w.stride===4)&&
    p.buffer.data.length*4===j.buffer.data.length*3;
}

// Same row blend, dot order, bind position and current Skeleton.worldMatrix
// as Pixi. Store only object-space positions. The colour shader still uses
// the authored bind position for grain and its own original normal input.
const compute=`
@group(0) @binding(0) var<storage, read> bones: array<mat3x4<f32>>;
@group(0) @binding(1) var<storage, read> pairs: array<u32>;
@group(0) @binding(2) var<storage, read> source: array<f32>;
@group(0) @binding(3) var<storage, read_write> output178: array<f32>;
@compute @workgroup_size(64)
fn pose178(@builtin(global_invocation_id) id: vec3<u32>){
  let i = id.x * 3u;
  if (i >= arrayLength(&source)) { return; }
  let joints = pairs[i];
  let skinRows = bones[joints & 255u] * bitcast<f32>(pairs[i+1u]) +
                 bones[joints >> 8u] * bitcast<f32>(pairs[i+2u]);
  let v = vec4<f32>(source[i], source[i+1u], source[i+2u], 1.0);
  output178[i] = dot(skinRows[0], v);
  output178[i+1u] = dot(skinRows[1], v);
  output178[i+2u] = dot(skinRows[2], v);
}`;

function buffer(init){
  const b=new Buffer({usage:BufferUsage.STORAGE|BufferUsage.VERTEX|BufferUsage.COPY_DST,...init});
  b.autoGarbageCollect=false;
  return b;
}
function prepare(mesh,shared){
  const g=mesh.geometry,{aPosition:p,aJoints:j,aWeights:w}=g.attributes;
  const pair=pair178(j.buffer.data,w.buffer.data,mesh.skeleton.jointCount);
  if(!pair||shared&&(pair.single||pair.count>800000))return null;
  const buffers=[],own=init=>{const b=buffer(init);buffers.push(b);return b;};
  const packed=own({data:pair.data}),attributes={...g.attributes,
    aPair178:{buffer:packed,stride:pair.stride,offset:0,format:pair.single?'uint32':'uint32x3'}};
  const entry={mesh,g,buffers,packed,single:pair.single,count:pair.count};
  if(shared){
    entry.input=own({data:p.buffer.data});
    entry.output=own({size:p.buffer.data.byteLength});
    attributes.aPosed178={buffer:entry.output,stride:12,offset:0,format:'float32x3'};
  }
  // Distinct attribute keys prevent a stock shader and an experiment
  // from sharing Pixi's mesh-pass cache when the same rig is reused.
  entry.geometry=new Geometry3D({attributes,indices:g.indexBuffer,indexCount:g.indexCount,
    dynamic:true,bounds3D:g.bounds3D});
  return entry;
}

export function shadow178({shadow=false,shared=false}={}){
  if(shadow&&shared)throw Error('Evalins två renderingsprov måste köras separat.');
  let actor,pipe,original,system,compiler,ownUpdate,ownCompile,device,pipeline,bones,closed=false;
  let frames,dispatches,vertices,triangles,rigidVertices,surfaceFrames,verified;
  let shadowCompiles=0,colourCompiles=0;
  const cache=new Map(),swaps=[],programs=new Map(),checked=new WeakMap();
  function reset(){
    frames=dispatches=vertices=triangles=rigidVertices=surfaceFrames=verified=0;
  }
  reset();
  function inspectActor(a,p){
    if(!closed&&p?.shown&&p.id==='evalin'&&p.model==='evalin'&&!p.background)actor=a;
  }
  function compile(material,pass,view,bits,options){
    const entry=programs.get(material);
    const depthOnly=pass.bit===SHADOW;
    if(!entry||view._meshPipe!==pipe||!bits.includes(skinningBitGpu)||
       !(depthOnly||shared&&pass.bit===OPAQUE))return compiler.apply(this,arguments);
    const replacement=shared?(depthOnly?depth:colour):entry.single?rigid:dual;
    const local=bits.map(b=>b===skinningBitGpu?replacement:b);
    // The full opaque body has no alpha cutout, displacement or normal
    // dependency in the depth pass. Keep Pixi's projection and depth clamp.
    if(depthOnly)options={...options,inputs:{...options.inputs,normal:false,color:false}};
    const result=compiler.call(this,material,pass,view,local,options);
    const src=result.shader.gpuProgram.vertex.source;
    if(!src.includes(shared?'aPosed178':'aPair178'))throw Error('K2 · Evalins skuggprogram kunde inte verifieras.');
    if(depthOnly)shadowCompiles++;else colourCompiles++;
    return result;
  }

  function runPose(renderer){
    const gpu=renderer.gpu.device;
    const skeleton=actor.skeleton;
    skeleton.updateWorld();
    if(!pipeline){
      device=gpu;
      const module=gpu.createShaderModule({code:compute,label:'Evalin 178'});
      pipeline=gpu.createComputePipeline({layout:'auto',compute:{module,entryPoint:'pose178'}});
      bones=buffer({size:skeleton.worldMatrix.byteLength});
    }
    const get=b=>renderer.buffer.getGPUBuffer(b);
    const palette=get(bones);
    gpu.queue.writeBuffer(palette,0,skeleton.worldMatrix);
    // Same command encoder, *after* the meter's start timestamp and before
    // either pass. No separate submission, async readback or previous pose.
    renderer.encoder.finishRenderPass();
    const pass=renderer.encoder.commandEncoder.beginComputePass({label:'Evalin 178'});
    try{
      pass.setPipeline(pipeline);
      for(const e of swaps){
        e.bind??=gpu.createBindGroup({layout:pipeline.getBindGroupLayout(0),
          entries:[palette,get(e.packed),get(e.input),get(e.output)].map((buffer,binding)=>({binding,resource:{buffer}}))});
        pass.setBindGroup(0,e.bind);
        pass.dispatchWorkgroups(Math.ceil(e.count/64));
        dispatches++;
      }
    }finally{pass.end();}
  }
  function update(session){
    const {renderer}=session;
    const gpu=renderer.gpu?.device;
    if(!gpu||!renderer.material3d?.compilePassShader||!actor||system||
      shared&&(!renderer.encoder?.commandEncoder||!gpu.createComputePipeline||!renderer.buffer?.getGPUBuffer||
      !renderer.encoder.finishRenderPass||device&&device!==gpu))return original.call(this,session);
    for(const mesh of actor.node.children){
      if(!eligible(mesh,shared)||mesh.skeleton!==actor.skeleton||mesh.material._meshUsers?.items?.length!==1)continue;
      if(!cache.has(mesh.geometry))cache.set(mesh.geometry,prepare(mesh,shared));
      const entry=cache.get(mesh.geometry);
      if(!entry||entry.mesh!==mesh)continue;
      swaps.push(entry);
      programs.set(mesh.material,entry);
      mesh.geometry=entry.geometry;
      surfaceFrames++;
      vertices+=entry.count;
      if(entry.single)rigidVertices+=entry.count;
      triangles+=entry.g.indices.length/3;
    }
    if(swaps.length){
      if(shared)runPose(renderer);
      frames++;
      system=renderer.material3d;
      ownCompile=Object.hasOwn(system,'compilePassShader');
      compiler=system.compilePassShader;
      system.compilePassShader=compile;
    }
    return original.call(this,session);
  }
  function beforeRender(view,terrain,ready){
    if(closed||!actor||!actor.node.visible||!ready.some(p=>p.id==='evalin'&&p.shown&&!p.background)||
      !compatible||!(shadow||shared)||typeof view._meshPipe?.update!=='function')return;
    pipe=view._meshPipe;
    ownUpdate=Object.hasOwn(pipe,'update');
    original=pipe.update;
    pipe.update=update;
  }
  // A second trial on the same actor can pick up a previously compiled
  // shader from Pixi. Confirm the selected shader even on those cache hits.
  function valid(mesh,pass){
    const record=mesh._passCache?.[pass],shader=record?.mergedShader??record?.shader;
    if(!shader)return false;
    if(!checked.has(shader))checked.set(shader,!!shader.gpuProgram?.vertex?.source.includes(
      shared?'input.aPosed178':'input.aPair178'));
    return checked.get(shader);
  }
  function afterRender(){
    if(system?.compilePassShader===compile){
      if(ownCompile)system.compilePassShader=compiler;
      else delete system.compilePassShader;
    }
    if(pipe?.update===update){
      if(ownUpdate)pipe.update=original;
      else delete pipe.update;
    }
    for(const {mesh,geometry,g} of swaps)if(!mesh.destroyed&&mesh.geometry===geometry){
      if(valid(mesh,SHADOW)&&(!shared||valid(mesh,OPAQUE)))verified++;
      mesh.geometry=g;
    }
    swaps.length=0;programs.clear();
    pipe=actor=original=system=compiler=null;
  }
  function destroy(){
    afterRender();
    closed=true;
    for(const e of cache.values())if(e){
      e.geometry.destroy(false);
      for(const b of e.buffers)b.destroy();
    }
    cache.clear();bones?.destroy();device=bones=pipeline=null;
  }
  return {inspectActor,beforeRender,afterRender,reset,destroy,
    stats:()=>({shadow,shared,frames,surfaceFrames,vertices,triangles,rigidVertices,dispatches,
      shadowCompiles,colourCompiles,verified,
      applied:frames>0&&verified===surfaceFrames&&(!shared||dispatches===surfaceFrames)})};
}
