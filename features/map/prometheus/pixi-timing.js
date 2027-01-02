import {modelResources} from './lens-warmup.js';

// Device features and limits used by PixiJS 8.24 plus the optional timer.
// With no timestamps let Pixi create its usual device. A supplied device is
// owned by the scene and must also be destroyed if app.init fails.
export async function timedDevice(adapter){
  try{
    if(!adapter?.features.has('timestamp-query')||!adapter.features.has('indirect-first-instance'))return null;
    const features=['texture-compression-bc','texture-compression-astc','texture-compression-etc2',
      'indirect-first-instance','bgra8unorm-storage','texture-formats-tier1','rg11b10ufloat-renderable','timestamp-query'];
    const limits=['maxTextureDimension2D','maxSampledTexturesPerShaderStage','maxSamplersPerShaderStage','minUniformBufferOffsetAlignment',
      'maxBufferSize','maxStorageBufferBindingSize'];
    const device=await adapter.requestDevice({
      requiredFeatures:features.filter(f=>adapter.features.has(f)),
      requiredLimits:Object.fromEntries(limits.map(k=>[k,adapter.limits[k]]))
    });
    return {adapter,device};
  }catch{return null;}
}

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export function warmSource(renderer,source,preload){
  // Consult the current meter only for the synchronous upload. It can start
  // or stop while an actor decodes, or between two budgeted chunks.
  let mark,start;
  try{mark=preload.getTextureMark?.();start=mark?.();}catch{/* Optional meter. */}
  try{renderer.texture.initSource(source);}
  finally{
    if(mark?.texture)try{
      mark.texture(source,start,mark(),preload.lens,true,source===renderer.material3d?.materialStoreBuffer?.texture?.source);
    }catch{/* Diagnostics cannot affect normal preparation. */}
  }
}

// MAX streams buffers during decode. A non-blocking second pass also
// covers material textures and non-MAX dynamic meshes (notably Evalin 136).
// Use the original resources and Pixi's normal cache, GC and destruction.
export function maxUpload(renderer,signal,active,preload){
  const device=renderer?.gpu?.device;
  if(!device||typeof renderer.buffer?.getGPUBuffer!=='function'||
     globalThis.matchMedia?.('(pointer: coarse)')?.matches)return;
  const textures=preload&&typeof renderer.texture?.initSource==='function';
  const uploaded=new WeakSet();
  let disabled=false;
  const allowed=()=>!disabled&&!signal.aborted&&!globalThis.document?.hidden&&renderer.gpu?.device===device&&active();
  return async (root,pause)=>{
    if(!root||root.destroyed||!allowed())return;
    // Each Pixi upload is indivisible. Yield between uploads by both
    // volume and time, including on slower adapters and high refresh rates.
    try{
      if(preload){
        // Let the slot become available first. A visible draw that gets
        // here ahead of us populates the same renderer-local cache.
        await (globalThis.scheduler?.yield?.()??delay(0));
        if(!allowed()||root.destroyed||pause?.())return;
      }
      let bytes=0,start=performance.now();
      for(const asset of modelResources(renderer,root,textures)){
        if(uploaded.has(asset)||asset.destroyed)continue;
        const texture=asset.uploadMethodId!==undefined;
        // Never initialise video, render targets, or an incomplete image.
        if(texture&&(asset.uploadMethodId!=='image'&&asset.uploadMethodId!=='buffer'||
           !asset.resource||asset.resource.complete===false))continue;
        const size=texture?(asset.resource.byteLength??4*asset.pixelWidth*asset.pixelHeight):asset.data?.byteLength;
        if(!size||asset._gpuData?.[renderer.uid]?.[texture?'gpuTexture':'gpuBuffer'])continue;
        if(bytes&&(bytes+size>8*1024*1024||performance.now()-start>=2)){
          await (globalThis.scheduler?.yield?.()??delay(0));
          bytes=0;start=performance.now();
        }
        if(!allowed()||root.destroyed||pause?.())return;
        // A draw or new backdrop may have filled/replaced this binding
        // during the yield. Initialising it twice leaks the first texture.
        if(asset.destroyed||asset._gpuData?.[renderer.uid]?.[texture?'gpuTexture':'gpuBuffer'])continue;
        if(texture)warmSource(renderer,asset,preload);
        else renderer.buffer.getGPUBuffer(asset);
        uploaded.add(asset);
        bytes+=size;
      }
    }catch{
      // Preloading is optional. Leave the normal draw and device-loss
      // path in charge of recovery, without retrying each chunk.
      disabled=true;
    }
  };
}

