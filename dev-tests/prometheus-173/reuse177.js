import {RenderPassBit} from '@pixi/3d';
import {skinningBitGpu} from '@pixi/3d/webgpu';

// Pixi already stores the current joint matrices in one GPU palette. A
// vertex attached entirely to its first joint can use that matrix directly
// in both passes. Never retain a pose, a projection or a previous frame.
const blended='any(input.aWeights != vec4<f32>(1.0, 0.0, 0.0, 0.0))';
let rigidBit;
function rigidSkinning(){
  const {gpu,attributes,structs,bindings,requires}=skinningBitGpu;
  const source=gpu.vertex.deform;
  const read=k=>'getBoneRows(input.aJoints.'+k+', renderable.bonePitIndex)';
  const blend=['x','y','z','w'].map(k=>read(k)+' * input.aWeights.'+k).join(' + ');
  const first=source.slice(0,source.indexOf(';')+1);
  if(first.trim().replace(/\s+/g,' ')!=='var skinRows = '+blend+';')
    throw Error('K2 · okänd version av Pixis ledblandning.');
  // Keep the stock summation order for every other weight vector, even
  // [0.99999994, 0, 0, 0]. Leave morphs and all three transforms in place.
  const deform=`var skinRows = ${read('x')};
        if (${blended}) {
            skinRows = ${blend.replace(read('x'),'skinRows')};
        }${source.slice(first.length)}`;
  return {name:'alea177RigidPalette',attributes,structs,bindings,requires,
    gpu:{...gpu,vertex:{...gpu.vertex,deform}}};
}

export function reuse177(){
  rigidBit??=rigidSkinning();
  let active,prior,owner,original,own,closed=false;
  let frames=0,colourCompiles=0,shadowCompiles=0;
  // Count eligible vertices in unique immutable weight buffers. These
  // counts describe the input, not invocations after culling or caching.
  const counts=new WeakMap();
  let actors,buffers,rigidVertices,inspectedVertices;
  function reset(){
    actors=new WeakSet();buffers=new WeakSet();
    frames=rigidVertices=inspectedVertices=0;
    // Both compiled paths remain cached for this activation after warmup.
  }
  reset();
  function inspect(node){
    const attr=node.skeleton&&node.geometry?.attributes?.aWeights;
    const data=attr?.buffer?.data;
    if(data&&!buffers.has(data)&&!attr.offset&&attr.stride===4*data.BYTES_PER_ELEMENT){
      const one=attr.format==='unorm8x4'?255:attr.format==='float32x4'?1:0;
      if(one){
        buffers.add(data);
        if(!counts.has(data)){
          let n=0;
          for(let i=0;i<data.length;i+=4)
            if(data[i]===one&&data[i+1]===0&&data[i+2]===0&&data[i+3]===0)n++;
          counts.set(data,n);
        }
        rigidVertices+=counts.get(data);
        inspectedVertices+=data.length/4;
      }
    }
    for(const child of node.children)inspect(child);
  }
  function inspectActor(actor){
    if(closed||actors.has(actor)||!actor.node.visible)return;
    actors.add(actor);
    inspect(actor.node);
  }

  // Scope the substitution to this view's WebGPU compiler during the
  // synchronous render. Pixi reuses the incoming array across all views.
  function compile(material,pass,view,bits,options){
    if(view!==active||!bits?.includes(skinningBitGpu))
      return original.apply(this,arguments);
    const local=bits.map(b=>b===skinningBitGpu?rigidBit:b);
    const result=original.call(this,material,pass,view,local,options);
    if(!result.shader.gpuProgram.vertex.source.includes(blended))
      throw Error('K2 · återanvändning av ledtransformer kunde inte verifieras.');
    if(pass.bit===RenderPassBit.SHADOW)shadowCompiles++;
    else if(pass.bit&RenderPassBit.MATERIAL_PASS_MASK)colourCompiles++;
    return result;
  }
  function onRender(renderer){
    prior?.call(active,renderer);
    if(owner)return;
    owner=renderer.material3d;
    original=owner.compilePassShader;
    own=Object.hasOwn(owner,'compilePassShader');
    owner.compilePassShader=compile;
    frames++;
  }
  function afterRender(){
    if(owner?.compilePassShader===compile){
      if(own)owner.compilePassShader=original;
      else delete owner.compilePassShader;
    }
    if(active?.onRender===onRender)active.onRender=prior;
    owner=original=prior=null;
  }
  function disable(){
    afterRender();
    if(active&&!active.destroyed)active._meshPipe.onShaderSettingsChanged();
    active=null;
  }
  function beforeRender(view){
    if(closed)return;
    if(active!==view){
      disable();
      active=view;
      colourCompiles=shadowCompiles=0;
      // Invalidate both direct and merged shaders on each mode change.
      view._meshPipe.onShaderSettingsChanged();
    }
    prior=view.onRender;
    view.onRender=onRender;
  }
  return {inspectActor,beforeRender,afterRender,disable,reset,destroy(){disable();closed=true;},
    stats:()=>({variant:'reuse',frames,colourCompiles,shadowCompiles,rigidVertices,inspectedVertices,
      applied:frames>0&&colourCompiles>0&&shadowCompiles>0&&rigidVertices>0})};
}
