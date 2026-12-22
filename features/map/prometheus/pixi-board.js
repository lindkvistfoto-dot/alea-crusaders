import {astrid,guard,resolvedPair} from './events.js';
import {sessionKey,modelOf} from './magic-events.js';
import {presets,validMode} from './quality.js';
import {SPEED} from './life.js';
import {tokens} from './layer.js';

const loadScene=options=>import('./pixi-scene.js').then(m=>m.createScene(options));
const available=s=>s?.enabled&&s.motion&&!document.hidden;
const mapOf=s=>s?.root?.querySelector('.combat-board .combat-map-svg');
const facing=(a,b)=>Math.atan2(b.x-a.x,b.y-a.y);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

function spot(map,id,model,visual){
  visual??=map.querySelector('.combat-token-group[data-token-id="'+CSS.escape(String(id))+
    '"]:not(.movement-planning):not(.defeated) [data-icarus="ground"][data-preparing="0"]');
  if(!visual?.isConnected||!map.contains(visual)||visual.closest('[data-prometheus-moving]'))return;
  const {size,x,y}=visual.dataset;
  if(+size>0&&[+x,+y,+size].every(Number.isFinite))return {id,model,visual,x:+x,y:+y,r:+size};
}

// Projection authority stays with the current SVG, including zoom, scrolling
// and letterboxing. Pad for the longest weapon arc, then cap the backing store.
export function viewport(items,profile){
  const r=items[0].r;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const p of items){
    const margin=Math.max(2.2,(p.scale||1)*1.6)*r;
    left=Math.min(left,p.x-margin);right=Math.max(right,p.x+margin);
    top=Math.min(top,p.y-margin);bottom=Math.max(bottom,p.y+margin);
  }
  const width=right-left,height=bottom-top;
  const scale=Math.min(profile.density/r,profile.limit/Math.max(width,height));
  return {r,x:left,y:top,width,height,cx:(left+right)/2,cy:(top+bottom)/2,
    w:Math.max(1,Math.round(width*scale)),h:Math.max(1,Math.round(height*scale))};
}

function permitted(s,cue){
  const old=cue.row;
  if(s.fight.active_actor_id!==old.combatant_id||old.round_number!==s.fight.round_number)return false;
  const row=s.actions.find(r=>r.id===old.id&&r.combat_id===s.fight.id&&r.round_number===old.round_number&&
    r.action_type==='attack'&&r.player_visible===true&&r.combatant_id===old.combatant_id&&
    r.target_combatant_id===old.target_combatant_id&&r.result?.resolution_id===old.result.resolution_id&&
    r.result.weapon_key===old.result.weapon_key);
  const current=row&&resolvedPair(row,s.actors,s.actions);
  return current?.cells===cue.cells&&current.kind===cue.kind&&current.defense===cue.defense;
}

function cast(s,map,loadout,soloKit,magic,now,cue){
  const result=[],hero=s.actors.find(astrid),life={time:now/1000};
  const a=hero&&spot(map,hero.id,'astrid');
  let nearest;
  if(a){
    for(const enemy of s.actors){
      if(!guard(enemy)||enemy.status!=='active')continue;
      const b=spot(map,enemy.id,'guard');
      if(!b)continue;
      const active=cue?.b.id===b.id;
      const kit=active?cue.kit:loadout(hero,enemy);
      if(!kit)continue;
      const pose={kit,life,angle:facing(b,a),kind:active?cue.kind:'miss',
        t:active?cue.t:0,defense:active?cue.defense:null};
      if(active){
        // Close only the small gap between the impact pose and the near
        // edge of the target. Neither token nor its footprint moves.
        const lean=.12*Math.sin(Math.PI*Math.min(1,cue.t/2.7))**2*b.r;
        pose.dx=lean*Math.sin(pose.angle);pose.dy=lean*Math.cos(pose.angle);
      }
      result.push(Object.assign(b,pose));
      if(active||!nearest||nearest.id!==cue?.b.id&&distance(a,b)<distance(a,nearest))nearest=b;
    }
    const kit=nearest?.kit||soloKit?.(hero);
    if(kit)result.push({...a,kit,t:cue?.t||0,life,angle:nearest?facing(a,nearest):0});
  }
  for(const p of magic.idleActors(s,now)){
    const pos=spot(map,p.id,p.model,p.visual);
    if(pos)result.push({...pos,...p});
  }
  return result;
}

// Hide only the artwork represented by an already submitted frame. Leave
// token groups, pointer targets, hex state, fog and team indicators intact.
function projection(magic){
  let layer;
  const saved=new Map();
  function release(visual){
    const {node,opacity,owner}=saved.get(visual);
    node.style.opacity=opacity;
    saved.delete(visual);
    if(owner)magic.share(owner,false);
  }
  function clear(){
    layer?.remove();layer=null;
    for(const visual of saved.keys())release(visual);
  }
  function changed(items,map){
    const ids=new Set(items.map(p=>p.visual));
    return layer&&(layer.parentNode!==map||[...saved.keys()].some(v=>!ids.has(v)));
  }
  function show(items,map,rect,scene){
    if(!items.length)return clear();
    if(changed(items,map))clear();
    if(!layer){
      layer=document.createElementNS('http://www.w3.org/2000/svg','foreignObject');
      layer.setAttribute('aria-hidden','true');
      layer.dataset.prometheusScene=scene.name;
      layer.style.pointerEvents='none';
      layer.append(scene.canvas);
      map.append(layer);
    }
    for(const key of ['x','y','width','height']){
      if(layer.getAttribute(key)!==String(rect[key]))layer.setAttribute(key,rect[key]);
    }
    for(const {visual,owner} of items){
      if(saved.has(visual))continue;
      if(owner)magic.share(owner,true);
      const node=visual.querySelector('[data-face]')||visual;
      saved.set(visual,{node,opacity:node.style.opacity,owner});
      node.style.opacity='0';
    }
  }
  return {clear,show,changed,count:()=>saved.size};
}

