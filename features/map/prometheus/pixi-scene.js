import {react,aim,age} from './strike-reaction.js';
import {fireForecast} from './summon-warmup.js';
import {tracedRender} from './render-trace.js';
import {shareModules,warmPasses} from './lens-warmup.js';
import {boardDetail,filmBoard,lensDetail} from './actor-overview.js';
import {cinematicFocus} from './cinematic-focus.js';
// Loaded on demand by the DEV board. No game state, selectors or network
// requests for campaign data belong in the renderer.
import {outsideBoard,setOffscreen,setShadowVisibility} from './actor-frustum.js';
import {mobileBoard,presets} from './quality.js';
import {actorTier} from './actor-quality.js';
import {boardInlays} from './board-inlays.js';
import {secondCoin,coinPrimer} from './second-coin.js';
import {actorTextures} from './texture-trace.js';
import {secondStage} from './second-stage.js';
import {mobileFrame} from './mobile-frame.js';
import {villageLoader} from './village-loader.js';
import {roomGeometry} from './room-geometry.js';
import {groundPose} from './gaia-footing.js';
import {hasRoom} from './room-stage.js';
import {Application,RendererType} from 'pixi.js';
import {View3D} from '@pixi/3d';
import {hitContact} from './hit-zones.js';
import {followBlade} from './second-direction.js';
import {loadAstrid86} from './pixi-motion.js';
import {guardFactory} from './pixi-guard.js';
import {createAlly} from './pixi-allies.js';

import {film,stageEffects} from './pixi-effects.js';
import {IMPACT} from './coin.js';
import {gpuTimer,pairBudget,submissionGate,timedDevice,maxUpload} from './pixi-timing.js';

const pitch=80*Math.PI/180,sin=Math.sin(pitch),cos=Math.cos(pitch);

