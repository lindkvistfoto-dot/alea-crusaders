import {project} from './pixi-camera.js';

// Sample opaque coverage around the projected torso, not the DOM placeholder.
// Silhouettes may overlap. This detects a loss of coverage, not actor identity
// in the final pixels or what Android's compositor puts on the screen.
const shader=`
struct Params { count:u32, continuous:u32, pad:vec2u, points:array<vec4f,32> }
struct State { draw:vec4u, prior:u32, seen:u32, missing:u32, held:u32 }
@group(0) @binding(0) var frame:texture_2d<f32>;
@group(0) @binding(1) var<uniform> cfg:Params;
@group(0) @binding(2) var<storage,read_write> state:State;
var<workgroup> mask:atomic<u32>;
@compute @workgroup_size(32)
fn detect(@builtin(local_invocation_index) i:u32){
  if(i<cfg.count){
    let p=cfg.points[i];
    var hit=false;
    for(var y=-3;y<=3;y++){
      for(var x=-3;x<=3;x++){
        let at=vec2i(p.xy+p.zw*vec2f(f32(x),f32(y)));
        if(textureLoad(frame,at,0).a>0.8){hit=true;break;}
      }
      if(hit){break;}
    }
    if(hit){atomicOr(&mask,1u<<i);}
  }
  workgroupBarrier();
  if(i==0u){
    let seen=atomicLoad(&mask);
    let loss=select(0u,state.prior & ~seen,cfg.continuous!=0u);
    let hold=loss!=0u && state.held<2u;
    state.draw=vec4u(3u,select(0u,1u,hold),0u,0u);
    state.missing=loss;
    state.seen=seen;
    state.held=select(0u,state.held+1u,hold);
    if(!hold){state.prior=seen;}
  }
}`;
const restore=`
@group(0) @binding(0) var previous:texture_2d<f32>;
@vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
  return vec4f(f32(i&1u)*4.-1.,f32(i&2u)*2.-1.,0.,1.);
}
@fragment fn pixel(@builtin(position) pos:vec4f)->@location(0) vec4f {
  return textureLoad(previous,vec2i(pos.xy),0);
}`;

// A changed roster, attachment, projection, map or motion must not inherit
// pixels from the previous view. A room lease also resets this record.
export function coveragePlan(){
  const data=new ArrayBuffer(16+32*16),header=new Uint32Array(data,0,4),points=new Float32Array(data,16);
  let previous,room;
  function reset(){previous=room=undefined;}
  function plan(items,rect){
    const c=rect.cam;
    if(!c?.ortho||c.mode!=='map'||!items.length||items.length>32){reset();return;}
    const keys=[rect.w,rect.h,rect.cx,rect.cy,rect.r,c.cw,c.ch,c.k,c.tx,c.tz,c.s,c.c,rect.timeOfDay];
    const visible=[];
    let still=true;
    for(const p of items){
      const x=(p.x-rect.cx)/rect.r,z=(p.y-rect.cy)/rect.r;
      keys.push(p.id,p.model,p.kit,p.owner,p.scale,p.column,p.row,p.shown,p.visual,p.data?.mirror,p.data?.armed,x,z);
      if(p.travel||p.moving||p.preview||p.target||p.cue||p.kind==='down'||p.dx||p.dy||p.lift)still=false;
      if(!p.shown)continue;
      const [u,v]=project(c,x,(p.lift||0)+(p.model==='evalin'?.65:1),z);
      const step=.115*c.k;
      if(!(step>=1&&u>3*step&&v>3*step&&u<c.cw-3*step&&v<c.ch-3*step))continue;
      const k=visible.length*4;
      points[k]=u*rect.w/c.cw;points[k+1]=v*rect.h/c.ch;
      points[k+2]=step*rect.w/c.cw;points[k+3]=step*rect.h/c.ch;
      visible.push(p);
    }
    if(!visible.length){reset();return;}
    header[0]=visible.length;
    header[1]=Number(still&&room===rect.room&&previous?.length===keys.length&&keys.every((v,i)=>v===previous[i]));
    previous=still?keys:null;room=rect.room;
    return {data,visible,still};
  }
  return {plan,reset};
}

