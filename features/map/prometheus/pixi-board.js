import {impactOf} from './strike-reaction.js';
import {figurePicking} from './figure-picking.js';
import {airPreparation,airToken} from './air-cue.js';
import {duelPose,duelTime} from './duel-pose.js';
import {companionImpact} from './second-impact.js';
import {secondCamera} from './second-camera.js';
import {strikeTime,tacticalLens} from './duel-camera.js';
import {cameraTransition} from './camera-transition.js';
import {hasRoom} from './room-stage.js';
import {guardContact,stageFacing} from './stage-facing.js';
import {combatRoute,positionWalker} from './combat-route.js';
import {filmGround} from './pixi-environment.js';
import {astrid,heroine,foe,grave,guard,cells,weak,shortSword,resolvedPair} from './events.js';
import {sessionKey,modelOf} from './magic-events.js';
import {boardProfile} from './quality.js';
import {boardSize} from './board-size.js';
import {lensFrame} from './paired-clock.js';
import {guardTakes} from './guard-take.js';
import {SPEED} from './life.js';
import {END,IMPACT} from './coin.js';
import {cameraMode,framing,perspectiveLayer} from './pixi-camera.js';
import {cameraMarkers} from './pixi-markers.js';
import {queuePressure} from './pixi-timing.js';
import {tokens,descent,groundVisual} from './layer.js';

const loadScene=options=>import('./pixi-scene.js').then(m=>m.createScene(options));
const available=s=>(s?.enabled||s?.planning)&&s.motion&&!document.hidden;
const mapOf=s=>s?.root?.querySelector('.combat-board .combat-map-svg');
const facing=(a,b)=>Math.atan2(b.x-a.x,b.y-a.y);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

// The same confirmed path can be painted from the origin or, after a read,
// relative to the destination. Keep the two map anchors with the token only.
const paths=new WeakMap();
const heldToken=Symbol('heldToken');
function spot(map,actor,model,visual){
  const {id}=actor;
  // The committed SVG can still carry .movement-planning until replacement.
  // The stricter tokens() check continues to exclude it from duels.
  visual??=actor[heldToken]??groundVisual(map,id,true);
  if(!visual?.isConnected||!map.contains(visual))return;
  const {size,x,y}=visual.dataset;
  if(!(+size>0&&[+x,+y,+size].every(Number.isFinite)))return;
  const pos={id,model,visual,x:+x,y:+y,r:+size,column:actor.q,row:actor.r};
  if(actor[heldToken])pos.held=true;
  const token=visual.closest('[data-prometheus-moving],.combat-token-group.movement-planning[transform]');
  if(token||visual.dataset.icarus&&visual.dataset.icarus!=='ground'){
    const travel=token?.dataset?.prometheusMoving?paths.get(token):undefined;
    if(travel&&visual.dataset.icarus==='ground'&&visual.parentNode===token&&token.parentNode===map&&
       !token.hasAttribute('transform')&&!visual.hasAttribute('transform')&&
       !token.style.transform&&!visual.style.transform&&positionWalker(pos,travel))return pos;
    const base=map.getCTM?.(),world=visual.getCTM?.();
    if(!base||!world)return;
    const point=new DOMPoint(+x,+y).matrixTransform(base.inverse().multiply(world));
    if(!Number.isFinite(point.x+point.y))return;
    pos.originX=pos.x;pos.originY=pos.y;
    pos.x=point.x;pos.y=point.y;pos.moving=true;
    if(travel)pos.travel=travel;
  }
  return pos;
}

function samePlacement(a,b){
  const ax=a.originX??a.x,ay=a.originY??a.y,bx=b.originX??b.x,by=b.originY??b.y;
  // Hover, dragging and an advancing stride change the transform every
  // frame. The underlying anchor is stable until the board confirms a move.
  if(ax===bx&&ay===by)return true;
  // Some boards move the SVG to a preview cell. The committed actor must
  // still be at the same hex when changing or cancelling that preview.
  if((a.preview||b.preview)&&Number.isInteger(a.column)&&Number.isInteger(a.row)&&
      a.column===b.column&&a.row===b.row)return true;
  const before=a.travel,after=b.travel;
  if(!before&&!after||before&&after&&before.start!==after.start)return false;
  // A move may begin or settle between two submitted frames. A different
  // cell without a matching path must invalidate the old picture.
  const same=(x,y)=>Math.abs(x-y)<.01;
  if(before&&after)return same(ax+before.from[0],bx+after.from[0])&&same(ay+before.from[1],by+after.from[1])&&
    same(ax+before.to[0],bx+after.to[0])&&same(ay+before.to[1],by+after.to[1]);
  return before?same(ax+before.to[0],bx)&&same(ay+before.to[1],by):
    same(ax,bx+after.from[0])&&same(ay,by+after.from[1]);
}

// Projection authority stays with the current SVG, including zoom, scrolling
// and letterboxing. Pad for the longest weapon arc, then cap the backing store.
export function viewport(items,profile,limit=Infinity){
  const r=items[0].r;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const p of items){
    const margin=Math.max(2.2,(p.scale||1)*1.6)*r;
    left=Math.min(left,p.x-margin);right=Math.max(right,p.x+margin);
    top=Math.min(top,p.y-margin);bottom=Math.max(bottom,p.y+margin);
  }
  const width=right-left,height=bottom-top;
  const scale=Math.min(profile.density/r,Math.min(limit,profile.limit)/Math.max(width,height));
  return {r,x:left,y:top,width,height,cx:(left+right)/2,cy:(top+bottom)/2,
    w:Math.max(1,Math.round(width*scale)),h:Math.max(1,Math.round(height*scale))};
}