export function pixiBoard({view,mode,loadout,soloKit,magic,clock,meter,onFallback,resume,createScene=loadScene}){
  let profile=presets[validMode(mode)].pixi;
  const layer=projection(magic);
  let retry,paused=false,pending,scene,scope,request,timer,failed=false,cue,number=0,frames=0;
  let due=0,width=0,lastPaint;
  const loaded=new Map();
  function cancel(){
    cancelAnimationFrame(request);clearTimeout(timer);request=timer=null;
  }
  function hide(){
    paused=true;cancel();cue=null;due=0;layer.clear();
  }
  function stop(){
    hide();loaded.clear();
    pending?.abort();pending=null;scope=null;
    const old=scene;scene=null;
    try{old?.destroy();}catch{}
  }
  function configure(mode){
    stop();profile=presets[validMode(mode)].pixi;failed=false;
  }
  function fail(){
    stop();failed=true;onFallback?.('pixi');resume();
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
    createScene({profile,backend,signal:operation.signal,lost}).then(next=>{
      if(operation!==pending){next.destroy();return;}
      scene=next;
      if(!paused)schedule();
    }).catch(lost);
  }
  function schedule(delay=0){
    cancel();
    if(delay>18)timer=setTimeout(()=>{request=requestAnimationFrame(tick);},delay-12);
    else request=requestAnimationFrame(tick);
  }
  function tick(now){
    try{
      const s=view(),map=mapOf(s);
      if(!scene||!available(s)||scope!==sessionKey(s)||!map?.isConnected)return stop();
      if(cue&&!permitted(s,cue))cue=null;
      if(cue&&meter.token)meter.tick(cue.id,now);
      if(now+1<due)return schedule(due-now);
      let strike=false;
      if(cue){
        const t=Math.max(0,(now-cue.start)*SPEED/1000);
        const impact=cue.kind==='parry'?1.30:1.343;
        if(t>=3.14)cue=null;
        else{
          cue.t=!cue.struck&&t>=impact&&t<1.78?impact:t;
          strike=!cue.struck&&t>=impact;
        }
      }
      const items=cast(s,map,loadout,soloKit,magic,now,cue);
      if(layer.changed(items,map))layer.clear();
      if(!items.length){
        layer.clear();loaded.clear();cue=null;scene.empty?.();
        return schedule(240);
      }
      if(cue&&(!items.some(p=>p.id===cue.a.id)||!items.some(p=>p.id===cue.b.id))){
        cue=null;layer.clear();return schedule();
      }
      const rect=viewport(items,profile),before=performance.now();
      const ready=scene.draw(items,rect);
      if(!ready){
        if(now-lastPaint>2500)throw Error('GPU timeout');
        return schedule(24);
      }
      loaded.clear();
      for(const p of ready)loaded.set(p.id,p.model);
      layer.show(ready,map,rect,scene);
      if(strike&&loaded.has(cue.a.id)&&loaded.has(cue.b.id)){
        cue.struck=true;clock.contact(cue.contact);
      }
      lastPaint=now;width=rect.w;
      if(ready.length)frames++;
      if(cue&&meter.token){
        const after=performance.now();
        meter.pair(meter.token,cue.id,after,profile.fps,after-before,undefined,undefined,'PixiJS 3D · '+scene.name,width);
      }
      const interval=1000/(cue?profile.fps:12);
      due=due&&now-due<interval?due+interval:now+interval;
      schedule(due-now);
    }catch(error){retry(error);}
  }
  function sync(s){
    if(!profile||failed)return false;
    if(!available(s)||!s.actors.some(c=>astrid(c)||modelOf(c,s.fight.round_number))){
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
  function attack(s,next,kit){
    if(!scene||scope!==sessionKey(s)||next.incoming||next.kind==='down'||!guard(next.b))return false;
    const targets=tokens(s.root,next.a,next.b);
    // renderCombat replaces the SVG just before confirmed(). Require a
    // freshly verified pair of nodes and the last prepared model identities,
    // never DOM identity from the previous SVG.
    if(!targets||loaded.get(next.a.id)!=='astrid'||loaded.get(next.b.id)!=='guard')return false;
    cue={...next,kit,id:'scene-'+(++number),start:performance.now(),contact:clock.begin(s,next.row),t:0};
    paused=false;due=0;schedule();
    return true;
  }
  return {stop,hide,sync,attack,configure,get failed(){return failed;},
    stats:()=>profile?{backend:scene?.name,actors:layer.count(),width,frames,fps:profile.fps,failed}:null};
}
