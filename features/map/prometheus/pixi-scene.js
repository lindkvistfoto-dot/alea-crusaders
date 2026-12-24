// Loaded on demand by the DEV board. No game state, selectors or network
// requests for campaign data belong in the renderer.
import {mobileFrame} from './mobile-frame.js';
import {roomGeometry} from './room-geometry.js';
import {hasRoom} from './room-stage.js';
import {Application,RendererType} from 'pixi.js';
import {View3D} from '@pixi/3d';
import {unpack} from './magic-data.js';
import {hitContact} from './hit-zones.js';
import {createAstrid86} from './pixi-motion.js';
import {guardFactory} from './pixi-guard.js';
import {createAlly} from './pixi-allies.js';

import {film,stageEffects} from './pixi-effects.js';
import {IMPACT} from './coin.js';
import {gpuTimer,submissionGate,timedDevice} from './pixi-timing.js';

const pitch=80*Math.PI/180,sin=Math.sin(pitch),cos=Math.cos(pitch);

// Geometry for the submitted actor poses only. A second shadow pass does
// not create more triangles in a model. Count attachments only when shown.
function meshTriangles(node){
  if(!node.visible)return 0;
  let total=(node.geometry?.indices?.length||0)/3;
  for(const child of node.children||[])total+=meshTriangles(child);
  return total;
}

function softwareDevice(renderer){
  try{
    const info=renderer.gpu?.adapter?.info;
    if(info?.isFallbackAdapter)return true;
    const gl=renderer.gl,ext=gl?.getExtension('WEBGL_debug_renderer_info');
    const label=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):
      [info?.architecture,info?.description,info?.device].join(' ');
    return /swiftshader|llvmpipe|software|basic render driver/i.test(label);
  }catch{return false;}
}

// Do not build an actor per frame. Guards share immutable geometry, while
// their skeletons and the presence/absence of a shield are per combatant.
export function sceneModels(view,signal,profile){
  let guards,hero,closed=false,revision=0;
  // Retain the renderer's model (or an in-flight load) when a room changes
  // combatant IDs. No poses, identifiers or other game state in the pool.
  const available=[];
  function dispose(slot){
    if(slot.actor)slot.actor.destroy();
    else slot.pending.then(actor=>actor.destroy(),()=>{});
  }
  const actors=new Map();
  async function load(model){
    if(model==='astrid'){
      if(profile.astridMax){
        const {createMax}=await import('./astrid-max.js');
        signal.throwIfAborted();
        return createMax(profile,signal);
      }
      hero??=unpack(profile.shadows?new URL('./astrid-86-film.bin',import.meta.url):
        new URL('./astrid-86.bin',import.meta.url),signal);
      const bytes=await hero;
      signal.throwIfAborted();
      return createAstrid86(bytes,profile);
    }
    if(model==='guard'){
      guards??=guardFactory(signal,profile);
      const factory=await guards;
      signal.throwIfAborted();
      return factory.create();
    }
    if(model==='grave')return (await import('./pixi-grave.js')).createGrave(signal);
    return createAlly(model,signal,profile);
  }
  function remove(entry){
    actors.delete(entry.id);
    const {actor,slot}=entry;
    if(actor)view.root.removeChild(actor.node);
    if(slot){
      if(closed||entry.error)return dispose(slot);
      if(actor){
        actor.node.visible=false;
        actor.pulse?.update({});
      }
      available.push(slot);
    }else actor?.destroy();
  }
  function update(items,rect,sample){
    // Mark retained models in place. Never allocate a second map and one
    // key/value array per actor on every frame of a stable board.
    revision++;
    for(const p of items){
      const entry=actors.get(p.id);
      if(entry&&entry.model===p.model)entry.seen=revision;
    }
    for(const entry of actors.values())if(entry.seen!==revision)remove(entry);
    const ready=[];
    for(const p of items){
      const {id,model}=p;
      let entry=actors.get(id);
      if(!entry){
        const slot=model==='astrid'&&profile.astridMax?(available.pop()||{pending:load(model)}):null;
        entry={id,model,slot,seen:revision};
        actors.set(id,entry);
        (slot?.pending||load(model)).then(actor=>{
          if(closed||actors.get(id)!==entry||signal.aborted){
            if(!slot)actor.destroy();
            return;
          }
          if(slot)slot.actor=actor;
          entry.actor=actor;
          view.root.addChild(actor.node);
          actor.node.visible=false;
        }).catch(error=>{entry.error=error;});
      }
      if(entry.error)throw entry.error;
      const actor=entry.actor;
      if(!actor)continue;
      const {node}=actor;
      node.visible=(!rect.cam?.face||rect.cam.focus===id)&&!(p.target&&p.kind==='down'&&p.t>=IMPACT);
      node.position.set((p.x+(p.dx||0)-rect.cx)/rect.r,p.lift||0,(p.y+(p.dy||0)-rect.cy)/rect.r/(rect.cam?1:sin));
      node.rotation.y=p.angle;
      if(model==='astrid'){
        node.scale.x=p.kit.startsWith('left-')?-1:1;
        actor.detail?.(rect);
        actor.shield.visible=true;
        actor.react(p);
      }else{
        if(model==='fire')node.scale.set(p.scale,p.scale,p.scale);
        actor.pose(p.data||p,p.marker={});
      }
      p.shown=node.visible;
      p.contact=hitContact(p,actor);
      actor.pulse?.update(p);
      if(sample){
        sample.triangles+=meshTriangles(node);
        if(node.visible)sample.drawn++;
      }
      ready.push(p);
    }
    return ready;
  }
  function destroy(){
    closed=true;
    for(const entry of actors.values())remove(entry);
    for(const slot of available.splice(0))dispose(slot);
    guards?.then(factory=>factory.destroy(),()=>{});
  }
  return {update,destroy};
}