function visibleToken(s,b,map=mapOf(s)){
  if(!map?.isConnected)return;
  const visual=groundVisual(map,b.id,false,b.status==='dead');
  if(visual?.isConnected&&(!s.cameraVisible||s.cameraVisible({id:b.id,visual,x:+visual.dataset.x,y:+visual.dataset.y})))return visual;
}
export function visibleDefeat(s,cue){
  return cue.kind!=='down'||!s.cameraVisible||!!visibleToken(s,cue.incoming?cue.a:cue.b);
}
function permitted(s,cue){
  if(!s.enabled||s.planning)return false;
  if(cue.solo){
    const b=s.actors.find(x=>x.id===cue.victim);
    return s.fight.round_number===cue.round&&s.fight.active_actor_id===cue.turn&&
      guard(b)&&b.status==='dead'&&b.current_kp===0&&b.q===cue.q&&b.r===cue.r&&!!visibleToken(s,b);
  }
  if(cue.kind==='rise'){
    const b=s.actors.find(x=>x.id===cue.b.id);
    return s.viewer===cue.viewer&&s.fight.id===cue.fight&&s.fight.round_number===cue.round&&
      grave(b)&&b.status==='active'&&cells(b,b)===cue.cells;
  }
  const old=cue.row;
  if(s.fight.active_actor_id!==old.combatant_id||old.round_number!==s.fight.round_number)return false;
  const row=s.actions.find(r=>r.id===old.id&&r.combat_id===s.fight.id&&r.round_number===old.round_number&&
    r.action_type==='attack'&&r.player_visible===true&&r.combatant_id===old.combatant_id&&
    r.target_combatant_id===old.target_combatant_id&&r.result?.resolution_id===old.result.resolution_id&&
    r.result.weapon_key===old.result.weapon_key);
  const current=row&&resolvedPair(row,s.actors,s.actions);
  return current?.incoming===cue.incoming&&current.cells===cue.cells&&current.kind===cue.kind&&
    current.defense===cue.defense&&current.parryItem===cue.parryItem&&visibleDefeat(s,current);
}

// When Astrid is out of sight the enemy can still be rendered from its
// own visible equipment. Never infer a shield or sword from the model name.
function enemyKit(b){
  if(grave(b))return 'solo-grave';
  const hands=b.currentEquipment&&[b.currentEquipment.leftHand,b.currentEquipment.rightHand];
  const shield=hands?hands.some(h=>h?.kind==='shield'):b.shields?.length;
  const sword=b.weapons?.some(w=>shortSword(w.name)&&(!hands||hands.some(h=>h?.kind==='weapon'&&
    [w.id,w.equipId,w.weapon_id].some(id=>id&&String(id)===String(h.itemId)))));
  const same=hands&&(hands[1]?.kind==='weapon'||!sword&&hands[0]?.kind==='shield');
  if(shield||sword)return (same?'right-same-':'right-')+(shield&&sword?'dual':shield?'shield':'weapon');
}

function cast(s,map,kitsFor,magic,now,cue,guards){
  const result=[],life={time:now/1000},duel=cue?.row&&cue;
  const hero=s.actors.find(c=>duel?c.id===duel.a.id&&heroine(c):astrid(c));
  const pair=cue&&tokens(s.root,cue.a,cue.b,map);
  if(cue&&!pair)return [];
  let a=hero&&spot(map,hero,'astrid',duel&&pair.from);
  if(hero&&!a&&!duel&&!hero[heldToken]){
    const visual=airToken(s,map,hero);
    if(visual){
      a=spot(map,hero,'astrid',visual);
      if(a)a.airId=visual.dataset.castingId;
    }
  }
  const resolve=a&&kitsFor(hero);
  let nearest;
  for(const enemy of s.actors){
    const active=cue?.b.id===enemy.id;
    if(!foe(enemy)||!active&&enemy.status!=='active')continue;
    const b=spot(map,enemy,grave(enemy)?'grave':'guard',active?pair.to:undefined);
    if(!b)continue;
    const heroKit=a&&!(active&&duel)&&resolve(enemy);
    const kit=active?cue.kit:heroKit||enemyKit(enemy);
    if(!kit)continue;
    const pose={kit,life,angle:active&&cue.solo?cue.bearing:a?facing(b,a):0,kind:active?cue.kind:'miss',
      t:active?cue.t:0,defense:active?cue.defense:null,weak:weak(enemy),
      incoming:active&&cue.incoming,target:active&&!!(duel||cue.solo)&&!cue.incoming,beat:cue?.beat};
    if(active&&cue.solo){pose.hitZone=cue.hitZone;pose.impact=cue.impact;}
    Object.assign(b,pose);
    result.push(active&&duel?duelPose(b,duel):b);
    if(a&&(heroKit||active&&duel)&&(active||!nearest||nearest.id!==duel?.b.id&&distance(a,b)<distance(a,nearest)))nearest=b;
  }
  if(a){
    const kit=duel?.kit||resolve()||nearest?.kit||(a.airId?'right-cast':null);
    if(kit){
      const pose={...a,source_type:hero.source_type,kit,t:0,life,angle:nearest?facing(a,nearest):0,
        incoming:false,target:false,kind:'miss'};
      result.push(duel?duelPose(pose,duel):pose);
    }
  }
  for(const p of magic.idleActors(s,now)){
    const pos=spot(map,p.owner||p,p.model,p.visual);
    if(pos)result.push({...pos,...p});
  }
  const fallen=!cue&&guards?.companion(s,map,now);
  if(fallen&&!result.some(p=>p.id===fallen.id)){
    const actor=s.actors.find(c=>c.id===fallen.id);
    const pos=actor&&spot(map,actor,fallen.model,fallen.visual);
    if(pos)result.push({...pos,...fallen});
  }
  if(s.planning){
    const preview=result.find(p=>p.id===s.fight.active_actor_id);
    if(preview)preview.preview=true;
  }
  return result;
}

