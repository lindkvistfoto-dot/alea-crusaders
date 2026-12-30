import {warmPasses} from './lens-warmup.js';

// No submitted frames or shared rigs. Each device owns its modules,
// materials and buffers. One step per idle callback, even on a 120 Hz screen.
export function* fireResources(view,renderer,node,offer){
  const stack=[node],seen=new Set();
  while(stack.length){
    const part=stack.pop();
    if(part.children)stack.push(...part.children);
    const g=part.geometry;
    if(!g?.dynamic||!renderer?.gpu?.device||!renderer.buffer?.getGPUBuffer)continue;
    // Pack the detached face in this renderer's own arena. Pixi syncs
    // pending deltas and rebinds any grown store on the next live pass.
    // Never claim geometry already packed by a different renderer.
    if(g._morphTargets?.length&&!g._morphStore&&renderer.mesh3d?.morphStoreBuffer?.uploadDeltas){
      renderer.mesh3d.morphStoreBuffer.uploadDeltas(g);
      yield;
    }
    for(const buffer of g.buffers){
      if(seen.has(buffer)||buffer.destroyed||!buffer.data?.byteLength)continue;
      renderer.buffer.getGPUBuffer(buffer);
      seen.add(buffer);
      yield;
    }
  }
  yield* warmPasses(view,renderer,node,offer);
}

export function fireForecast(view,renderer,signal){
  const jobs=new WeakMap(),pipelines=firePipelines(view,renderer);
  let ticket,closed=false;
  function step(root){
    if(!root||root.destroyed)return false;
    let job=jobs.get(root);
    if(job===false)return false;
    try{
      if(!job)jobs.set(root,job=fireResources(view,renderer,root,pipelines.offer));
      if(!job.next().done)return true;
    }catch{/* An unsupported Pixi adaptor must not prevent a real cast. */}
    jobs.set(root,false);
    return false;
  }
  // The attachment starts with the two MA01C meshes. The spirit is
  // attached asynchronously, so give it a separate pass even on slow I/O.
  function advance(mage,element,casterSlot){
    if(closed||signal.aborted||globalThis.document?.hidden)return;
    const prep=mage?.prepareFire?.();
    if(step(element?.node))return true;
    if(prep&&(step(prep.root.children[0])||step(prep.root.children[1])))return true;
    if(prep&&step(prep.figure))return true;
    if(prep&&!prep.figure)return true;
    // The slot leaves the spare pool when promoted, disposed or failed.
    // The next idle tick will then stop working on it.
    if(casterSlot&&(!casterSlot.actor||step(casterSlot.actor.node)))return true;
    return false;
  }
  function schedule(getActors,mark,done){
    if(closed||ticket!=null||signal.aborted||globalThis.document?.hidden)return;
    const run=deadline=>{
      ticket=undefined;
      if(closed||signal.aborted||globalThis.document?.hidden||deadline&&deadline.timeRemaining()<2)return;
      const at=mark?.();
      try{
        const pair=getActors();
        if(pair&&advance(...pair)===false)done(...pair);
      }catch{/* Optional forecast. A real request can still load the spell. */}
      finally{mark?.('fireWarm',at);}
    };
    ticket=globalThis.requestIdleCallback?requestIdleCallback(run):setTimeout(run,0);
  }
  function destroy(){
    closed=true;pipelines.clear();
    if(ticket!=null)(globalThis.cancelIdleCallback??clearTimeout)(ticket);
  }
  return {advance,schedule,destroy,render:pipelines.render};
}

// Pipeline state depends on the active render target (colour/depth,
// samples and winding). Ask Pixi for a cached pipeline only inside the
// matching live pass. Never bind it or submit the detached mesh.
export function firePipelines(view,renderer){
  const list=[];
  function offer(mesh,pass,shader){
    if(!renderer?.pipeline?.getPipeline||!mesh.geometry.dynamic||!pass.bit||
       !shader?.gpuProgram||list.length>=24)return;
    list.push({mesh,pass,shader,ttl:24});
  }
  function render(draw){
    if(!list.length)return draw();
    const pipe=view._meshPipe;
    for(let i=list.length-1;i>=0;i--){
      const job=list[i];
      if(--job.ttl<=0||job.mesh.destroyed||job.shader._destroyed)list.splice(i,1);
    }
    if(!list.length||typeof pipe?.draw!=='function')return draw();
    const original=pipe.draw,own=Object.hasOwn(pipe,'draw');
    let used=false;
    function drawPass(options,session){
      if(!used&&session?.renderer===renderer){
        const index=list.findIndex(job=>job.pass.bit===options?.passBit);
        if(index!==-1){
          used=true;
          const [{mesh,pass,shader}]=list.splice(index,1);
          try{
            const material=mesh.material,entry=material._passes?.[pass.bit];
            const desc=pass.level||entry?.shaderDescriptor||pass.descriptor?.shaderDescriptor?pass.descriptor:null;
            const state=entry?.state||desc?.state||material.state;
            const topology=entry?.topology||desc?.topology||material.topology||mesh.geometry.topology;
            renderer.pipeline.getPipeline(mesh.geometry,shader.gpuProgram,state,topology,shader._overrides);
          }catch{/* Live rendering always resolves its own material. */}
        }
      }
      return original.call(this,options,session);
    }
    try{pipe.draw=drawPass;}catch{list.length=0;return draw();}
    try{return draw();}
    finally{if(own)pipe.draw=original;else delete pipe.draw;}
  }
  return {offer,render,clear(){list.length=0;}};
}
