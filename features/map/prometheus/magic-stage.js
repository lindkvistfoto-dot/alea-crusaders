import {castSpeed,preparedClock,releaseClock,tail} from './fire-cast.js';
import {eldSpell} from '../../combat/eld-path.js';
import {bodyAttack,atContact} from './impact-clock.js';
import {guardTarget} from './guard-take.js';
import {failedParryItem,matchesParry} from './events.js';
import {bearing,present,magicObserver,sessionKey,modelOf,element,fireResult,firePreparation,mageFrame,flameFrame,castingDetail} from './magic-events.js';
import {evalinFrame,evalinObserver,evalinSpan,travelPose} from './evalin-events.js';
import {fireGrade} from '../salamander.js';
import {presets,validMode} from './quality.js';
import {project,unproject} from './pixi-camera.js';
import {nextFrame,selectFrame,webglBudget} from './graphics-budget.js';

const makeWorker=()=>new Worker(new URL('./magic-worker.js',import.meta.url),{type:'module',name:'PROMETHEUS • magi'});
function locate(map,c,planning=false){
  const token=map.querySelector('.combat-token-group[data-token-id="'+CSS.escape(String(c.id))+'"]'+(planning?'':':not(.movement-planning)')+':not(.defeated)');
  const visual=token?.querySelector('[data-icarus]');
  if(!visual||!(+visual.dataset.size>0))return;
  const face=visual.querySelector('[data-face]');
  return {token,visual,face};
}
function sameFire(row,fire){
  const current=fireResult(row);
  return current?.kind===fire.kind&&current.outcome===fire.outcome;
}
function validCue(s,cue){
  if(!cue?.rowId)return true;
  return s.fight.active_actor_id===cue.source&&s.fight.round_number===cue.round&&
    s.actions.some(r=>r.id===cue.rowId&&r.player_visible===true&&r.combatant_id===cue.source&&
      (!cue.fire||r.combat_id===s.fight.id&&(r.result?.cast_round??r.round_number)===cue.round&&sameFire(r,cue.fire))&&
      (!cue.resolution||cue.resolution===r.result?.resolution_id)&&
      (!cue.defending||r.action_type==='attack'&&r.status==='resolved'&&r.combat_id===s.fight.id&&
        r.round_number===cue.round&&r.target_combatant_id===cue.target&&r.result.hit_resolved===true&&
        r.result.awaiting_parry===false&&r.result.parry_decision===cue.decision&&matchesParry(r,s.actions)))&&
    [cue.source,cue.target].every(id=>!id||s.actors.some(c=>c.id===id&&c.visible_to_players===true&&
      !c.state?.in_reserve&&['active','dead'].includes(c.status)));
}
function reference(s,row,target=row.target_combatant_id){
  return {rowId:row.id,source:row.combatant_id,target,round:s.fight.round_number,resolution:row.result?.resolution_id};
}
function planned(s,c,visual){
  return visual.dataset.preparing==='1'&&s.actions.find(row=>
    row.id===visual.dataset.castingId&&row.combat_id===s.fight.id&&row.combatant_id===c.id&&
    row.player_visible===true&&row.status==='planned'&&row.source_data?.casting_spell);
}
function markPalm(p){
  if(!p.fo||!p.palm)return;
  p.fo.dataset.palmX=p.palm[0];p.fo.dataset.palmY=p.palm[1];
}
function detach(p){
  p.marker?.remove();p.marker=null;
  if(p.fo&&p.face)delete p.face.dataset.magicActive;
  p.fo?.remove();p.fo=null;
  for(const [node,opacity] of p.saved||[])node.style.opacity=opacity;
  p.saved=null;
}
function expire(p,s,now){
  // Only walking and gliding borrow the token clock. Keep all other
  // combat cues and the flame's own flicker on their original clocks.
  if(p.cue?.visualClock){
    p.cue.start=now-p.cue.visualClock.elapsed;
    p.cue.end=p.cue.start+p.cue.duration;
  }
  if(p.cue?.flight&&Number.isFinite(p.cue.flight.start)){
    const c=p.cue;
    c.start=c.flight.start+1000*(c.flight.path.release-(releaseClock-preparedClock)/castSpeed);
    c.end=c.fire&&!c.success?c.flight.start+1000*(c.flight.path.release+tail):
      c.flight.start+Math.max(1300,c.flight.path.impact*1000+330);
  }
  if(p.cue&&(now>=p.cue.end||!validCue(s,p.cue)))p.cue=null;
  if(p.cast){
    const action=planned(s,p,p.visual);
    if(action?.id!==p.cast.id||p.cast.kind&&firePreparation(action)!==p.cast.kind){
      p.previous=p.cast;p.cast=null;p.due=0;
    }
  }
}
// Both paths sample the same pose, including Evalin's release and the
// elemental's turn through the waypoints of a movement animation.
function poseAt(p,now){
  const pose=p.model==='evalin'?evalinFrame(now,p.phase,p.cue,p.kit):
    p.model==='fire'?flameFrame(now,p.phase,p.cue):mageFrame(now,p.phase,p.cast,p.cue);
  if(p.cue?.defending){
    pose.attemptedParry=p.cue.attemptedParry;
    pose.armoredHit=p.cue.armoredHit;
  }
  if(p.model==='fire'&&p.cue?.travel){
    const leg=travelPose(p.cue,now);pose.angle=leg.angle;pose.t=leg.progress*4;
  }
  pose.angle??=p.cue?.angle||0;
  return pose;
}
// The projectile lives on the transformed SVG floor. Map a point on the
// displayed 3D hand back through that plane, so the floor's perspective
// transforms the projectile exactly once. Coordinates here are hex radii.
function groundPoint(cam,x,y,z){
  return unproject(cam,...project(cam,x,y,z));
}
function sharedPalm(p,item,rect){
  const {hand,palm}=item.marker||{};
  const {visual}=p,{dataset}=visual;
  if(!palm?.every(Number.isFinite))return;
  const r=+dataset.size,x=+dataset.x,y=+dataset.y,span=r*p.span;
  let [u,v]=palm;
  if(rect?.cam&&hand){
    const c=Math.cos(item.angle),s=Math.sin(item.angle);
    const [hx,hy,hz]=hand;
    const [gx,gy]=groundPoint(rect.cam,
      (item.x+(item.dx||0)-rect.cx)/rect.r+c*hx+s*hz,
      (item.lift||0)+(item.terrainY||0)+hy,
      (item.y+(item.dy||0)-rect.cy)/rect.r+c*hz-s*hx);
    let px=rect.cx+gx*rect.r,py=rect.cy+gy*rect.r;
    // ICARUS and travel may transform the visual independently of the map.
    if(item.moving&&visual.ownerSVGElement){
      const local=visual.getCTM().inverse().multiply(visual.ownerSVGElement.getCTM());
      const point=new DOMPoint(px,py).matrixTransform(local);
      px=point.x;py=point.y;
    }
    u=.5+(px-x)/span;v=.5+(py-y)/span;
  }
  if(![x,y,u,v].every(Number.isFinite))return;
  if(!p.marker){
    const marker=document.createElementNS('http://www.w3.org/2000/svg','rect');
    marker.dataset.prometheusMagic=p.model;
    marker.setAttribute('aria-hidden','true');
    marker.style.cssText='display:none;pointer-events:none';
    marker.setAttribute('x',x-span/2);marker.setAttribute('y',y-span/2);
    marker.setAttribute('width',span);marker.setAttribute('height',span);
    visual.append(marker);p.marker=marker;
  }
  p.marker.dataset.palmX=u;p.marker.dataset.palmY=v;
}
// Insert alongside the artwork, inside ICARUS. The map retains its own
// transforms, hover target, cast sigil, team outline and hit area.
function attach(p){
  if(p.shared||p.fo?.isConnected||!p.canvas||!p.visual.isConnected)return;
  const {face,visual}=p,parent=face?.parentNode||visual;
  const fo=document.createElementNS('http://www.w3.org/2000/svg','foreignObject');
  const span=+visual.dataset.size*p.span;
  fo.setAttribute('x',(face?0:+visual.dataset.x)-span/2);
  fo.setAttribute('y',(face?0:+visual.dataset.y)-span/2);
  fo.setAttribute('width',span);fo.setAttribute('height',span);
  fo.setAttribute('aria-hidden','true');fo.dataset.prometheusMagic=p.model;
  fo.style.pointerEvents='none';
  fo.append(p.canvas);
  p.saved=(face?[face]:[...parent.children]).map(el=>[el,el.style.opacity]);
  parent.append(fo);p.fo=fo;markPalm(p);
  if(face)face.dataset.magicActive=p.model;
  for(const [node] of p.saved)node.style.opacity='0';
}
function paint(p,image){
  if(!p.canvas){
    p.canvas=document.createElement('canvas');
    p.canvas.style.cssText='width:100%;height:100%;display:block;pointer-events:none';
    p.ctx=p.canvas.getContext('2d',{alpha:true});
  }
  if(p.canvas.width!==image.width||p.canvas.height!==image.height)p.canvas.width=p.canvas.height=image.width;
  p.ctx.clearRect(0,0,image.width,image.height);
  p.ctx.drawImage(image,0,0);attach(p);
}
export function magicStage({view,mode,clock,meter,onLevel,onFallback,duel,workerFactory=makeWorker}){
  let preset=validMode(mode),worker,timer,deadline,busy,watchers,scope,serial=0,observe=magicObserver();
  let observeEvalin=evalinObserver();
  let budget=webglBudget(preset),frames=0,failed=false;
  let shared=!!presets[preset].pixi;
  const actors=new Map();
  // Observe the board tokens, not the transparent overscan of the effects.
  // Culling only affects idle frames. Contact and movement keep their clock.
  let visibility;
  const observed=new WeakMap();
  function track(p,token){
    if(shared||!presets[preset].idle||typeof IntersectionObserver!=='function')return;
    if(p.token)untrack(p);
    visibility??=new IntersectionObserver(entries=>{
      for(const entry of entries){
        const actor=observed.get(entry.target);
        if(!actor)continue;
        if(!actor.inView&&entry.isIntersecting&&!actor.cue&&!actor.cast)actor.due=0;
        actor.inView=entry.isIntersecting;
      }
      schedule();
    });
    p.inView=false;
    observed.set(token,p);
    visibility.observe(token);
  }
  function untrack(p){
    if(p.token&&visibility){
      visibility.unobserve(p.token);
      observed.delete(p.token);
    }
  }
  function clear(keepWatch=false){
    clearTimeout(timer);clearTimeout(deadline);
    for(const p of actors.values()){untrack(p);detach(p);}
    visibility?.disconnect();visibility=null;
    actors.clear();
    if(!keepWatch){watchers?.abort();watchers=null;}
    worker?.terminate();worker=busy=null;
  }
  function stop(){clear();scope=null;observe=magicObserver();observeEvalin=evalinObserver();}
  function fallback(reason='error'){
    if(failed)return;
    failed=true;
    clear();onLevel?.(0);onFallback?.(reason);
  }
  function configure(m){
    stop();preset=validMode(m);budget=webglBudget(preset);frames=0;failed=false;
    shared=!!presets[preset].pixi;
  }
  const safe=fn=>(...args)=>{try{return fn(...args);}catch{fallback();}};
  function schedule(delay=0){
    clearTimeout(timer);
    if(worker&&!busy&&actors.size)timer=setTimeout(tick,delay);
  }
  function start(){
    if(shared||worker)return;
    const w=worker=workerFactory();
    watchers?.abort();watchers=new AbortController();
    const update=()=>sync(false);
    document.addEventListener('visibilitychange',update,{signal:watchers.signal});
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change',update,{signal:watchers.signal});
    w.onerror=()=>{if(w===worker)fallback();};
    w.onmessage=safe(({data})=>{
      const {image}=data;
      try{
        if(w!==worker||!busy||busy.serial!==data.serial)return;
        clearTimeout(deadline);
        const {p,start,kit,cue,cast,contact,measure,fps}=busy;busy=null;
        if(data.failed||!image)return fallback();
        const s=view();
        if(!s?.enabled||!s.motion||scope!==sessionKey(s))return clear(!!s?.root);
        if(!p.shared&&actors.get(p.id)===p&&kit===p.kit&&cue===p.cue&&cast===p.cast&&
           (!cast||planned(s,p,p.visual))&&validCue(s,cue)&&p.visual.isConnected&&p.token.isConnected&&
           (p.model!=='fire'||s.visibleFire?.(p.id))&&
           modelOf(s.actors.find(c=>c.id===p.id),s.fight.round_number)===p.model){
          if(data.palm?.every(Number.isFinite))p.palm=data.palm;
          paint(p,image);markPalm(p);frames++;
          if(contact)clock?.contact(cue.contact);
          const now=performance.now(),elapsed=now-start;
          const clip=cue||cast;
          const interval=clip&&clip===p.lastClip?now-p.painted:0;
          p.lastClip=clip;p.painted=now;
          if(measure&&!document.hidden){
            meter.webgl(measure,data.ms,elapsed,data.timing,p.lastMeasure===measure?interval:0,fps);
          }
          p.lastMeasure=measure;
          // Ignore each model's first load, and gaps across different clips.
          if(p.warm&&!document.hidden){
            p.cost=elapsed;
            const previous=budget.level;
            budget.sample({model:p.model,now,work:data.ms,elapsed,interval,fps});
            if(budget.level<0)return fallback('slow');
            if(previous!==budget.level)onLevel?.(budget.level);
          }
          p.warm=true;
        }
        schedule();
      }finally{image?.close();}
    });
  }
  const tick=safe(()=>{
    if(!worker||busy||!actors.size)return;
    const s=view();
    if(!s?.enabled||!s.motion||scope!==sessionKey(s))return clear(!!s?.root);
    const now=performance.now();
    for(const p of actors.values()){
      if(!p.visual.isConnected||!p.token.isConnected||
         (p.model==='fire'&&!s.visibleFire?.(p.id))||
         modelOf(s.actors.find(c=>c.id===p.id),s.fight.round_number)!==p.model)return sync(false);
      expire(p,s,now);
      if(!p.cue&&!p.cast&&!presets[preset].idle)detach(p);
    }
    const {chosen:p,count,visible,background}=selectFrame(actors.values(),now,duel?.(),presets[preset].idle);
    if(!p)return;
    if(p.due>now+2)return schedule(p.due-now);
    if(!background){
      const previous=budget.level;
      budget.recover(now);
      if(previous!==budget.level)onLevel?.(budget.level);
    }
    // Reserve detail for the active poses rather than counting spectators.
    const active=!!p.cue,level=budget.level;
    const reduce=active||p.cast?count>2:background||visible>2;
    const tier=reduce?Math.max(0,level-1):level;
    // The throwing arc uses a larger transparent span. Keep the same pixels per hex.
    const detail=!active&&p.cast?castingDetail(level,p.visual.ownerDocument?.documentElement?.dataset.hexLevel,count):null;
    const width=detail?detail.width:p.model==='evalin'?(active?[176,336,496]:[128,256,344])[tier]:
      (active?[144,256,368]:[128,192,256])[tier];
    const pose=poseAt(p,now);
    const idleRate=background?4:30;
    const fps=detail?detail.fps:active?Math.min([12,20,30][tier],60/count):
      Math.min([6,9,12][tier],idleRate/visible);
    p.due=nextFrame(p.due,now,fps);
    const measure=meter?.token&&(active||p.cast)&&!document.hidden?meter.token:0;
    busy={p,fps,kit:p.kit,cue:p.cue,cast:p.cast,contact:p.cue?.contact&&atContact(p.model,pose),start:now,serial:++serial,measure};
    worker.postMessage({serial,model:p.model,width,...pose,measure});
    deadline=setTimeout(()=>fallback('slow'),p.warm?1200:10000);
  });
  const sync=safe((confirmed=false)=>{
    if(preset==='flat'||failed)return;
    const s=view();
    if(!s)return stop();
    const key=sessionKey(s);
    if(scope!==key){clear();scope=key;}
    const magic=confirmed?observe(s):null,duck=confirmed?observeEvalin(s):null;
    const map=(s.enabled||shared&&s.planning)&&s.motion&&s.root?.querySelector('.combat-board .combat-map-svg');
    if(!map)return clear(!!s.root);
    const now=performance.now(),keep=new Set();
    for(const c of s.actors){
      const model=modelOf(c,s.fight.round_number);
      if(!model)continue;
      const kit=model==='evalin'?s.evalinKit?.(c):null;
      if(model==='evalin'&&!kit)continue;
      const event=model==='evalin'?duck:magic;
      const nodes=locate(map,c,shared);
      if(!nodes)continue;
      // Only a player-projected pose with a visible light may be replaced.
      if(model==='fire'&&(!s.visibleFire?.(c.id)||
        !nodes.face?.querySelector('[data-fire-size] > [data-summon-pose]')))continue;
      const {visual}=nodes,action=model==='lyra'&&planned(s,c,visual);
      let p=actors.get(c.id);
      if(p&&p.model!==model){untrack(p);detach(p);p=null;}
      if(!p){
        p={id:c.id,model,span:3.1,phase:actors.size*1.73,due:0};
        actors.set(c.id,p);
      }
      keep.add(c.id);
      if(kit&&(p.kit?.key!==kit.key||p.kit?.armed!==kit.armed||p.kit?.mirror!==kit.mirror)){
        detach(p);p.kit=kit;p.cue=null;p.warm=false;p.due=0;p.span=evalinSpan;
      }
      if(model==='fire'){
        const span=3.12*fireGrade(c.state.summon_template_key,c.state.effect_grade).scale;
        if(p.span!==span){detach(p);p.span=span;}
      }
      if(p.token!==nodes.token)track(p,nodes.token);
      if(p.visual!==visual||p.face!==nodes.face||p.token!==nodes.token){
        detach(p);Object.assign(p,nodes);
        if(!shared&&p.warm&&(presets[preset].idle||p.cast||p.cue))attach(p);
      }
      if(!validCue(s,p.cue)||p.round!==s.fight.round_number||p.turn!==s.fight.active_actor_id||
         !p.cue?.travel&&(p.q!==c.q||p.r!==c.r))p.cue=null;
      Object.assign(p,{round:s.fight.round_number,turn:s.fight.active_actor_id,q:c.q,r:c.r});
      if(action&&p.spellId!==action.id){
        const same=p.cast?.id===action.id;
        const start=Number(visual.dataset.sigilStart??(same?p.cast.start:now));
        const ready=visual.dataset.castingReady==='1'?Number(visual.dataset.sigilReady??(same&&p.cast.ready!=null?p.cast.ready:now)):null;
        const kind=shared?firePreparation(action):undefined;
        if(!same||start!==p.cast.start||ready!==p.cast.ready||kind!==p.cast.kind){
          p.cast={start,ready,id:action.id,clip:kind?'fire':element(action.source_data.spell_name),kind};
          p.due=0;
        }
      }else if(p.cast){
        p.previous=p.cast;p.cast=null;p.due=0;
      }
      const attacking=event?.row.action_type==='attack'&&event.row.combatant_id===c.id;
      if(event?.actor.id===c.id&&event.id!==p.spellId&&(!attacking||!clock||clock.allows(event.row))){
        // A fallback defender must not play an independent block after
        // the shared strike has lost its public reaction. The observers'
        // legacy light-reaction codes also include armour taking a blow.
        const defending=event.row.action_type==='attack'&&event.row.target_combatant_id===c.id;
        const r=event.row.result;
        const armoredHit=defending&&r.damage?.net_damage===0;
        const fire=model==='lyra'?fireResult(event.row):undefined;
        const prepared=p.previous?.id===event.id&&now-p.previous.start>1500;
        const clip=fire?'fire':armoredHit?(model==='evalin'?'hit':5):event.clip;
        const duration=model==='evalin'?(typeof clip==='number'?1560:970):
          model==='fire'?(clip===5?1240:1480):fire&&!event.success?
          1000*((releaseClock-(prepared?preparedClock:0))/castSpeed+tail):2350;
        p.cue={...reference(s,event.row),clip,angle:event.angle,success:event.success,
          defending,armoredHit,decision:r.parry_decision,
          attemptedParry:defending&&r.attack_mode==='melee'&&!!failedParryItem(r),
          contact:attacking?clock?.begin(s,event.row):null,
          prepared,fire,start:now,end:now+duration};
        p.due=0;
      }
      if(confirmed)p.previous=null;
      if(!presets[preset].idle&&!p.cast&&!p.cue)detach(p);
    }
    for(const [id,p] of actors)if(!keep.has(id)){untrack(p);detach(p);actors.delete(id);}
    if(!actors.size)return clear();
    if(!shared&&!worker&&[...actors.values()].some(p=>presets[preset].idle||p.cue||p.cast))start();
    if(worker)schedule();
  });
  // Pixi owns the projectile clock, including first-use shader loading.
  // Align Lyra’s prepared pose with its release, once for all targets.
  const eld=safe((id,target,actionId,kind,now,release,flight)=>{
    const p=actors.get(id),s=view();
    if(!p||(!p.warm&&!shared)||p.model!=='lyra'||failed||!s?.enabled||!s.motion||!p.visual.isConnected||
       id!==s.fight.active_actor_id||!Number.isFinite(release)||scope!==sessionKey(s))return;
    const a=s.actors.find(c=>c.id===id),b=s.actors.find(c=>c.id===target);
    if(!present(a)||!(present(b)||b?.status==='dead'&&b.visible_to_players===true&&!b.state?.in_reserve))return;
    const rows=s.actions.filter(r=>r.id&&r.combat_id===s.fight.id&&r.combatant_id===id&&r.player_visible===true&&
      r.action_type==='spell'&&r.slot_key==='primary'&&eldSpell(r.source_data)&&
      (actionId?r.id===actionId:r.status==='resolved'&&!r.result?.awaiting_antimagic&&
       (r.result?.cast_round??r.round_number)===s.fight.round_number));
    if(rows.length!==1||p.spellId===rows[0].id)return;
    const row=rows[0];
    const fire=fireResult(row);
    if(kind==='fail'&&(!fire||fire.outcome==='perfect'))return;
    if(fire&&kind!=='fail'&&fire.outcome!=='perfect')return;
    p.spellId=row.id;p.cast=null;
    p.cue={...reference(s,row,target),clip:'fire',fire,flight,prepared:true,success:kind!=='fail',angle:bearing(a,b),
      start:now+1000*(release-(releaseClock-preparedClock)/castSpeed),end:now+1300};
    p.due=0;start();schedule();
  });
  const flame=safe((id,clip,startAt,duration,angle=0)=>{
    const p=actors.get(id);
    if(!p||p.model!=='fire'||failed||!view()?.enabled||!p.visual.isConnected||
      ![2,6,7].includes(clip)||!(duration>0)||startAt+duration<=performance.now())return;
    if(p.lastCue===startAt)return;
    p.lastCue=startAt;
    p.cue={clip,angle,start:startAt,end:startAt+duration};
    p.due=0;start();schedule();
  });
  const travel=safe((id,at,duration,points,times,quick,visualClock)=>{
    const s=view();
    if(failed||!(s?.enabled||shared&&s?.planning)||!s.motion||
       !(duration>0)||points.length<2||(visualClock?.elapsed??(performance.now()-at))>=duration)return;
    // A stationary anchor while waiting for a shared route is not a walk.
    if(points.length===2&&points[0][0]===points[1][0]&&points[0][1]===points[1][1])return;
    // A replacement token can receive the remaining route before the
    // post-render callback. Reconnect its pose without replaying actions.
    if(shared&&actors.has(id)&&!actors.get(id).visual.isConnected)sync();
    const p=actors.get(id);
    if(!p?.visual.isConnected||p.model!=='fire'&&p.model!=='evalin')return;
    const angles=points.slice(1).map(([x,y],i)=>Math.atan2(x-points[i][0],y-points[i][1]));
    const cue=p.cue={clip:p.model==='fire'?2:'walk',travel:true,angles,times:times?.slice(),quick,start:at,end:at+duration,
      visualClock,duration};
    p.due=0;start();schedule();
    return safe(()=>{
      if(p.cue!==cue)return;
      p.cue=null;p.due=0;
      if(!presets[preset].idle)detach(p);
      schedule();
    });
  });
  function handles(a,b,name,mode,guardReady=false){
    if(guardReady&&shared&&!failed){
      const s=view(),target=actors.get(b?.id);
      if(s?.enabled&&!s.planning&&target?.warm&&target.shared&&target.visual.isConnected&&
         guardTarget(s,a,b,name,mode)===target.model){
        const map=s.root?.querySelector('.combat-board .combat-map-svg');
        const from=map&&locate(map,a)?.visual;
        const visible=(id,visual)=>!!visual?.isConnected&&(!s.cameraVisible||
          s.cameraVisible({id,visual,x:+visual.dataset.x,y:+visual.dataset.y}));
        return visible(a.id,from)&&visible(b.id,target.visual);
      }
    }
    const p=actors.get(a.id);
    // Keep Pixi/standard motion if the first frame is still loading.
    return !!p?.warm&&!failed&&p.visual.isConnected&&p.token.isConnected&&bodyAttack(a,b,name,mode,p.kit);
  }
  // Keep the action observers and clocks on a renderer change. Starting a
  // worker is only necessary when leaving the shared scene, never while it
  // compiles a first frame or a new actor's shaders.
  const useShared=safe(enabled=>{
    const next=!!(enabled&&presets[preset].pixi);
    if(shared===next||failed)return;
    shared=next;
    clearTimeout(timer);clearTimeout(deadline);
    worker?.terminate();worker=busy=null;
    watchers?.abort();watchers=null;
    for(const p of actors.values()){
      untrack(p);detach(p);
      p.shared=false;p.warm=false;p.due=0;
      p.lastClip=p.lastMeasure=undefined;
      if(!shared)track(p,p.token);
    }
    if(actors.size)sync(false);
  });
  // The scene submits all live poses together. A cold actor can be loaded
  // immediately, but the SVG stays visible until its own first submission.
  function idleActors(s,now){
    if(!shared||failed||!(s?.enabled||s?.planning)||!s.motion||scope!==sessionKey(s))return [];
    const result=[];
    for(const p of actors.values()){
      if(!p.visual.isConnected||!p.token.isConnected)continue;
      const actor=s.actors.find(c=>c.id===p.id);
      if(modelOf(actor,s.fight.round_number)!==p.model)continue;
      if(p.model==='fire'&&(!s.visibleFire?.(p.id)||
         !p.face?.querySelector('[data-fire-size] > [data-summon-pose]')))continue;
      expire(p,s,now);
      const data=poseAt(p,now);
      if(p.model==='evalin')data.source_type=actor.source_type;
      result.push({owner:p,id:p.id,model:p.model,visual:p.visual,data,angle:data.angle,
        scale:p.model==='fire'?p.span/3.12:1,active:!!(p.cast||p.cue),cue:p.cue});
    }
    return result;
  }
  function share(p,yes){
    if(!shared||actors.get(p.id)!==p||!!p.shared===yes)return;
    detach(p);
    p.shared=yes;
    p.warm=yes;
  }
  function painted(item,rect){
    const {owner:p,cue}=item;
    if(!shared||!p?.shared||actors.get(p.id)!==p||p.visual!==item.visual||!p.visual.isConnected)return;
    frames++;
    if(p.model==='lyra')sharedPalm(p,item,rect);
    if(cue?.contact&&cue===p.cue&&atContact(p.model,item.data)){
      const contact=cue.contact;
      cue.contact=null;
      clock?.contact(contact);
    }
  }
  return {stop,sync,configure,eld,flame,travel,handles,useShared,idleActors,share,painted,
    stats:()=>({frames,level:failed?-1:budget.level,changes:budget.changes,failed})};
}
