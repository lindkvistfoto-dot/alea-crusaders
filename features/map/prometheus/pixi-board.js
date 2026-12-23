import {cameraTransition} from './camera-transition.js';
import {hasRoom} from './room-stage.js';
import {stageFacing} from './stage-facing.js';
import {filmGround} from './pixi-environment.js';
import {astrid,heroine,foe,grave,cells,weak,shortSword,resolvedPair} from './events.js';
import {sessionKey,modelOf} from './magic-events.js';
import {presets,validMode} from './quality.js';
import {SPEED} from './life.js';
import {END,IMPACT} from './coin.js';
import {cameraMode,framing,perspectiveLayer} from './pixi-camera.js';
import {cameraMarkers} from './pixi-markers.js';
import {tokens,descent} from './layer.js';

const loadScene=options=>import('./pixi-scene.js').then(m=>m.createScene(options));
const available=s=>(s?.enabled||s?.planning)&&s.motion&&!document.hidden;
const mapOf=s=>s?.root?.querySelector('.combat-board .combat-map-svg');
const facing=(a,b)=>Math.atan2(b.x-a.x,b.y-a.y);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

function spot(map,id,model,visual,planning=false){
  visual??=map.querySelector('.combat-token-group[data-token-id="'+CSS.escape(String(id))+
    '"]'+(planning?'':':not(.movement-planning)')+':not(.defeated) [data-icarus="ground"][data-preparing="0"]');
  if(!visual?.isConnected||!map.contains(visual))return;
  const {size,x,y}=visual.dataset;
  if(!(+size>0&&[+x,+y,+size].every(Number.isFinite)))return;
  const pos={id,model,visual,x:+x,y:+y,r:+size};
  if(visual.closest('[data-prometheus-moving],.combat-token-group.movement-planning[transform]')||visual.dataset.icarus&&visual.dataset.icarus!=='ground'){
    const base=map.getCTM?.(),world=visual.getCTM?.();
    if(!base||!world)return;
    const point=new DOMPoint(+x,+y).matrixTransform(base.inverse().multiply(world));
    if(!Number.isFinite(point.x+point.y))return;
    pos.x=point.x;pos.y=point.y;pos.moving=true;
  }
  return pos;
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

function permitted(s,cue){
  if(!s.enabled||s.planning)return false;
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
  return current?.incoming===cue.incoming&&current.cells===cue.cells&&current.kind===cue.kind&&current.defense===cue.defense;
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

function cast(s,map,loadout,soloKit,magic,now,cue){
  const result=[],life={time:now/1000},duel=cue?.row&&cue;
  const hero=s.actors.find(c=>duel?c.id===duel.a.id&&heroine(c):astrid(c));
  const pair=cue&&tokens(s.root,cue.a,cue.b);
  if(cue&&!pair)return [];
  const a=hero&&spot(map,hero.id,'astrid',duel&&pair.from,s.planning);
  let nearest;
  for(const enemy of s.actors){
    const active=cue?.b.id===enemy.id;
    if(!foe(enemy)||!active&&enemy.status!=='active')continue;
    const b=spot(map,enemy.id,grave(enemy)?'grave':'guard',active?pair.to:undefined,s.planning);
    if(!b)continue;
    const heroKit=a&&loadout(hero,enemy);
    const kit=active?cue.kit:heroKit||enemyKit(enemy);
    if(!kit)continue;
    const pose={kit,life,angle:a?facing(b,a):0,kind:active?cue.kind:'miss',
      t:active?cue.t:0,defense:active?cue.defense:null,weak:weak(enemy),
      incoming:active&&cue.incoming,target:active&&!!duel&&!cue.incoming,beat:cue?.beat};
    if(active&&duel&&!cue.incoming&&b.model==='guard'){
      const lean=.12*Math.sin(Math.PI*Math.min(1,cue.t/2.7))**2*b.r;
      pose.dx=lean*Math.sin(pose.angle);pose.dy=lean*Math.cos(pose.angle);
    }
    result.push(Object.assign(b,pose));
    if(a&&(heroKit||active&&duel)&&(active||!nearest||nearest.id!==duel?.b.id&&distance(a,b)<distance(a,nearest)))nearest=b;
  }
  if(a){
    const kit=duel?.kit||soloKit?.(hero)||nearest?.kit;
    if(kit)result.push({...a,kit,t:duel?.t||0,life,angle:nearest?facing(a,nearest):0,
      incoming:!!duel?.incoming,target:!!duel?.incoming,kind:duel?.kind||'miss',defense:duel?.defense,beat:duel?.beat});
  }
  for(const p of magic.idleActors(s,now)){
    const pos=spot(map,p.id,p.model,p.visual);
    if(pos)result.push({...pos,...p});
  }
  if(duel&&(duel.kind==='hit'||duel.kind==='down')){
    for(const action of result)if(action.target)action.hitZone=duel.row.result?.hit_location?.key;
  }
  return result;
}

// Hide only the artwork represented by an already submitted frame. Leave
// token groups, pointer targets, hex state, fog and team indicators intact.
function projection(magic){
  let layer,plane,ground,drop,ungrade,phase;
  const markers=cameraMarkers();
  const saved=new Map();
  function release(visual){
    const {node,opacity,owner}=saved.get(visual);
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
  function clear(){
    ungrade?.();ungrade=phase=undefined;
    markers.clear();
    endDrop();
    if(plane)plane.remove();else layer?.remove();
    layer=ground=plane=null;
    for(const visual of saved.keys())release(visual);
  }
  function changed(items,map){
    const ids=new Set(items.map(p=>p.visual));
    return layer&&(ground!==map||drop&&!ids.has(drop.visual)||[...saved.keys()].some(v=>!ids.has(v)));
  }
  function show(items,map,rect,scene,cue,effects){
    if(!items.length&&!hasRoom(rect.room))return clear();
    if(changed(items,map)||layer&&!!plane!==!!rect.cam)clear();
    ground=map;
    if(rect.film&&(!ungrade||phase!==rect.timeOfDay)){
      ungrade?.();phase=rect.timeOfDay;ungrade=filmGround(map,phase);
    }
    if(rect.cam){
      plane??=perspectiveLayer(map,scene.canvas,rect.projectGround);
      plane.place(rect.cam);
      layer=plane.holder;
      layer.dataset.prometheusScene=scene.name;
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
        if(owner)magic.painted?.(item,rect);
        continue;
      }
      if(owner)magic.share(owner,true);
      const node=visual.querySelector('[data-face]')||visual;
      saved.set(visual,{node,opacity:node.style.opacity,owner});
      node.style.opacity='0';
      if(owner)magic.painted?.(item,rect);
    }
    markers.show(map,rect,items,drop);
  }
  return {clear,show,changed,count:()=>saved.size+Number(!!drop)};
}

export function pixiBoard({view,mode,loadout,soloKit,magic,clock,meter,onFallback,resume,land,effects,createScene=loadScene}){
  let profile=presets[validMode(mode)].pixi;
  const layer=projection(magic),orient=stageFacing(),transition=cameraTransition();
  let retry,paused=false,pending,scene,scope,request,timer,failed=false,cue,number=0,frames=0;
  let due=0,width=0,stalled,measuredMap;
  const loaded=new Map();
  function cancel(){
    cancelAnimationFrame(request);clearTimeout(timer);request=timer=null;
  }
  function hide(){
    paused=true;transition.reset();cancel();cue=null;due=0;stalled=null;layer.clear();
  }
  function stop(){
    if(measuredMap)meter.interrupt?.(document.hidden?'hidden':'scene');
    measuredMap=null;
    hide();loaded.clear();orient.reset();
    pending?.abort();pending=null;scope=null;
    const old=scene;scene=null;
    try{old?.destroy();}catch{}
  }
  function configure(mode){
    stop();profile=presets[validMode(mode)].pixi;failed=false;
  }
  function fail(){
    stop();failed=true;magic.useShared?.(false);onFallback?.('pixi');resume();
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
      if(backend==='webgpu'&&available(state)&&sessionKey(state)===sessionKey(s))start(state,'webgl');
      else if(available(state))fail();
    };
    retry=lost;
    (s.acquireRoom||createScene)({profile,backend,signal:operation.signal,lost}).then(next=>{
      if(operation!==pending){next.destroy();return;}
      scene=next;
      if(!paused)schedule();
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
  function tick(now){
    request=null;
    try{
      meter.scenePulse?.(now);
      const s=view(),map=mapOf(s);
      if(!scene||!available(s)||scope!==sessionKey(s)||!map?.isConnected)return stop();
      if(measuredMap&&map!==measuredMap)meter.sceneNote?.('map');
      measuredMap=map;
      if(cue&&!permitted(s,cue))cue=null;
      if(cue&&meter.token)meter.tick(cue.id,now);
      if(now+1<due)return schedule(due-now);
      let strike=false;
      if(cue){
        const elapsed=Math.max(0,(now-cue.start)*SPEED/1000);
        const t=cue.kind==='rise'?elapsed*.415:
          cue.banish&&elapsed>1.34?elapsed-Math.min((elapsed-1.34)*.63,2.77):elapsed;
        if(t>=(cue.kind==='down'?END:3.14))cue=null;
        else{
          strike=!!cue.row&&!cue.struck&&t>=cue.beat;
          cue.t=strike&&t<1.78?cue.beat:t;
        }
      }
      const sample=meter.sceneSample?.(cue?'duel':'idle',cue?.id,now,profile.fps);
      const items=orient(cast(s,map,loadout,soloKit,magic,now,cue),s,cue,now);
      if(layer.changed(items,map))layer.clear();
      const room=s.room?.();
      if(!items.length&&(!hasRoom(room)||!s.roomRadius)){
        meter.sceneNote?.('empty');
        layer.clear();loaded.clear();cue=null;scene.empty?.();
        return schedule(240);
      }
      if(cue&&(!items.some(p=>p.id===cue.a.id)||!items.some(p=>p.id===cue.b.id))){
        cue=null;layer.clear();return schedule();
      }
      if(sample&&!cue&&items.some(p=>p.active||p.moving))sample.phase='action';
      // A route preview may change the token's displayed location only.
      // Keep every model warm and lend close-ups a navigable map camera.
      const mode=s.planning&&['duel','portrait'].includes(s.camera)?'fight':s.camera;
      const anchors=items.length?items:[{r:s.roomRadius,x:0,y:0}];
      const camera=items.length||!['duel','portrait'].includes(mode)?mode:'map';
      const rect=transition.frame(framing(map,anchors,profile,cameraMode(camera,profile),
        cue?.row?.combatant_id||s.focus||s.fight.active_actor_id,cue?.victim,s.yaw,
        {pitch:s.pitch,scale:s.filmScale,limit:scene.limit})||viewport(anchors,profile,scene.limit),now,s.planning||!s.motion);
      rect.room=room;
      rect.projectGround=s.root?.prometheusGround;
      rect.film=profile.shadows==='ultra'&&!rect.projectGround;
      rect.timeOfDay=s.timeOfDay;
      const ready=scene.draw(items,rect,sample);
      if(!ready){
        meter.sceneNote?.('queue');
        // An occupied queue is normal during shader compilation. Do not
        // discard the renderer just because the first submission took time.
        stalled??=now;
        if(now-stalled>15000)throw Error('GPU timeout');
        return schedule();
      }
      if(ready.length<items.length)meter.sceneNote?.('assets');
      loaded.clear();
      for(const p of ready)loaded.set(p.id,p.model);
      layer.show(ready,map,rect,scene,cue,effects);
      if(strike&&loaded.has(cue.a.id)&&loaded.has(cue.b.id)){
        cue.struck=true;clock.contact(cue.contact);
      }
      stalled=null;width=rect.w;
      if(cue?.kind==='down'&&cue.t>=IMPACT&&!cue.landed&&loaded.has(cue.victim)){
        cue.landed=true;land?.();
      }
      if(ready.length){
        frames++;
        meter.sceneFrame?.(sample,scene.name,width,rect.h,ready.length);
      }
      const interval=profile.shadows==='ultra'?0:1000/profile.fps;
      due=interval&&due&&now-due<interval?due+interval:now+interval;
      schedule(due-now);
    }catch(error){retry(error);}
  }
  function sync(s){
    if(!profile||failed)return false;
    if(!available(s)||!hasRoom(s.room?.())&&!s.actors.some(c=>astrid(c)||foe(c)&&c.status==='active'||modelOf(c,s.fight.round_number))){
      stop();return false;
    }
    if(scope!==sessionKey(s))stop();
    const map=mapOf(s);
    if(!map?.isConnected){stop();return false;}
    paused=false;
    if(!pending)start(s);
    if(scene){
      if(cue&&!permitted(s,cue))cue=null;
      if(layer.changed(cast(s,map,loadout,soloKit,magic,performance.now(),cue),map))layer.clear();
      due=0;schedule();
    }
    return true;
  }
  function has(a,b){
    return !!scene&&loaded.get(a.id)==='astrid'&&loaded.get(b.id)===(grave(b)?'grave':'guard');
  }
  function attack(s,next,kit){
    if(scope!==sessionKey(s)||!has(next.a,next.b)||!tokens(s.root,next.a,next.b)||!permitted(s,next))return false;
    const beat=next.incoming||next.kind==='parry'||next.kind==='down'?1.30:1.343;
    cue={...next,kit,beat,id:'scene-'+(++number),start:performance.now(),contact:clock.begin(s,next.row),t:0,
      banish:grave(next.b)&&!next.incoming&&next.kind==='down'};
    paused=false;due=0;schedule();
    return true;
  }
  function emerge(s,next){
    if(!permitted(s,next)||!sync(s)||!tokens(s.root,next.b,next.b))return false;
    cue={...next,kit:'solo-grave',id:'scene-'+(++number),start:performance.now(),t:0};
    return true;
  }
  return {stop,hide,sync,attack,emerge,has,configure,get active(){return !!profile&&!failed;},get failed(){return failed;},
    stats:()=>profile?{backend:scene?.name,actors:layer.count(),width,frames,fps:profile.fps,failed}:null};
}
