// Look ahead within this initiative only. Never infer the next round or
// obtain an off-board actor from the roster. A model key grants no pose.
export function nextModel(fight,items,visible){
  const order=fight.initiative?.order;
  if(!Array.isArray(order))return;
  const index=order.indexOf(fight.active_actor_id);
  if(index<0)return;
  for(let i=index+1;i<order.length;i++){
    const p=items.find(a=>a.id===order[i]);
    if(p?.shown&&!p.held&&p.model&&visible(p))return p.model;
  }
}

// The 8.24 pipeline keys immutable GPUShaderModules by complete WGSL.
// Experiment only. Never share pipelines, poses, draw lists, bind groups
// or buffers between renderers. Context changes replace Pixi's cache.
export function shareModules(owner,lens){
  const source=owner?.pipeline,target=lens?.pipeline;
  if(!owner?.gpu?.device||owner.gpu.device!==lens?.gpu?.device||
     typeof source?._getModule!=='function'||typeof target?._getModule!=='function'||
     !source._moduleCache||!target._moduleCache||
     Object.getPrototypeOf(source._moduleCache)!==null||Object.getPrototypeOf(target._moduleCache)!==null)return false;
  Object.assign(source._moduleCache,target._moduleCache);
  target._moduleCache=source._moduleCache;
  return true;
}

// Yield the actual Pixi resources. A shared CPU asset can have two entirely
// different renderer caches, even when the cameras share a WebGPU device.
// The static geometry atlas belongs to MeshPipe. Only dynamic meshes use
// their own vertex and index buffers on the GPU.
export function* modelResources(renderer,root,materials){
  const stack=[root];
  let store;
  while(stack.length){
    const node=stack.pop();
    if(node.destroyed)continue;
    if(node.children?.length)stack.push(...node.children);
    if(materials){
      // Sprites and the two landscape meshes are regular Pixi 2D textures.
      const source=node.texture?.source;
      if(source)yield source;
      // Pixi 2D exposes a deprecated material getter. Only a 3D part
      // needs the material store and its extra texture slots.
      const material=source?null:node.material;
      if(material&&!material.destroyed){
        // @pixi/3d 0.2 registers a row at first use. Register only an
        // unowned row: register() would steal it from another renderer.
        // Pixi flushes dirty rows at render and removes them on destroy.
        if(material._uploadQueue===null&&material.materialIndex===-1){
          store??=renderer.material3d?.materialStoreBuffer;
          store?.register?.(material);
        }
        // Includes custom slots such as Lyra's strand and pose textures.
        for(const texture of material._textures??[])if(texture?.source)yield texture.source;
      }
    }
    if(node.geometry?.dynamic)yield* node.geometry.buffers;
  }
  // Growth replaces the data texture. Read the current source only after
  // all the detached meshes have registered, never retain a retired one.
  if(store?.texture?.source)yield store.texture.source;
}

// The mesh adaptor of @pixi/3d 0.2 compiles in the renderer's own material
// cache with bind:false. Prepare one pass at a time without ever attaching
// the rig, borrowing a camera pose, drawing, or mutating the live mesh list.
// If Pixi changes, the regular draw is always authoritative.
export function* warmPasses(view,renderer,node,offer){
  const pipe=view?._meshPipe,pipeline=renderer?.pipeline;
  if(!renderer?.gpu?.device||!pipe?.sceneBatch||!pipe.adaptor?.compilePassShader||
     !view.passByBit||!pipeline?._getModule)return;
  const stack=[node];
  while(stack.length){
    const mesh=stack.pop();
    if(mesh.children?.length)stack.push(...mesh.children);
    if(!mesh.geometry||!mesh.material)continue;
    for(let bits=mesh.renderPassMask;bits;bits&=bits-1){
      const pass=view.passByBit[bits&-bits];
      if(!pass)continue;
      const {shader}=pipe.adaptor.compilePassShader(mesh,pipe.sceneBatch,pass);
      const program=shader?.gpuProgram;
      if(program&&(!shader._overrides||renderer.limits?.supportsOverrideConstants)){
        const v=program.vertex.source,f=program.fragment.source;
        pipeline._getModule(v,program.name);
        if(f!==v)pipeline._getModule(f,program.name);
        offer?.(mesh,pass,shader);
      }
      yield;
    }
  }
}