// No image readback. The GPU decides whether to redraw the previous texture
// in the same submission. Only 12 bytes of counters leave it during a test.
export function mobileFrame(device,canvas){
  const context=canvas.getContext('webgpu'),planner=coveragePlan();
  const usage=GPUBufferUsage;
  const config=device.createBuffer({size:528,usage:usage.UNIFORM|usage.COPY_DST});
  const state=device.createBuffer({size:32,usage:usage.STORAGE|usage.INDIRECT|usage.COPY_SRC});
  const detect=device.createComputePipeline({layout:'auto',compute:{module:device.createShaderModule({code:shader}),entryPoint:'detect'}});
  const reads=[];
  let history,pipeline,source,format,dead=false;
  function inspect(items,rect,sample){
    const probe=planner.plan(items,rect);
    // Movement requires a new picture regardless of the previous coverage.
    // Outside a measurement avoid all GPU work for those frames.
    if(!probe||(!probe.still&&!sample?.coverage))return;
    const required=GPUTextureUsage.COPY_SRC|GPUTextureUsage.TEXTURE_BINDING;
    if((context.getConfiguration()?.usage&required)!==required){planner.reset();return;}
    const dest=context.getCurrentTexture(),{width,height}=dest;
    if(format!==dest.format){
      format=dest.format;
      const module=device.createShaderModule({code:restore});
      pipeline=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vertex'},
        fragment:{module,entryPoint:'pixel',targets:[{format}]}});
      history?.destroy();history=null;
    }
    if(!history||history.width!==width||history.height!==height){
      history?.destroy();
      history=device.createTexture({size:[width,height],format,usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
      source=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:history.createView()}]});
      new Uint32Array(probe.data)[1]=0;
    }
    const view=dest.createView();
    device.queue.writeBuffer(config,0,probe.data);
    const cmd=device.createCommandEncoder();
    const finishClock=sample?.guardClock?.(device,cmd);
    const compute=cmd.beginComputePass();
    compute.setPipeline(detect);
    compute.setBindGroup(0,device.createBindGroup({layout:detect.getBindGroupLayout(0),entries:[
      {binding:0,resource:view},{binding:1,resource:{buffer:config}},{binding:2,resource:{buffer:state}}]}));
    compute.dispatchWorkgroups(1);compute.end();
    if(probe.still){
      if(new Uint32Array(probe.data)[1]){
        const pass=cmd.beginRenderPass({colorAttachments:[{view,loadOp:'load',storeOp:'store'}]});
        pass.setPipeline(pipeline);pass.setBindGroup(0,source);pass.drawIndirect(state,0);pass.end();
      }
      cmd.copyTextureToTexture({texture:dest},{texture:history},[width,height]);
    }
    let read;
    if(sample?.coverage){
      read=reads.find(b=>b.mapState==='unmapped');
      if(!read&&reads.length<3){
        read=device.createBuffer({size:12,usage:usage.MAP_READ|usage.COPY_DST});reads.push(read);
      }
      if(read)cmd.copyBufferToBuffer(state,20,read,0,12);
    }
    const readClock=finishClock?.();
    device.queue.submit([cmd.finish()]);
    readClock?.();
    if(sample)sample.coverageSubmitted=true;
    if(read){
      const actors=probe.visible.map(p=>({id:p.id,model:p.model}));
      read.mapAsync(GPUMapMode.READ).then(()=>{
        if(dead)return;
        const [seen,missing,held]=new Uint32Array(read.getMappedRange());
        read.unmap();sample.coverage(actors,seen,missing,held);
      },()=>{});
    }
  }
  function destroy(){
    dead=true;planner.reset();history?.destroy();state.destroy();config.destroy();
    for(const b of reads)b.destroy();
  }
  return {inspect,reset:planner.reset,destroy};
}