function deliver(sample,ns){
  if(Number.isFinite(ns)&&ns>0)sample.receiveGPU?.(ns/1e6);
}

// Keep two WebGPU submissions in flight, or one unsignalled WebGL fence.
// The board can ask before building a camera. draw() also checks directly
// for callers such as the isolated renderer trial. Neither check blocks.
// Serial baseline: one pair or two solo maps. In overlap mode a completed
// board frees its own slot. Only its trailing lens may overlap the next
// pair. Never accept a third board or a third lens, even on a burst.
export function pairBudget(overlap=false){
  let pending=0,lenses=0,waiting,reserve=false;
  function blocked(lens){
    if(lens)return pending>=2&&!(overlap&&lenses===1&&pending===2);
    return pending>=2||(!overlap&&lenses>0)||(reserve&&pending>0);
  }
  return {
    state:()=>({maps:pending-lenses,lenses,reserve,overlap}),
    enter(lens,callback){
      if(!blocked(lens))return true;
      // A late solo frame can leave only one slot at each board tick.
      // Let that backlog drain once so the next pair can start together.
      if(lens)reserve=true;
      else if(callback)waiting=callback;
      return false;
    },
    submit(lens){pending++;if(lens)lenses++;},
    finish(lens){
      pending--;if(lens)lenses--;
      if(!pending)reserve=false;
      if(waiting&&!blocked(false)){
        const notify=waiting;waiting=undefined;notify();
      }
    },
    detach(){waiting=undefined;reserve=false;}
  };
}
export function submissionGate(device,gl,failed,trial,budget,lens=false){
  let pending=0,fence,notify;
  function complete(onComplete){
    pending--;
    const callback=notify;
    notify=null;
    // Stamp the finished submission before a newly available slot can
    // synchronously start preparing the next frame.
    if(onComplete)onComplete(performance.now());
    budget?.finish(lens);
    callback?.();
  }
  // A nonessential close-up can wait for an empty queue. The board and
  // every regular submission still use the full two-frame WebGPU budget.
  function canDraw(onOpen,limit=2){
    // Only the isolated mobile trial can set a different flight budget.
    if(budget&&!budget.enter(lens,onOpen))return false;
    if(pending>=(trial?.depth??2)||limit===1&&pending>0){
      if(onOpen)notify=onOpen;
      return false;
    }
    if(fence){
      const status=gl.clientWaitSync(fence,0,0);
      if(status===gl.TIMEOUT_EXPIRED)return false;
      gl.deleteSync(fence);fence=null;
      if(status===gl.WAIT_FAILED)throw Error('WebGL frame failed');
    }
    return true;
  }
  const finish=()=>complete();
  function reject(error){
    // A lost secondary device must return its shared credits, but a
    // failed fence is never a successful timing receipt or local wake.
    pending--;notify=null;
    try{failed?.(error);}finally{budget?.finish(lens);}
  }
  function submitted(onComplete){
    if(device){
      pending++;budget?.submit(lens);
      // Only the paired benchmark needs an individual completion. Reuse
      // this fence, capture the callback before its sample is recycled.
      let done;
      try{done=device.queue.onSubmittedWorkDone();}
      catch(error){reject(error);return;}
      done.then(onComplete?()=>complete(onComplete):finish,reject);
    }else{
      if(gl.isContextLost())throw Error('WebGL context lost');
      fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      gl.flush();
    }
  }
  function destroy(){
    notify=null;if(!lens)budget?.detach();
    if(fence){gl.deleteSync(fence);fence=null;}
  }
  return {canDraw,submitted,destroy,
    state:()=>budget?.state()??{maps:lens?0:pending,lenses:lens?pending:0},
    detach(){notify=null;if(!lens)budget?.detach();}};
}