// Hide only the artwork represented by an already submitted frame. Leave
// token groups, pointer targets, hex state, fog and team indicators intact.
function projection(magic,meter){
  let layer,plane,ground,drop,ungrade,phase,picture;
  const size=boardSize(()=>{meter.release?.('size');clear();});
  const markers=cameraMarkers(),picking=figurePicking();
  let decorated=new Set();
  const saved=new Map();
  function release(visual){
    const {node,opacity,owner}=saved.get(visual);
    if(visual.dataset)delete visual.dataset.prometheusPainted;
    node.style.opacity=opacity;
    saved.delete(visual);
    if(owner)magic.share(owner,false);
  }
  function endDrop(){
    if(!drop)return;
    drop.effect.remove();
    drop.visual.style.opacity=drop.opacity;
    drop=null;
  }
  function clear(keepGround=false){
    if(!keepGround)size.clear();
    picture=null;
    ungrade?.();ungrade=phase=undefined;
    picking.clear();markers.clear();
    for(const node of decorated)node.removeAttribute('data-pixi-inlay');
    decorated.clear();
    endDrop();
    if(plane)plane.remove(keepGround);else layer?.remove();
    layer=ground=plane=null;
    for(const visual of saved.keys())release(visual);
  }
  function contains(items,visual){
    for(let i=0;i<items.length;i++)if(items[i].visual===visual)return true;
    return false;
  }
  function changed(items,map){
    if(!layer)return false;
    if(ground!==map||layer.isConnected===false)return true;
    if(items.length<saved.size)return true;
    // Keep small parties allocation-free. Index a crowded board only once
    // when validating the existing layer against the next authorised cast.
    if(saved.size>8){
      const seen=new Set();
      for(const item of items)seen.add(item.visual);
      if(drop&&!seen.has(drop.visual))return true;
      for(const visual of saved.keys())if(!seen.has(visual))return true;
    }else{
      if(drop&&!contains(items,drop.visual))return true;
      for(const visual of saved.keys())if(!contains(items,visual))return true;
    }
    return false;
  }
  // A full combat refresh still replaces the entire SVG. Move
  // the last submitted canvas to matching, authorised tokens synchronously.
  // Never reuse a picture across a change of room, actor, kit or unlinked cell.
  function rebind(items,map,scene,room,cue,effects,s){
    function discard(reason){meter.release?.(reason);clear();return false;}
    if(picture&&picture.rect.room!==room)return discard('room');
    // Transfer the last submitted fall, never a later unsent pose. A new
    // cue or revoked victim must immediately retire the old picture.
    if(drop&&drop.id!==cue?.id)return discard('drop');
    if(!changed(items,map))return;
    // A reinforcement or a model finishing its load does not invalidate
    // the already drawn subset. Every old subject must still match.
    if(!picture||picture.items.length>items.length)return discard('roster');
    const {rect,items:shown}=picture;
    const next=[],byId=new Map(items.map(item=>[item.id,item]));
    for(const old of shown){
      const p=byId.get(old.id);
      if(!p)return discard('roster');
      if(old.model!==p.model||old.scale!==p.scale||old.r!==p.r||old.owner!==p.owner)return discard('model');
      if(old.airId!==p.airId||old.kit!==p.kit||old.data?.armed!==p.data?.armed||old.data?.mirror!==p.data?.mirror)return discard('equipment');
      if(!samePlacement(old,p))return discard('position');
      next.push({...old,visual:p.visual,originX:p.originX??p.x,originY:p.originY??p.y,travel:p.travel,
        preview:p.preview,column:p.column,row:p.row,moving:p.moving||old.x!==p.x||old.y!==p.y});
    }
    // Reject stale actors before a layout read of the replacement SVG.
    const start=meter.token&&performance.now();
    const wrongSize=!size.accepts(map,rect.cam);
    if(meter.token)meter.stage?.('bindLayout',start);
    if(wrongSize)return discard('size');
    clear(true);
    show(next,map,rect,scene,cue,effects,s,true);
    return true;
  }
  function show(items,map,rect,scene,cue,effects,s,reused=false){
    if(!items.length&&!hasRoom(rect.room))return clear();
    if(changed(items,map)||layer&&!!plane!==!!rect.cam)clear();
    ground=map;
    if(rect.film&&(!ungrade||phase!==rect.timeOfDay)){
      ungrade?.();phase=rect.timeOfDay;ungrade=filmGround(map,phase);
    }
    if(rect.cam){
      if(!plane)map.closest?.('#combatBody')?.prometheusMask?.(map);
      plane??=perspectiveLayer(map,scene.canvas,rect.projectGround);
      plane.place(rect.cam,rect.room?.village?.floor===true);
      layer=plane.holder;
      if(layer.dataset.prometheusScene!==scene.name)layer.dataset.prometheusScene=scene.name;
    }else if(!layer){
      layer=document.createElementNS('http://www.w3.org/2000/svg','foreignObject');
      layer.setAttribute('aria-hidden','true');
      layer.dataset.prometheusScene=scene.name;
      layer.style.pointerEvents='none';
      layer.append(scene.canvas);
      map.append(layer);
    }
    if(!plane)for(const key of ['x','y','width','height']){
      if(layer.getAttribute(key)!==String(rect[key]))layer.setAttribute(key,rect[key]);
    }
    if(drop&&drop.id!==cue?.id)endDrop();
    for(const item of items){
      const {visual,owner}=item;
      if(item.target&&item.kind==='down'){
        if(!drop){
          if(saved.has(visual))release(visual);
          const effect=descent(map,visual,item.x,item.y,item.r,cue.incoming?cue.a:cue.b,effects);
          drop={effect,visual,opacity:visual.style.opacity,id:cue.id};
        }
        drop.effect.position(item.t);
        continue;
      }
      if(saved.has(visual)){
        if(owner&&!reused)magic.painted?.(item,rect);
        continue;
      }
      if(owner)magic.share(owner,true);
      const node=visual.querySelector('[data-face]')||visual;
      saved.set(visual,{node,opacity:node.style.opacity,owner});
      // On a classic caster ICARUS mounts the seal inside the same root,
      // sometimes after rebind(). Let CSS hide only the token artwork.
      const classic=node===visual&&visual.dataset?.preparing==='1'&&visual.querySelector('.combat-miniature,.combat-token');
      if(!classic)node.style.opacity='0';
      if(visual.dataset)visual.dataset.prometheusPainted='1';
      if(owner&&!reused)magic.painted?.(item,rect);
    }
    const next=rect.board?.markers||new Set();
    for(const node of decorated)if(!next.has(node))node.removeAttribute('data-pixi-inlay');
    for(const node of next)if(!decorated.has(node))node.setAttribute('data-pixi-inlay','');
    decorated=next;
    if(drop){
      const display=next.has(drop.visual)?'none':'';
      drop.effect.disc.style.display=drop.effect.shadow.style.display=display;
    }
    markers.show(map,rect,items,drop);
    picking.show(plane?.holder,map,scene,rect.cam,items,s);
    if(!reused)size.submitted(map,plane?.fullBoard);
    if(picture){picture.items=items;picture.rect=rect;}else picture={items,rect};
  }
  return {clear,show,rebind,count:()=>saved.size+Number(!!drop),submitted:()=>picture?.items};
}

