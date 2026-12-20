import {program,unpack} from './magic-data.js';
import {astrid77,decodeDetail,duelParts,visibleParts} from './duel-model.js';
import {rigVertex,depthOnly,materialFragment,planeVertex,planeFragment} from './duel-light.js';
import {widths} from './quality.js';

// The logical crop still spans five radii on the map. Only raise pixel
// density for the GPU. Keep old CPU scratch buffers and frame sizes intact.
export const gpuPixels=width=>width===widths[0]?width:width*2;

function upload(gl,vertices,indices,step,layout){
  const vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  for(const [target,bytes] of [[gl.ARRAY_BUFFER,vertices],[gl.ELEMENT_ARRAY_BUFFER,indices]]){
    gl.bindBuffer(target,gl.createBuffer());
    gl.bufferData(target,bytes,gl.STATIC_DRAW);
  }
  for(const [slot,n,type,offset,norm=false] of layout){
    gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot,n,type,norm,step,offset);
  }
  return vao;
}

function prepare(gl,canvas,detail){
  const depth=program(gl,rigVertex,depthOnly),lit=program(gl,rigVertex,materialFragment);
  const floor=program(gl,planeVertex,planeFragment);
  const uniforms=(p,names)=>Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(p,name)]));
  const rig=['bones[0]','view','span','rigid','shadow','impact'];
  const caster=uniforms(depth,rig),surface=uniforms(lit,rig);
  const ground=uniforms(floor,['feet[0]','span']);
  const hero=upload(gl,detail.vertices,detail.faces,astrid77.stride,[
    [0,3,gl.SHORT,0],[1,3,gl.SHORT,6],[2,3,gl.UNSIGNED_BYTE,12],
    [3,4,gl.UNSIGNED_BYTE,15,true],[4,3,gl.BYTE,19,true],
    [5,2,gl.UNSIGNED_BYTE,22],[6,3,gl.SHORT,24],[7,1,gl.UNSIGNED_BYTE,30,true]
  ]);
  const count=detail.faces.length;
  const relief=gl.createTexture(),shadowBuffer=gl.createFramebuffer();
  const mapSize=512;
  gl.bindTexture(gl.TEXTURE_2D,relief);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,mapSize,mapSize);
  for(const [key,value] of [
    [gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL],
    [gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],
    [gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]
  ])gl.texParameteri(gl.TEXTURE_2D,key,value);
  gl.bindFramebuffer(gl.FRAMEBUFFER,shadowBuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,relief,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow framebuffer');
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.DITHER);
  gl.clearColor(0,0,0,0);
  const feet=new Float32Array(28);
  let gear,ranges,initialized=false;

  function characters(f,parts,shadow){
    const u=shadow?caster:surface;
    gl.useProgram(shadow?depth:lit);
    gl.uniformMatrix4fv(u['bones[0]'],false,f.pose);
    gl.uniform4f(u.view,f.ca,f.sa,f.side,f.guardSide);
    gl.uniform1f(u.span,f.span);
    gl.uniform1i(u.shadow,shadow?1:0);
    if(!shadow)gl.uniform3f(u.impact,f.fx,f.fy,f.flash);
    if(f.pass!=='guard'){
      gl.bindVertexArray(hero);
      gl.uniform1i(u.rigid,0);
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
    }
    gl.bindVertexArray(gear);
    gl.uniform1i(u.rigid,1);
    for(const key of parts){
      const r=ranges[key];
      gl.drawElements(gl.TRIANGLES,r.count,gl.UNSIGNED_SHORT,r.offset);
    }
  }

  function contacts({pose,side,guardSide,ca,sa,span,pass}){
    feet.fill(0);
    function place(slot,j,radius,opacity){
      const i=slot*4,x=pose[j*16+12]*(j<40?side:guardSide),y=pose[j*16+13];
      feet[i]=ca*x-sa*y;feet[i+1]=sa*x+ca*y;
      feet[i+2]=1/(radius*radius);feet[i+3]=opacity;
    }
    if(pass!=='guard'){
      place(0,0,.70,.38);place(1,18,.24,.68);place(2,23,.24,.68);
    }
    if(pass!=='hero'){
      place(3,40,.71,.38);place(4,48,.23,.69);place(5,54,.23,.69);
      if(pose[42*16+14]<.6)place(6,42,.35,.58);
    }
    gl.bindVertexArray(null);gl.useProgram(floor);
    gl.uniform4fv(ground['feet[0]'],feet);gl.uniform1f(ground.span,span);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }

  return f=>{
    if(gl.isContextLost())throw Error('GPU lost');
    if(!gear){
      const props=duelParts(f.model);
      ranges=props.ranges;
      gear=upload(gl,props.data,props.indices,44,[
        [0,3,gl.FLOAT,0],[4,3,gl.FLOAT,12],[3,4,gl.FLOAT,24],[8,1,gl.FLOAT,40]
      ]);
    }
    const parts=visibleParts(f),size=gpuPixels(f.width);
    if(canvas.width!==size)canvas.width=canvas.height=size;
    if(gl.drawingBufferWidth!==size||gl.drawingBufferHeight!==size)throw Error('GPU budget');
    gl.bindTexture(gl.TEXTURE_2D,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,shadowBuffer);
    gl.viewport(0,0,mapSize,mapSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    characters(f,parts,true);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.bindTexture(gl.TEXTURE_2D,relief);
    gl.viewport(0,0,size,size);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    contacts(f);
    characters(f,parts,false);
    // Check once at warm-up. Never poll for synchronous GL errors per pose.
    if(!initialized){
      if(gl.getError()!==gl.NO_ERROR)throw Error('GPU warm-up');
      initialized=true;
    }
    if(gl.isContextLost())throw Error('GPU lost');
    return canvas.transferToImageBitmap();
  };
}

// Used only while calibrating. WebGL submission can be near-instant on a
// device whose command queue takes several seconds to execute one draw.
export async function probeComplete(gl,limit){
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if(!fence)throw Error('GPU fence unavailable');
  const deadline=performance.now()+limit;
  try{
    gl.flush();
    do{
      // WebGL sync objects need a turn of the event loop to signal.
      await new Promise(resolve=>setTimeout(resolve,2));
      const state=gl.clientWaitSync(fence,0,0);
      if(state===gl.ALREADY_SIGNALED||state===gl.CONDITION_SATISFIED)return true;
      if(state!==gl.TIMEOUT_EXPIRED)throw Error('GPU fence failed');
    }while(performance.now()<deadline);
    return false;
  }finally{gl.deleteSync(fence);}
}

export async function createDuelGPU(ceiling,signal){
  if(ceiling===widths[0])throw Error('CPU preset');
  const canvas=new OffscreenCanvas(1,1);
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,depth:true,
    premultipliedAlpha:true,failIfMajorPerformanceCaveat:true});
  if(!gl)throw Error('No duel GPU');
  const dispose=()=>gl.getExtension('WEBGL_lose_context')?.loseContext();
  try{
    const detail=decodeDetail(await unpack(astrid77.source,signal));
    signal?.throwIfAborted();
    const draw=prepare(gl,canvas,detail);
    draw.complete=limit=>probeComplete(gl,limit);
    draw.dispose=dispose;
    return draw;
  }catch(error){
    dispose();
    throw error;
  }
}
