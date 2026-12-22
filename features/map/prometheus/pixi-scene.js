// Loaded on demand by the DEV board. No game state, selectors or network
// requests for campaign data belong in the renderer.
import {Application,RendererType} from 'pixi.js';
import {Box,DirectionalLight,View3D} from '@pixi/3d';
import {unpack} from './magic-data.js';
import {createAstrid86,pose86} from './pixi-motion.js';
import {guardFactory} from './pixi-guard.js';
import {createAlly} from './pixi-allies.js';

const pitch=80*Math.PI/180,sin=Math.sin(pitch),cos=Math.cos(pitch);

function illuminate(view,shadows){
  if(shadows){
    view.shadowQuality=shadows;
    view.shadowFilter=shadows==='ultra'?'pcf-high':'pcf';
  }
  const bounds=Box.fromCenterSize({x:0,y:1,z:0},{x:22,y:5,z:22});
  for(const [color,intensity,x,y,z] of [[0xffebce,2.4,-5,9,4],[0xc1dbff,1.3,4,4,-5],[0xffefdc,.48,2,2,6]]){
    const light=new DirectionalLight({color,intensity,castShadow:!!shadows&&x<0,
      shadow:{bounds,bias:.00032,normalBias:.004,update:1}});
    light.position.set(x,y,z);
    light.lookAt({x:0,y:0,z:0});
    view.root.addChild(light);
  }
}

// Do not build an actor per frame. Guards share immutable geometry, while
// their skeletons and the presence/absence of a shield are per combatant.
function models(view,signal){
  let guards,hero,closed=false;
  const actors=new Map();
  async function load(model){
    if(model==='astrid'){
      hero??=unpack(new URL('./astrid-86.bin',import.meta.url),signal);
      const bytes=await hero;
      signal.throwIfAborted();
      return createAstrid86(bytes);
    }
    if(model==='guard'){
      guards??=guardFactory(signal);
      const factory=await guards;
      signal.throwIfAborted();
      return factory.create();
    }
    return createAlly(model,signal);
  }
  function remove(entry){
    actors.delete(entry.id);
    if(entry.actor){
      view.root.removeChild(entry.actor.node);
      entry.actor.destroy();
    }
  }
  function update(items,rect){
    const ids=new Map(items.map(p=>[p.id,p.model]));
    for(const entry of actors.values())if(ids.get(entry.id)!==entry.model)remove(entry);
    const ready=[];
    for(const p of items){
      const {id,model}=p;
      let entry=actors.get(id);
      if(!entry){
        entry={id,model};
        actors.set(id,entry);
        load(model).then(actor=>{
          if(closed||actors.get(id)!==entry||signal.aborted)return actor.destroy();
          entry.actor=actor;
          view.root.addChild(actor.node);
          actor.node.visible=false;
        }).catch(error=>{entry.error=error;});
      }
      if(entry.error)throw entry.error;
      const actor=entry.actor;
      if(!actor)continue;
      const {node}=actor;
      node.visible=true;
      node.position.set((p.x+(p.dx||0)-rect.cx)/rect.r,0,(p.y+(p.dy||0)-rect.cy)/rect.r/sin);
      node.rotation.y=p.angle;
      if(model==='astrid'){
        node.scale.x=p.kit.startsWith('left-')?-1:1;
        actor.shield.visible=true;
        actor.pose(pose86(p.t,p.life));
      }else{
        if(model==='fire')node.scale.set(p.scale,p.scale,p.scale);
        actor.pose(p.data||p,{});
      }
      ready.push(p);
    }
    return ready;
  }
  function destroy(){
    closed=true;
    for(const entry of actors.values())remove(entry);
    guards?.then(factory=>factory.destroy(),()=>{});
  }
  return {update,destroy};
}

export async function createScene({profile,signal,backend,lost}){
  const app=new Application();
  let cast,closed=false;
  function destroy(){
    if(closed)return;
    closed=true;
    try{cast?.destroy();}finally{if(app.renderer)app.destroy(true,{children:true});}
  }
  function failed(){if(!closed&&!signal.aborted)lost();}
  try{
    if(backend==='webgpu'){
      const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
      if(!adapter?.features.has('indirect-first-instance'))throw Error('WebGPU unavailable');
    }
    signal.throwIfAborted();
    await app.init({preference:[backend],width:16,height:16,backgroundAlpha:0,resolution:1,
      autoStart:false,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    signal.throwIfAborted();
    const {canvas,renderer}=app,device=renderer.gpu?.device,gl=renderer.gl;
    renderer.limits.maxBatchableTextures=Math.min(16,renderer.limits.maxBatchableTextures);
    if(backend==='webgpu'){
      if(renderer.type!==RendererType.WEBGPU||!device?.features.has('indirect-first-instance'))throw Error('WebGPU setup');
      device.addEventListener('uncapturederror',failed,{signal});
      device.lost.then(failed);
    }else{
      if(renderer.type!==RendererType.WEBGL||!gl?.getParameter(gl.VERSION).includes('WebGL 2'))throw Error('WebGL2 setup');
      canvas.addEventListener('webglcontextlost',failed,{signal});
    }
    const view=new View3D({autoResize:true,cull:'off',toneMapping:'aces',
      environment:{skyColor:0xb8d4ff,groundColor:0x96705a,intensity:.54}});
    app.stage.addChild(view);
    illuminate(view,profile.shadows);
    cast=models(view,signal);
    canvas.style.cssText='display:block;width:100%;height:100%;pointer-events:none';
    let pending=0,fence;
    function draw(items,rect){
      if(pending>=2)return null;
      if(fence){
        const status=gl.clientWaitSync(fence,0,0);
        if(status===gl.TIMEOUT_EXPIRED)return null;
        gl.deleteSync(fence);fence=null;
        if(status===gl.WAIT_FAILED)throw Error('WebGL frame failed');
      }
      const ready=cast.update(items,rect);
      if(!ready.length)return ready;
      const {w,h,width,r}=rect;
      if(canvas.width!==w||canvas.height!==h)renderer.resize(w,h);
      const distance=20+width/r;
      view.camera.useOrthographic(width/r/2,.02,2*distance+20);
      view.camera.position.set(0,distance*sin,distance*cos);
      view.camera.lookAt({x:0,y:0,z:0});
      app.render();
      if(device){
        pending++;
        device.queue.onSubmittedWorkDone().then(()=>pending--,failed);
      }else{
        if(gl.isContextLost())throw Error('WebGL context lost');
        fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
        gl.flush();
      }
      return ready;
    }
    return {canvas,draw,empty:()=>cast.update([]),destroy,name:device?'WebGPU':'WebGL2'};
  }catch(error){destroy();throw error;}
}