export async function createScene({profile,signal,backend,lost,waitForAll=false}){
  const app=new Application();
  let cast,gpu,timer,structure,gate,guard,closed=false;
  function destroy(){
    if(closed)return;
    closed=true;
    try{guard?.destroy();gate?.destroy();timer?.destroy();structure?.destroy();cast?.destroy();}
    finally{
      // The map's lighting application shares Pixi's batch pool. Boolean
      // true would release global resources used by its next camera frame.
      try{if(app.renderer)app.destroy({removeView:true,releaseGlobalResources:false},{children:true});}
      finally{gpu?.device.destroy();}
    }
  }
  function failed(){if(!closed&&!signal.aborted)lost();}
  try{
    if(backend==='webgpu'){
      const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
      if(!adapter?.features.has('indirect-first-instance'))throw Error('WebGPU unavailable');
      gpu=await timedDevice(adapter);
    }
    signal.throwIfAborted();
    await app.init({...(gpu?{gpu}:{}),preference:[backend],width:16,height:16,backgroundAlpha:0,resolution:1,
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
    const paintEffects=stageEffects(app.stage,view,profile);
    const software=softwareDevice(renderer);
    timer=gpuTimer(renderer);
    const light=film(view,profile);
    cast=sceneModels(view,signal,profile);
    canvas.style.cssText='display:block;width:100%;height:100%;pointer-events:none';
    const limit=device?.limits.maxTextureDimension2D||
      Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    gate=submissionGate(device,gl,failed);
    if(device&&profile.astridMax&&globalThis.matchMedia?.('(pointer: coarse)')?.matches&&
       canvas.getContext('webgpu')?.getConfiguration)guard=mobileFrame(device,canvas);
    function draw(items,rect,sample){
      if(!gate.canDraw())return null;
      if(sample)Object.assign(sample,{software,camera:rect.cam?.mode||'map',triangles:0,drawn:0});
      const ready=cast.update(items,rect,sample);
      if(waitForAll&&ready.length!==items.length)return [];
      if(!ready.length&&!hasRoom(rect.room)){guard?.reset();structure?.update({});return ready;}
      if(hasRoom(rect.room))structure??=roomGeometry(view);
      structure?.update(rect,ready);
      const {w,h,width,r}=rect;
      if(canvas.width!==w||canvas.height!==h){
        if(sample)sample.resize=true;
        renderer.resize(w,h);
      }
      if(rect.cam){
        const {D,s,c,mid,tx,tz,fov}=rect.cam;
        if(rect.cam.ortho)view.camera.useOrthographic(width/r/2,.02,Math.max(45,D*3));
        else view.camera.usePerspective(fov,rect.cam.clipNear??.12,Math.max(45,D*3));
        view.camera.position.set(D*tx*c,mid+D*s,D*tz*c);
        view.camera.lookAt({x:0,y:mid,z:0});
      }else{
        const distance=20+width/r;
        view.camera.useOrthographic(width/r/2,.02,2*distance+20);
        view.camera.position.set(0,distance*sin,distance*cos);
        view.camera.lookAt({x:0,y:0,z:0});
      }
      light(performance.now(),ready,rect);
      paintEffects(ready,rect);
      timer.begin(sample);
      try{app.render();}finally{timer.end();}
      if(guard){
        if(ready.length!==items.length)guard.reset();
        else guard.inspect(ready,rect,sample);
      }
      gate.submitted();
      return ready;
    }
    return {canvas,draw,limit,software,canDraw:gate.canDraw,
      empty:()=>{guard?.reset();gate.detach();cast.update([]);structure?.update({});},destroy,name:device?'WebGPU':'WebGL2'};
  }catch(error){destroy();throw error;}
}