// Geometry for the submitted actor poses only. A second shadow pass does
// not create more triangles in a model. Count attachments only when shown.
function meshTriangles(node,sample,slot){
  if(!node.visible)return 0;
  let total=node.geometry?.originalTriangles??(node.geometry?.indices?.length||0)/3;
  if(slot.omittedShadows?.has(node))sample.culledShadowTriangles=(sample.culledShadowTriangles||0)+total;
  if(node===slot.actor.shadowProxy)return 0;
  if(slot.omitted?.has(node)||slot.actor.clipped?.has(node))sample.culledTriangles=(sample.culledTriangles||0)+total;
  for(const child of node.children||[])total+=meshTriangles(child,sample,slot);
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
export function sceneModels(view,signal,profile,renderer,sharedModel,getTextureMark){
  let closed=false,revision=0,busy=false;
  const warmAssets=maxUpload(renderer,signal,()=>!closed,{lens:profile.camera2,getTextureMark});
  const lifetime=new AbortController();
  const guardLifetime=(renderer?.gpu?.device||renderer?.gl)&&!profile.reference159&&!profile.reference158
    ?lifetime:null;
  const guards=new Map(),readyGuards=new Map();
  // Only auxiliary models get a lower rig tier. A promoted subject must
  // always acquire its own full rig, including when a load is in flight.
  const secondary=profile.camera2&&profile.astridMax;
  const references={reference158:profile.reference158,reference159:profile.reference159};
  const tiers=secondary?{
    near:battleProfile({...presets.real3d.pixi,camera2:true,...references}),
    far:battleProfile({...presets.base3d.pixi,camera2:true,...references})
  }:null;
  const level=p=>secondary&&p.background&&p.model!=='grave'?(p.distant?'far':'near'):'';
  const pool=(model,tier)=>tier?model+'/'+tier:model;
  // The secondary view often alternates between a close-up and a pair.
  // Keep at most one spare per rig and tier, never per actor.
  // A slot can also own an in-flight load. No battle state or IDs in it.
  const available=new Map(),actors=new Map(),deferred=new Set();
  // Never await speculative uploads on the path to a first visible pose.
  // A reserved rig can finish decoding in motion, then resume warming on
  // a quiet frame. A live draw always has access to the original resources.
  const spareBusy=slot=>busy&&available.get(slot.key)===slot;
  function warmSlot(slot){
    if(!warmAssets)return;
    const pause=()=>{
      if(slot.disposed||closed||signal.aborted)return true;
      if(!spareBusy(slot))return false;
      deferred.add(slot);
      return true;
    };
    if(!pause())void warmAssets(slot.actor.node,pause);
  }
  const stream=slot=>maxUpload(renderer,signal,()=>!closed&&slot.active&&!spareBusy(slot));
  function dispose(slot){
    if(slot.key==='lyra'||slot.key==='fire')fireReady=false;
    deferred.delete(slot);
    slot.disposed=true;
    slot.detail?.destroy();
    slot.actor?.destroy();
  }
  function acquire(model,width,tier=''){
    const key=pool(model,tier);
    const warm=available.get(key);
    if(warm){
      available.delete(key);
      warm.active=true;
      warm.passes=null;
      deferred.delete(warm);
      return warm;
    }
    const slot={active:true,key,tier};
    // When the cast rotates, bind another pose to resident shared buffers
    // this frame. Awaiting a resolved factory would drop a ready extra for
    // one tick, e.g. when two actors enter the same tier simultaneously.
    if(model==='guard'&&!profile.reference158&&readyGuards.has(key)){
      slot.actor=readyGuards.get(key).create();
      return slot;
    }
    load(model,slot,width,tier?tiers[tier]:profile).then(actor=>{
      if(closed||signal.aborted||slot.disposed){actor.destroy();return;}
      if(key==='lyra'||key==='fire')fireReady=false;
      slot.actor=actor;
      // Realism also uses dynamic geometry and material maps. Spare and
      // initial slots share this path, without gating a cut or first pose.
      actorTextures(actor.node,model);
      warmSlot(slot);
      slot.detail=(profile.camera2?lensDetail:boardDetail)(actor.node,model,tier?tiers[tier]:profile,signal);
      if(slot.mapScale>0&&slot.detail){
        const k=slot.mapScale;
        slot.mapScale=0;
        slot.detail.update({cam:{ortho:true,k,ch:1},h:1},{x:0,y:0,z:0});
      }
    },error=>{
      if(available.get(key)===slot)available.delete(key);
      slot.error=error;
    });
    return slot;
  }
  // Fill the existing spare slot while another combatant has the camera.
  // The rig stays detached until a visible pose is actually submitted.
  function warm(model,width,mapScale,tier=''){
    const key=pool(model,tier);
    if(closed||signal.aborted||available.has(key))return;
    for(const entry of actors.values())if(entry.slot.key===key)return;
    const slot=acquire(model,width,tier);
    if(mapScale>0&&(mobileBoard(profile)||filmBoard(profile)))slot.mapScale=mapScale;
    available.set(key,slot);
  }
  // Spare rigs have no actor ID or pose. Start at most one per quiet interval.
  const primed=new Set();
  let nextPrime=0;
  function prime(items,now){
    if(busy||now<nextPrime||closed||signal.aborted)return;
    const queue=profile.camera2?items.map(p=>p.model):[];
    if(items.some(p=>p.model==='lyra'))queue.push('fire');
    const model=queue.find(m=>m&&!primed.has(m));
    if(!model)return;
    primed.add(model);nextPrime=now+1200;
    warm(model);
  }
  // One spare per key as for normal warm-up. Never retain a generator
  // after promotion, disposal or a scene change.
  function prepareNext(model,now){
    if(busy||closed||signal.aborted||!profile.camera2||profile.reference159||!renderer?.gpu?.device)return;
    if(!available.has(model)){
      if(now<nextPrime)return;
      warm(model);
      if(available.has(model)){nextPrime=now+1200;primed.add(model);}
    }
    const slot=available.get(model);
    if(!slot?.actor||slot.prepared)return;
    try{
      slot.passes??=warmPasses(view,renderer,slot.actor.node);
      if(!slot.passes.next().done)return true;
    }catch{/* A cold draw is safe when speculative compilation is unavailable. */}
    slot.prepared=true;
    slot.passes=null;
  }
  const forecast=fireForecast(view,renderer,signal);
  let fireReady=false,casting=false,stageCaster=false;
  function forecastActors(){
    if(closed||signal.aborted)return;
    let mage=available.get('lyra'),element=available.get('fire');
    for(const entry of actors.values()){
      if(entry.model==='lyra'&&!entry.slot.tier)mage=entry.slot;
      if(entry.model==='fire'&&!entry.slot.tier)element=entry.slot;
    }
    if(!element){warm('fire');element=available.get('fire');}
    // When the lens cuts to the spirit, the caster can reappear behind
    // it at the near tier. Prepare that slot once, during the visible
    // spell. Never attach it or reuse the principal's pose for an extra.
    if(stageCaster){
      stageCaster=false;
      warm('lyra',undefined,undefined,'near');
    }
    return [mage?.actor,element?.actor,casting?available.get('lyra/near'):undefined];
  }
  function warmFire(mark,immediate=false,tiles){
    if(closed||signal.aborted)return;
    if(fireReady)return false;
    if(immediate){
      const pair=forecastActors();
      if(!pair)return false;
      const more=forecast.advance(...pair);
      return !pair[1]||more||!!tiles?.();
    }
    forecast.schedule(forecastActors,mark,(_mage,element)=>{fireReady=!!element&&!tiles?.();});
  }
  function warmAstrid(){warm('astrid');}
  async function load(model,slot,width,profile){
    if(model==='astrid'){
      if(profile.astridMax){
        const {createMax}=await import('./astrid-max.js');
        signal.throwIfAborted();
        return createMax(profile,signal,undefined,stream(slot),sharedModel);
      }
      return loadAstrid86(profile,signal,sharedModel,lifetime.signal);
    }
    if(model==='guard'){
      if(!guards.has(slot.key))guards.set(slot.key,guardFactory(signal,profile,guardLifetime?.signal,sharedModel));
      const factory=await guards.get(slot.key);
      signal.throwIfAborted();
      if(!closed)readyGuards.set(slot.key,factory);
      return factory.create();
    }
    if(model==='grave')return (await import('./pixi-grave.js')).createGrave(signal,sharedModel,lifetime.signal);
    // Choose once on first use, never reload a rig during a resize/orbit.
    const actorProfile=model==='lyra'&&profile.board151?{...profile,boardWidth151:width}:profile;
    return createAlly(model,signal,actorProfile,sharedModel,
      (model==='lyra'&&profile.lyraMax||model==='evalin'&&profile.evalinMax)
        ?stream(slot):undefined);
  }
  function remove(entry){
    const {slot}=entry;
    actors.delete(entry.id);
    slot.active=false;
    if(entry.attached){
      const actor=slot.actor;
      view.root.removeChild(actor.node);
      actor.node.visible=false;
      actor.pulse?.update({});
    }
    if(closed||signal.aborted||slot.error)return dispose(slot);
    // If two actors of the same kind leave together, prefer the warm rig.
    const spare=available.get(slot.key);
    if(spare){
      if(spare.actor||!slot.actor)return dispose(slot);
      dispose(spare);
    }
    available.set(slot.key,slot);
  }
  function update(items,rect,sample,surface){
    if(closed||signal.aborted)return [];
    busy=!!rect?.actionMotion||items.some(p=>p.moving||p.travel||p.gait||p.active||p.target||p.cue);
    if(!busy&&items.length&&deferred.size){
      const slot=deferred.values().next().value;
      deferred.delete(slot);
      warmSlot(slot);
    }
    // Mark retained models in place. Never allocate a second map and one
    // key/value array per actor on every frame of a stable board.
    // Preserve the two-field inventory for callers with no omissions.
    // Opt-in measurement only. Group the existing count by rig, never by
    // combatant, and count only the geometry selected on this submission.
    if(sample?.measureModels)sample.models={main:Object.create(null),background:Object.create(null)};
    if(sample?.culledActors!=null){sample.culledActors=0;sample.culledTriangles=0;}
    if(sample?.culledShadowTriangles!=null)sample.culledShadowTriangles=0;
    revision++;
    for(const p of items){
      const entry=actors.get(p.id);
      if(entry&&entry.model===p.model&&entry.slot.tier===level(p))entry.seen=revision;
    }
    for(const entry of actors.values())if(entry.seen!==revision)remove(entry);
    const ready=[];
    // Pose markers are populated later in this loop. Include every
    // potential source of a Film spot, regardless of actor order.
    const filmMap=filmBoard(profile);
    // A released room calls update([]) without a camera rectangle.
    const localShadow=filmMap&&items.length>0&&!rect.principals&&items.some(p=>p.model==='fire'||p.data?.charge>.005);
    let loadingExtra=false,summoning=false;
    for(const p of items){
      if(p.background&&ready.length<rect.principals)break;
      const {id,model}=p;
      let entry=actors.get(id);
      if(!entry){
        // Stagger optional cold loads. An empty background slot never
        // delays an authorised pose of either principal.
        const tier=level(p);
        if(p.background&&loadingExtra&&!available.has(pool(model,tier)))continue;
        entry={id,model,slot:acquire(model,rect.w,tier),seen:revision};
        actors.set(id,entry);
      }
      const {actor,error}=entry.slot;
      if(error){
        if(p.background)continue;
        throw error;
      }
      if(!actor){
        if(p.background)loadingExtra=true;
        continue;
      }
      const {node}=actor;
      // Attach only on a fresh authorised pose. Even a load that completes
      // between turns cannot put a stale mesh or light back into the view.
      if(!entry.attached){
        node.visible=false;
        view.root.addChild(node);
        entry.attached=true;
      }
      if(profile.camera2){
        // Restore the exact mesh flags on returning from a distant shot,
        // including after reuse by another actor of the same model.
        const slot=entry.slot;
        if(p.distant&&!slot.casters){
          slot.casters=node.children.filter(mesh=>mesh.castShadow);
          for(const mesh of slot.casters)mesh.castShadow=false;
        }else if(!p.distant&&slot.casters){
          for(const mesh of slot.casters)mesh.castShadow=true;
          slot.casters=null;
        }
      }
      node.visible=(!rect.cam?.face||rect.cam.focus===id)&&!(p.target&&p.kind==='down'&&p.t>=IMPACT);
      if(secondary&&model==='lyra'&&!p.background&&node.visible&&p.data?.preparation?.kind==='spirit')summoning=true;
      const ground=(sample?.groundPose??groundPose)(surface,p,rect.r);
      // Copy the scalar for screen-space effects only. A lens must never
      // inherit another lens's sampler or add an offset to ICARUS.
      p.terrainY=ground?.y??0;
      node.position.set((p.x+(p.dx||0)-rect.cx)/rect.r,(p.lift||0)+p.terrainY,(p.y+(p.dy||0)-rect.cy)/rect.r/(rect.cam?1:sin));
      node.rotation.y=p.angle;
      if(model==='astrid'){
        node.scale.x=p.kit.startsWith('left-')?-1:1;
        actor.detail?.(rect);
        actor.shield.visible=true;
        actor.react(ground?{...p,ground}:p);
      }else{
        if(model==='fire')node.scale.set(p.scale,p.scale,p.scale);
        let pose=p.data||p;
        if(model==='fire'&&p.impact&&p.target&&!p.background){
          pose={...pose,breach:{...p.impact,t:age(p),zone:p.hitZone}};
        }
        actor.pose(ground?{...pose,ground}:pose,p.marker={},rect,entry.slot.omittedShadows);
      }
      if(node.visible&&p.impact)react(p,actor);
      if(model==='guard')actor.detail(rect,p);
      if(rect.blade&&profile.camera2&&p===items[0])followBlade(rect.cam,p,actor,rect.blade);
      entry.slot.detail?.update(rect,node.position,p);
      if(!profile.camera2){
        setOffscreen(entry.slot,node.visible&&outsideBoard(p,rect,node.position));
        if(profile.board151||profile.shadows==='high'||filmMap)setShadowVisibility(entry.slot,p,rect,node.position,localShadow);
        p.shadowOmitted=!!entry.slot.omittedShadows;
      }
      p.shown=node.visible;
      p.contact=hitContact(p,actor);
      actor.pulse?.update(p);
      if(sample){
        sample.inspectActor?.(actor,p,rect);
        const triangles=meshTriangles(node,sample,entry.slot);
        sample.triangles+=triangles;
        if(sample.measureModels&&triangles){
          const group=p.background?sample.models.background:sample.models.main;
          group[model]=(group[model]||0)+triangles;
        }
        if(p.background&&node.visible){
          sample.extras=(sample.extras||0)+1;
          sample.backgroundTriangles=(sample.backgroundTriangles||0)+triangles;
        }
        if(entry.slot.omitted?.size)sample.culledActors=(sample.culledActors||0)+1;
        if(node.visible)sample.drawn++;
      }
      ready.push(p);
    }
    for(const b of ready){
      if(!b.impact||!b.shown||!b.target||b.background)continue;
      const a=ready.find(p=>p.id===b.impact.source&&p.shown&&!p.background);
      if(a)aim(a,b,actors.get(a.id).slot.actor,actors.get(b.id).slot.actor);
    }
    if(summoning!==casting){
      casting=stageCaster=summoning;
      if(casting)fireReady=false;
    }
    // Never hold a spare MAX if another copy is still visible.
    if(profile.astridMax&&available.has('astrid')&&items.some(p=>p.model==='astrid'&&!p.background)){
      dispose(available.get('astrid'));
      available.delete('astrid');
    }
    return ready;
  }
  update.pending158=()=>{
    for(const {slot} of actors.values())if(slot.detail?.pending158||slot.actor?.pending158)return true;
    return false;
  };
  function destroy(){
    if(closed)return;
    closed=true;
    forecast.destroy();
    lifetime.abort();
    for(const entry of actors.values())remove(entry);
    for(const slot of available.values())dispose(slot);
    available.clear();readyGuards.clear();
    for(const pending of guards.values())pending.then(factory=>factory.destroy(),()=>{});
    guards.clear();
  }
  return {update,destroy,get busy(){return busy;},figureActor:id=>actors.get(id)?.slot.actor,render:forecast.render,warmFire,warmAstrid,warm,prime,prepareNext,
    get preparing(){
      for(const entry of actors.values())if(entry.slot.detail?.preparing)return true;
      return false;
    }
  };
}

// Pin the current cast at the common entry for the board and camera 2.
// Standalone model loaders keep their original, single-file contract.
// Realism and Film use the full combat skin, rig and spell anchors.
// Keep the lighter presets and explicit adaptive overrides available.
export function battleProfile(profile){
  const tier=actorTier('lyra',profile);
  return {...profile,evalin136:true,lyraMax:profile.lyraMax??!!profile.battleLyraMax,
    ...(tier?{lyraTier:tier}:{})};
}

export function battleModels(view,signal,profile,renderer,sharedModel,getTextureMark){
  return sceneModels(view,signal,battleProfile(profile),renderer,sharedModel,getTextureMark);
}

export async function createScene({profile,signal,backend,lost,waitForAll=false,sharedModel,pairGPU=false,queueMode,borrowedGPU,sharedBudget,moduleOwner,diagnostic,trial,getTextureMark}){
  const app=new Application();
  // An exploration renderer can live in the parent window. Construct both
  // MAX views there so Pixi recognises the typed arrays from the same realm.
  const ownsModel=!profile.camera2&&(profile.astridMax||actorTier('lyra',profile)==='pixi');
  if(ownsModel)sharedModel={lyraCommon:{}};
  function openCamera(options){
    if(closed||signal.aborted)throw new DOMException('Board closed','AbortError');
    const match=!!options.profile.astridMax===!!profile.astridMax;
    // Only the owner handles device loss and destroys the shared device.
    // Keep MAX-on-MAX independent unless explicitly paired by the lab.
    const pair=pairGPU===true||pairGPU==='lab-shared'||pairGPU==='realism'&&!options.profile.astridMax;
    const compare=pair&&queueMode==='split';
    const shared=match?sharedModel:sharedModel?.lyraCommon?{lyraCommon:sharedModel.lyraCommon}:undefined;
    return createScene({...options,diagnostic,sharedModel:shared,
      moduleOwner:pairGPU==='lab-shared'&&!compare?app.renderer:undefined,
      sharedBudget:pair&&options.backend==='webgpu'?sharedBudget:undefined,
      borrowedGPU:pair&&!compare&&options.backend==='webgpu'?app.renderer.gpu:undefined});
  }
  let cast,gpu,timer,structure,village,gate,guard,seal,inlays,primer,closed=false;
  function destroy(){
    if(closed)return;
    closed=true;
    if(ownsModel){sharedModel.data=null;sharedModel.lyra=null;sharedModel.evalin=null;sharedModel.gaia=null;}
    try{primer?.cancel();village?.reset();guard?.destroy();gate?.destroy();timer?.destroy();structure?.destroy();seal?.destroy();inlays?.destroy();cast?.destroy();}
    finally{
      // The map's lighting application shares Pixi's batch pool. Boolean
      // true would release global resources used by its next camera frame.
      try{if(app.renderer)app.destroy({removeView:true,releaseGlobalResources:false},{children:true});}
      finally{gpu?.device.destroy();}
    }
  }
  function failed(){if(!closed&&!signal.aborted)lost();}
  try{
    if(backend==='webgpu'&&!borrowedGPU){
      const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
      if(!adapter?.features.has('indirect-first-instance'))throw Error('WebGPU unavailable');
      gpu=await timedDevice(adapter);
    }
    signal.throwIfAborted();
    const context=borrowedGPU??gpu;
    // The 3D and MAX passes already resolve edges with FXAA. Avoid a
    // second multisampled colour/depth pair and its depth-copy pass.
    await app.init({...(context?{gpu:context}:{}),preference:[backend],width:16,height:16,backgroundAlpha:0,resolution:1,
      autoStart:false,antialias:!profile.shadows,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    signal.throwIfAborted();
    const {canvas,renderer}=app,device=renderer.gpu?.device,gl=renderer.gl;
    renderer.limits.maxBatchableTextures=Math.min(16,renderer.limits.maxBatchableTextures);
    if(backend==='webgpu'){
      if(renderer.type!==RendererType.WEBGPU||!device?.features.has('indirect-first-instance'))throw Error('WebGPU setup');
      if(!borrowedGPU){
        device.addEventListener('uncapturederror',failed,{signal});
        device.lost.then(failed);
      }
    }else{
      if(renderer.type!==RendererType.WEBGL||!gl?.getParameter(gl.VERSION).includes('WebGL 2'))throw Error('WebGL2 setup');
      canvas.addEventListener('webglcontextlost',failed,{signal});
    }
    if(borrowedGPU&&device!==borrowedGPU.device)throw Error('WebGPU device mismatch');
    const sharedModules=!!moduleOwner&&shareModules(moduleOwner,renderer);
    const view=new View3D({autoResize:true,cull:'off',toneMapping:'aces',
      environment:{skyColor:0xb8d4ff,groundColor:0x96705a,intensity:.54}});
    if(diagnostic==='noEffects')app.stage.addChild(view);
    const paintEffects=diagnostic==='noEffects'?()=>{}:stageEffects(app.stage,view,profile,renderer);
    const backdrop=profile.camera2&&secondStage(app.stage,getTextureMark);
    function warmBackdrop(theme){
      if(!backdrop||closed||signal.aborted||globalThis.document?.hidden)return;
      const upload=maxUpload(renderer,signal,()=>!closed,{lens:true,getTextureMark});
      // Start the existing skyline worker during detached camera startup.
      // Only the authorised theme is needed. The worker's final images
      // replace the same sources through Pixi's normal update/resize path.
      backdrop.prepare({backdrop:{theme}});
      void upload?.(app.stage);
    }
    if(profile.camera2)seal=secondCoin(view);
    else if(diagnostic!=='noInlays')inlays=boardInlays(view);
    const software=softwareDevice(renderer);
    const info=renderer.gpu?.adapter?.info;
    const adapterLabel=[info?.vendor,info?.architecture].filter(Boolean).join(' ');
    if(!device||software&&pairGPU!=='lab-shared')pairGPU=false;
    timer=gpuTimer(renderer);
    if(!trial)primer=coinPrimer(seal??inlays?.coins,renderer,signal,{lens:profile.camera2,getTextureMark});
    const light=film(view,profile,diagnostic);
    const focus=profile.camera2?cinematicFocus():null;
    cast=battleModels(view,signal,profile,renderer,sharedModel,getTextureMark);
    village=villageLoader(profile,sharedModel?.lyraCommon??sharedModel??{},signal,
      maxUpload(renderer,signal,()=>!closed));
    canvas.style.cssText='display:block;width:100%;height:100%;pointer-events:none';
    const limit=device?.limits.maxTextureDimension2D||
      Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    if(device&&pairGPU==='realism'&&!trial)sharedBudget=pairBudget(queueMode!=='serial');
    gate=submissionGate(device,gl,failed,trial,device?sharedBudget:undefined,!!profile.camera2);
    if(device&&ownsModel&&profile.astridMax&&(trial||globalThis.matchMedia?.('(pointer: coarse)')?.matches)&&
       canvas.getContext('webgpu')?.getConfiguration)guard=mobileFrame(device,canvas);
    const tiles=()=>inlays?.warm(renderer);
    const drawStage=()=>app.render();
    const render=()=>cast.render(drawStage);
    let figureCamera;
    function draw(items,rect,sample){
      if(!gate.canDraw())return null;
      if(sample)Object.assign(sample,{software,adapterLabel,camera:rect.cam?.mode||'map',triangles:0,drawn:0});
      if(sample&&profile.camera2)sample.extras=sample.backgroundTriangles=0;
      if(sample&&profile.board151&&!profile.camera2)sample.board151=true;
      const mark=sample?.mark;
      let at=mark?.();
      if(hasRoom(rect.room))structure??=roomGeometry(view,profile,sharedModel,village);
      const surface=structure?.prepare(rect);
      at=mark?.(profile.camera2?'lensBuild':'mapBuild',at);
      const ready=cast.update(items,rect,sample,surface);
      primer?.plan(rect.board?.image??rect.defeatedImage,cast.busy);
      mark?.(profile.camera2?'lensModels':'mapModels',at);
      if(profile.camera2&&rect.principals===1&&ready[0]?.terrainY&&rect.cam&&!rect.shot){
        rect={...rect,cam:{...rect.cam,mid:rect.cam.mid+ready[0].terrainY}};
      }
      // A single-frame proof cannot pick up the finished skyline on the
      // next animation tick. Live cameras still show the underpaint at once.
      if(backdrop&&!backdrop.prepare(rect)&&rect.backdrop?.waitForSky)return [];
      if(backdrop&&sample&&rect.backdrop)sample.backdrop=backdrop.status();
      if(waitForAll&&(ready.length<(rect.principals??items.length)||trial?.preload&&cast.update.pending158()))return [];
      if(!trial&&!ready.length&&!hasRoom(rect.room)){guard?.reset();structure?.update({});return ready;}
      // A passer-by behind a wall must not cut a hole in the scenery.
      structure?.update(rect,rect.principals?ready.slice(0,rect.principals):ready);
      // The lab keeps projection, LOD and shadow selection on the reference
      // rectangle, even when the map and close-up target different rasters.
      const {width,r}=rect;
      const raster=sample?.raster,edge=sample?.rasterEdge;
      const w=raster?.[0]??edge??rect.w,h=raster?.[1]??edge??rect.h;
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
      focus?.(rect,ready);
      seal?.update(rect);
      inlays?.update(rect,ready,surface);
      light(rect.trialTime??performance.now(),ready,rect,sample,surface,cast.figureActor);
      // Screen-space sprites and the sky must cover the actual output.
      const screen=raster?{...rect,w,h}:rect;
      if(backdrop)backdrop(screen);
      paintEffects(ready,screen);
      at=mark?.();
      trial?.beforeRender(view,structure?.terrainGroup,ready);
      const experiment=sample?.experiment;
      try{
        experiment?.beforeRender?.(view,structure?.terrainGroup,ready,rect,sample);
        const stampShadow=timer.begin(sample);
        try{tracedRender(renderer,render,mark,profile.camera2,view,stampShadow);}finally{timer.end();}
      }finally{experiment?.afterRender?.();}
      mark?.(profile.camera2?'lensRender':'mapRender',at);
      if(guard){
        if(trial?.skipGuard||ready.length!==items.length)guard.reset();
        else guard.inspect(ready,rect,sample);
      }
      figureCamera=rect.cam;
      if(mark)sample.submittedAt=mark();
      gate.submitted(trial?.complete??sample?.onComplete);
      return ready;
    }
    return {canvas,draw,figureActor:cast.figureActor,get figureCamera(){return figureCamera;},limit,software,adapterLabel,hasCoverage:!!guard,resetCoverage:trial&&guard?.reset,canDraw:gate.canDraw,queueState:gate.state,pairedSlots:!!sharedBudget,pairGPU:pairGPU&&!!device,paired:!!borrowedGPU,
      get preparing(){return cast.preparing;},
      openCamera:ownsModel||pairGPU||diagnostic?openCamera:undefined,
      pending158:cast.update.pending158,warmFire:(mark,immediate)=>cast.warmFire(mark,immediate,tiles),prepareNext:cast.prepareNext,sharedModules,
      moduleCount:()=>Object.keys(renderer.pipeline?._moduleCache??{}).length,
      warmAstrid:profile.camera2&&profile.astridMax?cast.warmAstrid:undefined,
      villageReady:village.ready,warmModel:cast.warm,warmBackdrop,prime:cast.prime,
      empty:()=>{primer?.cancel();village.reset();guard?.reset();gate.detach();cast.update([]);structure?.update({});},destroy,name:device?'WebGPU':'WebGL2'};
  }catch(error){destroy();throw error;}
}