export function pixiBoard({view,mode,loadout,kitsFor=actor=>target=>target&&loadout(actor,target),magic,clock,meter,onFallback,resume,land,effects,createScene=loadScene}){
  let profile=boardProfile(mode),profileName=mode;
  // Opt-in comparison per DEV tab. The normal GAIA/hardware rules
  // still apply. The test can disable sharing but cannot force it on.
  let separate=false,retryEnabled=true,queueMode='overlap';
  try{
    if(globalThis.ALEA_SUPABASE_CONFIG?.name==='development'){
      const storage=globalThis.sessionStorage;
      const variant=storage?.getItem('alea.dev.prometheus.172.queue')??storage?.getItem('alea.dev.prometheus.169.queue');
      if(/^(serial|shared|split|separate|overlap)(-no-retry)?$/.test(variant)){
        const policy=variant.split('-')[0];
        separate=policy==='separate';
        queueMode=policy==='shared'?'serial':policy;
        retryEnabled=!variant.endsWith('-no-retry');
      }
    }
  }catch{/* sessionStorage is optional */}
  const layer=projection(magic,meter),orient=stageFacing(),transition=cameraTransition();
  let retry,paused=false,pending,scene,scope,request,timer,failed=false,cue,number=0,frames=0;
  let due=0,width=0,measuredMap;
  const pressure=queuePressure(meter,resubmit),guards=guardTakes(clock),prepareAir=airPreparation();
  let missed;
  // The next rAF stays scheduled. If a hardware slot opens early enough
  // on this pulse, recover its map submission at the original timestamp.
  // Re-read permissions and the cast, never present an old draw list.
  function resubmit(){
    const frame=missed;
    missed=null;
    if(!frame||paused||request==null||scene!==frame.scene||cue!==frame.cue||document.hidden)return;
    const delay=performance.now()-frame.now;
    if(delay>=0&&delay<6)tick(frame.now,frame);
  }
  const companion=companionImpact();
  // Share decoded meshes for matching tiers. A temporary MAX close-up
  // on a lighter board must release its heavier meshes when it closes.
  const closeup=secondCamera(options=>scene?.openCamera?
    scene.openCamera(options):loadScene(options),meter),tactical=tacticalLens();
  let recovering=false;
  function mark(key,start){
    if(start===undefined||!meter.stage)return;
    const end=performance.now();
    meter.stage(key,start,end);
    return end;
  }
  const loaded=new Map();
  let confirmed=new Map();
  function model(actor){
    return guard(actor)?'guard':heroine(actor)?'astrid':grave(actor)?'grave':null;
  }
  function standing(s,c){
    const prior=confirmed.get(c.id);
    if(prior?.model&&prior.turn===s.fight.active_actor_id&&prior.round===s.fight.round_number&&
       prior.q===c.q&&prior.r===c.r&&prior.model===model(c))return prior;
  }
  // Damage can mutate the live target before the attack receipt arrives.
  // A remote read also publishes KP before asynchronous hydration finishes.
  // Keep the submitted pose drawable until fall() consumes the transition.
  // Never publish the presentation copy to rules, commands or the observer.
  function staging(s,map,now){
    if(!s.enabled||s.planning||!confirmed.size)return s;
    let actors;
    for(let i=0;i<s.actors.length;i++){
      const c=s.actors[i];
      if(c.status!=='dead'||c.current_kp!==0)continue;
      const prior=standing(s,c);
      if(!prior||loaded.get(c.id)!==prior.model)continue;
      const token=visibleToken(s,c,map);
      if(!token)continue;
      // Aborted saves must not leave a standing figure indefinitely.
      prior.until??=now+5000;
      if(now>=prior.until)continue;
      actors??=s.actors.slice();
      actors[i]={...c,status:'active',current_kp:prior.kp,[heldToken]:token};
    }
    return actors?{...s,actors}:s;
  }
  function cancel(){
    missed=null;
    cancelAnimationFrame(request);clearTimeout(timer);request=timer=null;
  }
  function suspend(s){
    if(!document.hidden||!s?.motion||!(s.suspended||s.enabled||s.planning)||
       !pending||scope!==sessionKey(s))return false;
    // Keep ownership, canvas and GPU assets, but no offscreen callbacks,
    // delayed contacts or watchdog time carried over from a background tab.
    if(!paused)meter.sceneEvent?.('suspend');
    paused=true;cancel();cue=null;due=0;pressure.reset();companion.reset();
    if(measuredMap!==mapOf(s))layer.clear();
    return true;
  }
  function hide(){
    closeup.stop();tactical.reset();recovering=false;
    paused=true;transition.reset();cancel();cue=null;due=0;pressure.reset();companion.reset();layer.clear();
  }
  function stop(){
    if(measuredMap)meter.interrupt?.(document.hidden?'hidden':'scene');
    measuredMap=null;
    hide();guards.reset();prepareAir.reset();loaded.clear();confirmed.clear();orient.reset();
    pending?.abort();pending=null;scope=null;
    const old=scene;scene=null;
    if(old)meter.sceneEvent?.('stop');
    try{old?.destroy();}catch{}
  }
  function configure(mode){
    stop();profile=boardProfile(mode);profileName=mode;failed=false;
  }
  function fail(){
    meter.sceneEvent?.('fallback');
    stop();failed=true;magic.useShared?.(false);onFallback?.('pixi');resume();
  }
  // Start cold model loads before the first animation pulse. Detached rigs
  // consume the same slots as draw(), so opening rolls never load a second
  // copy or replace a token before a successful submission.
  function warm(s){
    if(!available(s)||!profile||failed||paused)return;
    if(!scene)return sync(s);
    if(!scene.warmModel||scope!==sessionKey(s))return;
    const map=mapOf(s);
    if(!map?.isConnected)return;
    const items=cast(s,map,kitsFor,magic,performance.now(),null);
    if(!items.length)return;
    const rect=framing(map,items,profile,'map',s.focus,null,s.yaw,
      {pitch:s.pitch,scale:s.filmScale,limit:scene.limit});
    const seen=new Set();
    for(const p of items){
      if(seen.has(p.model)||s.cameraVisible&&!s.cameraVisible(p))continue;
      if(p.model==='lyra'&&profile.board151&&!rect?.w)continue;
      seen.add(p.model);
      // An orthographic scale is independent of the subject. Do not retain
      // a token, camera focus or any other combat state on a spare rig.
      const k=rect?.cam&&s.camera==='map'?rect.cam.k*rect.h/rect.cam.ch:0;
      scene.warmModel(p.model,rect?.w,k);
    }
    scene.villageReady?.(s.room?.(),s.scenery);
    closeup.warm(s,items);
  }
  function start(s,backend='webgpu'){
    scope=sessionKey(s);paused=false;
    const operation=pending=new AbortController();
    const lost=error=>{
      if(error&&operation===pending&&backend==='webgl')console.warn('PROMETHEUS 3D',error.name);
      if(operation!==pending)return;
      const wasPaused=paused;
      stop();
      if(wasPaused)return;
      const state=view();
      if(backend==='webgpu'&&available(state)&&sessionKey(state)===sessionKey(s)){
        meter.sceneEvent?.('retry');
        start(state,'webgl');
      }
      else if(available(state))fail();
    };
    retry=lost;
    // On the separate desktop GAIA board, submit the Realism close-up
    // behind its matching Film or MAX frame on the same queue. Other boards and
    // borrowed exploration sessions keep their own device lifetimes.
    const options={profile,backend,signal:operation.signal,lost,getTextureMark:()=>meter.activeTextureMark};
    const film=profile===boardProfile('film3d');
    if(!separate&&!s.acquireRoom&&s.root?.gaia&&(profile.astridMax||film)&&backend==='webgpu'&&
        !globalThis.matchMedia?.('(pointer: coarse)')?.matches){
      options.pairGPU='realism';
      options.queueMode=queueMode;
    }
    (s.acquireRoom||createScene)(options).then(next=>{
      if(operation!==pending){next.destroy();return;}
      scene=next;meter.sceneEvent?.('start');
      if(!paused){schedule();try{warm(view());}catch{/* The regular draw retries after layout. */}}
    }).catch(lost);
  }
  function schedule(delay=0){
    // A redraw can run earlier in the very same animation frame. Keep the
    // pending callback: replacing it here always pushes it to the next frame.
    if(request!=null)return;
    if(timer!=null){clearTimeout(timer);timer=null;}
    if(delay>18)timer=setTimeout(()=>{timer=null;request=requestAnimationFrame(tick);},delay-12);
    else request=requestAnimationFrame(tick);
  }
  function tick(now,replay){
    missed=null;
    if(!replay)request=null;
    try{
      if(!replay)meter.scenePulse?.(now);
      const s=view(),map=mapOf(s);
      if(suspend(s))return;
      if(!scene||!available(s)||scope!==sessionKey(s)||!map?.isConnected)return stop();
      if(measuredMap&&map!==measuredMap)meter.sceneNote?.('map');
      measuredMap=map;
      if(cue&&!permitted(s,cue))cue=null;
      if(!replay&&cue&&meter.token)meter.tick(cue.id,now);
      if(now+1<due)return schedule(due-now);
      let strike=false;
      if(cue){
        // A late board paint should not skip the swing or the contact pose.
        if(cue.cinema&&cue.row&&!cue.solo&&cue.lastPulse!=null)cue.start+=Math.max(0,now-cue.lastPulse-66);
        cue.lastPulse=now;
        const elapsed=Math.max(0,(now-cue.start)*SPEED/1000);
        const t=cue.cinema&&cue.kind!=='miss'?strikeTime(elapsed,cue.beat):cue.kind==='rise'?elapsed*.415:
          cue.banish&&elapsed>1.34?elapsed-Math.min((elapsed-1.34)*.63,2.77):elapsed;
        if(t>=(cue.kind==='down'?END:3.14))cue=null;
        else{
          strike=!!cue.row&&!cue.struck&&t>=cue.beat;
          cue.t=duelTime(cue,t,strike);
        }
      }
      const sample=meter.sceneSample?.(cue?'duel':'idle',cue?.id,now,profile.fps,replay?.sample);
      if(sample){
        sample.retryEnabled=retryEnabled;
        const paired=closeup.pairedSlots;
        meter.sceneSlots?.(scene.queueState?.(),paired==null?undefined:scene.pairedSlots&&paired?queueMode:'separate');
      }
      // The visual clock rejects the busy slot and advances once for
      // this timestamp when the gate actually opens.
      s.travelFrame?.(now,scene.canDraw,profile.fps);
      const stageState=staging(s,map,now);
      const items=cast(stageState,map,kitsFor,magic,now,cue,guards);
      const room=s.room?.();
      if(sample){
        if(items.some(p=>p.model==='lyra'&&p.data?.preparation?.kind==='spirit'))meter.sceneNote?.('spirit');
        if(items.some(p=>p.model==='fire'&&p.data?.clip===6))meter.sceneNote?.('arrival');
      }
      if(!items.length)prepareAir.reset();
      rebind(items,map,room,s);
      if(!items.length)closeup.clear();
      if(!items.length&&(!hasRoom(room)||!s.roomRadius)){
        meter.sceneNote?.('empty');
        pressure.reset();layer.clear();loaded.clear();orient.reset();companion.reset();cue=null;scene.empty?.();
        return schedule(240);
      }
      if(cue&&(!items.some(p=>p.id===cue.a.id)||!items.some(p=>p.id===cue.b.id))){
        cue=null;closeup.clear();layer.clear();return schedule();
      }
      // Check permissions and rebind a replaced SVG even under backpressure.
      // Only a submitted map frame can release a contact. An independent
      // lens can still advance with the authorised cast on this same pulse.
      if(scene.villageReady?.(room,s.scenery)===false){
        closeup.recheck(s,items,room);
        pressure.reset();
        meter.sceneNote?.('assets');
        return schedule();
      }
      if(!pressure.ready(scene,now)){
        recovering=true;
        closeup.recheck(s,items,room);
        mark('cast',sample?.start);
        if(retryEnabled&&!replay&&scene.name==='WebGPU'&&!scene.software&&profile.fps===60)missed={scene,cue,now,sample};
        if(!replay&&scene.name==='WebGPU'&&!scene.software&&closeup.independent()&&
           !items.some(p=>p.travel?.visualClock)){
          const visible=lensFrame(items,layer.submitted());
          if(!visible.length)closeup.clear();
          else{
            orient(visible,stageState,cue,now);
            prepareAir(stageState,visible,now,cue);
            const guard=guards.frame(s,visible,now,!!cue,true);
            closeup.update(s,visible,cue||guard,now,true,true,room,profile.fps>=60,true);
            if(missed)missed.lens=true;
          }
        }
        return schedule();
      }
      orient(items,stageState,cue,now);
      prepareAir(stageState,items,now,cue);
      const guardTake=guards.frame(s,items,now,!!cue);
      const point=companion.frame(s,items,cue||guardTake,room,now);
      let stage=mark('cast',sample?.start);
      if(sample){
        if(!cue&&items.some(p=>p.active||p.moving))sample.phase='action';
        sample.round=s.fight.round_number;
        sample.boardProfile=profileName;
        sample.terrainTier=s.scenery?.terrain;
        sample.objectTier=s.scenery?.objects;
        const moving=items.find(p=>p.travel)||items.find(p=>p.moving&&p.id===s.fight.active_actor_id&&p.visual.dataset.icarus!=='air');
        if(moving)sample.movement=moving.model;
      }
      // A route preview may change the token's displayed location only.
      // Keep every model warm and lend close-ups a navigable map camera.
      const mode=s.planning&&['duel','portrait'].includes(s.camera)?'fight':s.camera;
      const anchors=items.length?items:[{r:s.roomRadius,x:0,y:0}];
      const camera=items.length||!['duel','portrait'].includes(mode)?mode:'map';
      const target=framing(map,anchors,profile,cameraMode(camera,profile),
        cue?.row?.combatant_id||s.focus||s.fight.active_actor_id,cue?.victim,s.yaw,
        {pitch:s.pitch,scale:s.filmScale,limit:scene.limit});
      // During a resize the SVG can briefly measure zero. Keep the last
      // projection instead of reallocating an unrelated full-map canvas.
      if(!target&&map.viewBox?.baseVal){pressure.reset();return schedule(80);}
      const frame=transition.frame(target||viewport(anchors,profile,scene.limit),now,s.planning||!s.motion,map.prometheusGlide);
      if(map.prometheusGlide)delete map.prometheusGlide;
      const shot=s.opening?.frame(frame,items,now,s.cameraVisible,!!cue||s.planning,loaded);
      const rect=tactical.frame(shot??frame,items,cue,now,s.cameraVisible);
      rect.room=room;
      if(rect.cam&&s.cameraVisible)rect.board={svg:map,now,image:s.defeatedImage,visible:s.cameraVisible,
        focus:s.figureInput&&!s.planning?s.focus:null,markers:new Set()};
      rect.scenery=s.scenery;
      rect.projectGround=s.root?.prometheusGround;
      rect.film=profile.shadows==='ultra'&&!rect.projectGround;
      rect.timeOfDay=s.timeOfDay;
      stage=mark('camera',stage);
      rect.actionMotion=!!cue||recovering||!!guardTake;
      const ready=scene.draw(items,rect,sample);
      stage=mark('draw',stage);
      if(!ready){
        recovering=true;pressure.blocked(now);closeup.recheck(s,items,room);
        return schedule();
      }
      if(!cue&&!recovering&&s.motion&&!scene.software&&ready.some(p=>p.model==='lyra'&&p.shown)){
        scene.prime?.(ready,now);
        scene.warmFire?.(sample?.mark);
      }
      guards.painted(guardTake,ready,s);
      companion.painted(point,ready);
      pressure.released();
      if(replay)meter.recovered?.();
      if(ready.length<items.length)meter.sceneNote?.('assets');
      loaded.clear();
      for(const p of ready)loaded.set(p.id,p.model);
      layer.show(ready,map,rect,scene,cue,effects,s);
      if(strike&&ready.some(p=>p.id===cue.a.id&&p.shown!==false)&&ready.some(p=>p.id===cue.b.id&&p.shown!==false)){
        cue.struck=true;clock.contact(cue.contact);
      }
      width=rect.w;
      if(cue?.kind==='down'&&cue.t>=IMPACT&&!cue.landed&&loaded.has(cue.victim)){
        cue.landed=true;land?.();
      }
      mark('projection',stage);
      if(ready.length){
        frames++;
        if(sample||meter.rehearsal){
          const take=cue&&loaded.has(cue.a.id)&&loaded.has(cue.b.id)?cue:
            guardTake&&loaded.has(guardTake.source)&&loaded.has(guardTake.victim)?guardTake:null;
          if(sample)meter.drawn?.('map',take,ready,null,point?.crossed);
          meter.rehearsal?.map(now,take,ready);
        }
        if(sample)meter.walk?.(sample,ready);
        meter.sceneFrame?.(sample,scene.name,width,rect.h,ready.length);
      }
      if(replay?.lens)closeup.recheck(s,ready,room);
      const pairDue=replay?.lens?undefined:closeup.update(s,ready,cue||guardTake,now,recovering&&!replay,
        scene.name==='WebGPU'&&!scene.software,room,profile.fps>=60);
      recovering=false;
      const interval=profile.shadows==='ultra'?0:1000/profile.fps;
      // Keep the uncapped Film/MAX board when a second active hardware
      // view isn't attached. Input, contact and recovery reset timing.
      due=pairDue??(interval&&due&&now-due<interval?due+interval:now+interval);
      schedule(due-now);
    }catch(error){retry(error);}
  }
  function rebind(items,map,room,s){
    const kept=layer.rebind(items,map,scene,room,cue,effects,s);
    if(kept!==undefined)meter.sceneEvent?.(kept?'rebind':'flat');
  }
  function travel(id,token,start,points,duration,times,quick,visualClock){
    if(cue&&(cue.a.id===id||cue.b.id===id||cue.source===id))cue=null;
    if(points?.length>1)paths.set(token,combatRoute(start,points,duration,times,quick,visualClock));
    else paths.delete(token);
  }
  function sync(s){
    missed=null;
    if(!profile||failed)return false;
    if(suspend(s))return true;
    if(!available(s)){stop();return false;}
    const room=s.room?.();
    const lastGuard=c=>guard(c)&&c.status==='dead'&&(cue?.solo&&cue.victim===c.id||standing(s,c));
    if(!hasRoom(room)&&!s.actors.some(c=>astrid(c)||foe(c)&&c.status==='active'||modelOf(c,s.fight.round_number)||lastGuard(c))){
      stop();return false;
    }
    if(scope!==sessionKey(s))stop();
    const map=mapOf(s);
    if(!map?.isConnected){stop();return false;}
    paused=false;
    if(meter.token)meter.observeBattle?.(s,c=>visibleToken(s,c,map));
    guards.observe(s);
    if(!pending)start(s);
    if(scene){
      if(cue&&!permitted(s,cue))cue=null;
      const now=performance.now();
      const items=cast(staging(s,map,now),map,kitsFor,magic,now,cue,guards);
      rebind(items,map,room,s);
      closeup.recheck(s,items,room);
      due=0;schedule();
    }
    return true;
  }
  // A queued frame samples yaw and pitch from view() and rechecks the
  // current cast, permissions and GPU queue. A drag changes no game state.
  function cameraChanged(){
    if(!profile||failed||paused||!scene||request==null||document.hidden)return false;
    due=0;
    return true;
  }
  function has(a,b){
    return !!scene&&loaded.get(a.id)==='astrid'&&loaded.get(b.id)===(grave(b)?'grave':'guard');
  }
  function attack(s,next,kit){
    // A delayed action row must not replay a previously observed death.
    if(next.kind==='down'&&confirmed.get(next.victim)==='dead')return false;
    if(scope!==sessionKey(s)||!has(next.a,next.b)||!tokens(s.root,next.a,next.b)||!permitted(s,next))return false;
    meter.sceneEvent?.('duel');
    const beat=next.incoming||next.kind==='parry'||next.kind==='down'?1.30:1.343;
    const cinema=guard(next.b)&&s.motion&&s.root.querySelector('#combatArtViewer')?.dataset?.view==='camera'&&
      !globalThis.matchMedia?.('(max-width: 799px), (prefers-reduced-motion: reduce)')?.matches;
    cue={...next,kit,beat,cinema,id:'scene-'+(++number),start:performance.now(),contact:clock.begin(s,next.row),t:0,
      banish:grave(next.b)&&!next.incoming&&next.kind==='down'};
    paused=false;due=0;schedule();
    return true;
  }
  // Only confirmed, visible active -> dead transitions are new. Redraw,
  // discovery, joining a fight and turning animation back on only seed it.
  // A solo fall borrows the guard already on stage, not a second renderer.
  function fall(s){
    if(!s?.enabled||!s.motion||document.hidden||scope!==sessionKey(s)||
       globalThis.matchMedia?.('(min-width:800px)')?.matches===false)return confirmed.clear();
    const next=new Map();
    let b;
    for(const actor of s.actors){
      const rig=model(actor);
      if(!rig||!visibleToken(s,actor))continue;
      if(rig==='guard'&&actor.status==='dead'&&actor.current_kp===0&&standing(s,actor))b??=actor;
      next.set(actor.id,actor.status==='active'?{model:rig,q:actor.q,r:actor.r,kp:actor.current_kp,
        turn:s.fight.active_actor_id,round:s.fight.round_number}:'dead');
    }
    confirmed=next;
    if(!b||cue||!scene||loaded.get(b.id)!=='guard')return;
    const hero=s.actors.find(astrid);
    const kit=hero&&kitsFor(hero)(b)||enemyKit(b);
    if(!kit)return;
    const now=performance.now(),beat=1.30;
    const source=magic.idleActors(s,now).find(p=>p.id===s.fight.active_actor_id&&
      p.cue?.rowId&&p.cue.target===b.id&&p.cue.source===p.id&&
      (!s.cameraVisible||s.cameraVisible({...p,x:+p.visual.dataset.x,y:+p.visual.dataset.y})));
    const action=source&&s.actions.find(row=>row.id===source.cue.rowId&&row.player_visible===true&&
      row.target_combatant_id===b.id&&row.combatant_id===source.id&&row.status==='resolved');
    const offset=source&&guardContact(source);
    const hit=offset>0?Math.max(now,source.cue.start+offset):now;
    // Spell bearings can already be neutral when the target is no longer
    // alive. Both visible anchors still have their confirmed coordinates.
    const from=source?.visual.dataset,to=groundVisual(mapOf(s),b.id,false,true).dataset;
    cue={solo:true,a:b,b,victim:b.id,kind:'down',id:'scene-'+(++number),kit,
      source:source?.id,bearing:from?Math.atan2(from.x-to.x,from.y-to.y):0,
      impact:impactOf(action),hitZone:action?.result?.hit_location?.key,
      turn:s.fight.active_actor_id,round:s.fight.round_number,q:b.q,r:b.r,
      beat,t:0,start:hit-beat*1000/SPEED};
    paused=false;due=0;schedule();
  }
  function emerge(s,next){
    if(!permitted(s,next)||!sync(s)||!tokens(s.root,next.b,next.b))return false;
    cue={...next,kit:'solo-grave',id:'scene-'+(++number),start:performance.now(),t:0};
    return true;
  }
  function focusChanged(id,at){
    if(!profile||failed||paused||!scene||document.hidden)return;
    closeup.requestFocus(id,at);
    due=0;schedule();
  }
  return {stop,hide,sync,warm,cameraChanged,focusChanged,travel,attack,fall,emerge,has,configure,get active(){return !!profile&&!failed;},get failed(){return failed;},
    hasGuard:(a,b)=>!!scene&&loaded.get(a.id)==='guard'&&!!loaded.get(b.id),
    stats:()=>profile?{backend:scene?.name,actors:layer.count(),width,frames,fps:profile.fps,failed}:null};
}