// Count attempts separately from contiguous waits. A completion callback
// may itself have waited on the main thread. A GL poll is an upper bound.
// Use the observer's own clock even when borrowing the parent room's GPU.
export function queuePressure(meter,onOpen){
  let stalled,token,start,watch;
  function reset(){stalled=null;token=0;watch=null;}
  function blocked(now){
    meter.sceneNote?.('queue');
    if(meter.token&&token!==meter.token){
      token=meter.token;
      start=performance.now();
    }
    stalled??=now;
    if(now-stalled>15000)throw Error('GPU timeout');
  }
  function released(approximate=true){
    if(token&&token===meter.token)meter.sceneQueue?.(performance.now()-start,approximate);
    reset();
  }
  function ready(scene,now){
    if(!scene.canDraw)return true;
    // One callback per contiguous wait. A lost or returned device must
    // never release a newer wait or resubmit on its replacement.
    const completed=watch??=()=>{
      if(watch!==completed||stalled==null)return;
      released(false);
      onOpen?.();
    };
    if(scene.canDraw(completed)){
      if(stalled!=null)released();
      return true;
    }
    blocked(now);
    return false;
  }
  return {ready,blocked,released,reset};
}

// As in Labb 05, timestamp the beginning and end of the actual Pixi command
// buffer. Never substitute JS duration or queue drain time for GPU time.
// No global prototype hooks. The scene may tear down while readbacks pend.
function webGPU(renderer){
  const device=renderer.gpu.device,encoder=renderer.encoder;
  const start=renderer.runners?.renderStart,end=renderer.runners?.postrender;
  const a=start?.items?.indexOf(encoder)??-1,b=end?.items?.indexOf(encoder)??-1;
  if(!device.features.has('timestamp-query')||a<0||b<0||!encoder?.finishRenderPass)return;
  const slots=[],resources=[];
  const keep=resource=>{resources.push(resource);return resource;};
  let current,dead=false,queries,result;
  const stamp=(cmd,index)=>cmd.beginComputePass({
    timestampWrites:{querySet:queries,endOfPassWriteIndex:index}
  }).end();
  // Use two additional query pairs at most. Keep them dense so a frame
  // without its sun pass can still time fire without reading stale slots.
  function stampShadow(descriptor,layer){
    if(!current?.cmd||current.cmd!==encoder.commandEncoder||current.complete||
       descriptor.timestampWrites||current.layers.includes(layer)||current.layers.length>=2)return;
    const index=2+2*current.layers.length;
    descriptor.timestampWrites={querySet:queries,beginningOfPassWriteIndex:index,endOfPassWriteIndex:index+1};
    current.layers.push(layer);
  }
  const hooks={
    renderStart(){
      if(!current||current.cmd||encoder.renderPassEncoder||!encoder.commandEncoder)return;
      try{
        stamp(encoder.commandEncoder,0);
        current.cmd=encoder.commandEncoder;
      }catch{current=null;}
    },
    postrender(){
      if(!current?.cmd||current.cmd!==encoder.commandEncoder||current.complete)return;
      try{
        encoder.finishRenderPass();
        const cmd=current.cmd;
        stamp(cmd,1);
        const count=2+2*current.layers.length;
        cmd.resolveQuerySet(queries,0,count,result,0);
        cmd.copyBufferToBuffer(result,0,current.slot.buf,0,count*8);
        current.complete=true;
      }catch{current=null;}
    }
  };
  function destroy(){
    dead=true;
    current=null;
    start.remove(hooks);end.remove(hooks);
    for(const resource of resources)resource.destroy();
  }
  try{
    queries=keep(device.createQuerySet({type:'timestamp',count:6}));
    result=keep(device.createBuffer({size:48,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC}));
    for(let i=0;i<3;i++)slots.push({
      buf:keep(device.createBuffer({size:48,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}))
    });
    // The encoder creates its command buffer in renderStart and submits
    // it in postrender. Both marks must be inside that same submission.
    start.items.splice(a+1,0,hooks);
    end.items.splice(b,0,hooks);
  }catch{destroy();return;}
  return {
    method:'WebGPU timestamp-query',
    begin(sample){
      const slot=slots.find(s=>!s.pending);
      if(!slot)return;
      current={slot,sample,layers:[]};
      // render-trace identifies the caster by light type, even when the
      // spotlight is the only caster and occupies atlas layer zero.
      if(sample.mark&&(sample.sunSize||sample.fireOnly))return stampShadow;
    },
    end(){
      const read=current;current=null;
      if(!read?.complete)return;
      const {slot,sample}=read;
      slot.pending=slot.buf.mapAsync(GPUMapMode.READ).then(()=>{
        if(dead)return;
        const times=new BigUint64Array(slot.buf.getMappedRange());
        deliver(sample,Number(times[1]-times[0]));
        for(let i=0;i<read.layers.length;i++){
          const a=times[2+i*2],b=times[3+i*2];
          if(times[0]<=a&&a<b&&b<=times[1])sample.receiveShadowGPU?.(Number(b-a)/1e6,read.layers[i]);
        }
      }).catch(()=>{}).finally(()=>{
        if(!dead&&slot.buf.mapState==='mapped')slot.buf.unmap();
        slot.pending=null;
      });
    },
    async drain(){
      const pending=slots.map(s=>s.pending).filter(Boolean);
      if(pending.length)await Promise.race([Promise.allSettled(pending),delay(120)]);
    },
    destroy
  };
}

function webGL(gl){
  const ext=gl?.getExtension('EXT_disjoint_timer_query_webgl2');
  if(!ext||!gl.getQuery(ext.TIME_ELAPSED_EXT,ext.QUERY_COUNTER_BITS_EXT))return;
  const pending=[],free=[];
  let current,allocated=0,dead=false;
  function invalidate(){
    for(const p of pending)free.push(p.query);
    pending.length=0;
  }
  function poll(){
    if(!pending.length)return;
    if(gl.getParameter(ext.GPU_DISJOINT_EXT))return invalidate();
    while(pending.length&&gl.getQueryParameter(pending[0].query,gl.QUERY_RESULT_AVAILABLE)){
      const {sample,query}=pending.shift();
      free.push(query);
      if(gl.getParameter(ext.GPU_DISJOINT_EXT))return invalidate();
      deliver(sample,gl.getQueryParameter(query,gl.QUERY_RESULT));
    }
  }
  return {
    method:'WebGL 2 EXT_disjoint_timer_query_webgl2',
    begin(sample){
      if(gl.isContextLost())return;
      poll();
      if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY))return;
      if(!free.length&&allocated<4){
        const query=gl.createQuery();
        if(query){free.push(query);allocated++;}
      }
      if(!free.length)return;
      const query=free.pop();
      gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
      current={sample,query};
    },
    end(){
      if(!current)return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(current);current=null;
    },
    async drain(){
      for(let i=0;i<16&&!dead&&pending.length;i++){
        poll();
        if(pending.length)await delay(5);
      }
    },
    destroy(){
      dead=true;
      invalidate();
      for(const q of free)gl.deleteQuery(q);
    }
  };
}

// A fixed stride of six can sample *only* shadow refreshes on a quiet
// board. Move through all six offsets twice every 72 submissions, keeping
// the cost at one probe per six frames on average. No gameplay RNG.
const probeSteps=[7,5,8,7,5,5,4,5,5,7,7,7];
export function gpuTimer(renderer){
  let backend,sampling=false,dead=false,token,phase,skip=0,probe=0;
  function destroy(){
    dead=true;
    try{backend?.destroy();}catch{}
    backend=null;
  }
  function begin(sample){
    if(!sample||dead||sample.probe==='off')return;
    try{
      if(backend===undefined)backend=(renderer.gpu?.device?webGPU(renderer):webGL(renderer.gl))||null;
      if(!backend)return;
      sample.method=backend.method;
      if(token!==sample.token||phase!==sample.phase){
        token=sample.token;phase=sample.phase;skip=probe=0;
      }
      if(skip&&sample.probe!=='all'){skip--;return;}
      skip=probeSteps[probe++%probeSteps.length]-1;
      sample.drain=backend.drain;
      const stampShadow=backend.begin(sample);
      sampling=true;
      return stampShadow;
    }catch{destroy();}
  }
  function end(){
    if(!sampling)return;
    sampling=false;
    try{backend?.end();}catch{destroy();}
  }
  return {begin,end,destroy};
}
