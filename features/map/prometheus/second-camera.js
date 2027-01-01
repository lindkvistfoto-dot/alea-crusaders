import {figurePicking} from './figure-picking.js';
import {nextModel} from './lens-warmup.js';
import {nextPair,pairStep} from './pair-clock.js';
import {coinPose,IMPACT,END} from './coin.js';
import {framing} from './pixi-camera.js';
import {presets} from './quality.js';
import {secondLens} from './second-lens.js';
import {secondImpact} from './second-impact.js';
import {secondDirection} from './second-direction.js';
import {secondPoses} from './second-poses.js';
import {injuryReel,injuryLens} from './second-injury.js';
import {secondCast} from './second-cast.js';
import {secondPlace} from './second-place.js';

// Use the board's already filtered poses and clock. No second encounter
// subscription, action replay or animation loop. The lens has its own rig.
const base={...presets.base3d.pixi,limit:768,camera2:true};
const realism={...presets.real3d.pixi,limit:768,camera2:true};
// Preserve the compact target as a safe fallback. The hardware lens
// sizes large feeds by pixel area, independently of board quality.
const largeRealism={...presets.real3d.pixi,camera2:true,viewportPixels:1024*1024};
const max={...presets.max3d.pixi,camera2:true};
const selectedProfile=(s,section)=>s.camera2Mode==='base3d'?base:section.dataset.cameraMax==='true'?max:realism;
const open=options=>import('./pixi-scene.js').then(m=>m.createScene(options));
const permitted=(p,s)=>s.cameraVisible(p)&&(p.model!=='fire'||
  (p.fallingCompanion?s.visibleFallenFire?.(p.id):!s.visibleFire||s.visibleFire(p.id)));

// Only the confirmed victim becomes a seal. The rig stops being drawn at
// contact, while the map still owns its token and its discovery permissions.
const landed=(p,s)=>p.target&&p.kind==='down'&&p.t>=IMPACT&&p.t<END&&!!s.defeatedImage;

export function cameraSubjects(items,s,cue,intent=s.cinema){
  const actor=cue?.solo?cue.source||cue.victim:cue?.row?.combatant_id||s.fight.active_actor_id;
  const find=id=>items.find(p=>p.id===id&&(p.shown||
    cue?.kind==='down'&&cue.victim===id&&landed(p,s))&&permitted(p,s));
  const a=find(actor);
  if(a?.data?.failure)return [a];
  if(!a)return cue?.solo?[find(cue.victim)].filter(Boolean):[];
  // An old selection should not leave the walking subject on one side
  // of a wide shot. Confirmed attacks still take priority.
  const choice=intent?.actor===actor?intent.target:s.focus;
  const target=cue?.row?.target_combatant_id||cue?.victim||a.cue?.target||
    (!(a.travel||a.cue?.travel)&&choice);
  const b=target&&find(target);
  return b&&b!==a?[a,b]:[a];
}

export function secondCamera(create=open,meter){
  const picking=figurePicking();
  let requested;
  function requestFocus(id,at){
    requested={id,at,token:meter?.token};
    due=period=0;
  }
  let profile=realism,maxFailed=false,warmed=false;
  let pending,scene,retryAt=0,due=0,last,host,lastView,action,caption;
  const lens=secondLens(),preference=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const direction=secondDirection(),poses=secondPoses(),injury=injuryReel(),impact=secondImpact();
  let spoken;
  let waiting,waitingRound,waitingFight;
  let pictured,source,pressure=0,limited=false,restoreAt=0;
  let previous,quietUntil=0,period=0,lastYaw,lastPitch;
  const pair={},levels=new Map();
  let forecastAt=0,settle=0,directed=false;
  // The feed has no border or padding. Let the browser supply its size
  // after layout instead of forcing it after each map/marker write.
  let resize,width,height,intersection,offscreen=false;
  function observe(feed){
    if(typeof globalThis.IntersectionObserver==='function'){
      intersection??=new IntersectionObserver(entries=>{
        for(const entry of entries)if(entry.target===host)offscreen=entry.isIntersecting===false;
      });
      intersection.observe?.(feed);
    }
    if(!globalThis.ResizeObserver)return;
    resize??=new ResizeObserver(entries=>{
      for(const entry of entries)if(entry.target===host){
        width=Math.round(entry.contentRect.width);
        height=Math.round(entry.contentRect.height);
      }
    });
    resize.observe(feed);
  }
  // Temporary clipping and zero-size layout passes must not throw away
  // the renderer and all its decoded rigs. Detach the old picture so it
  // can never flash on resume before a newly authorised frame is ready.
  function sleep(){
    picking.clear();
    impact.reset();
    if(pictured){
      scene?.canvas.remove();
      pictured=source=undefined;
      meter?.secondBreak?.();
    }
    due=period=0;
    pair.at=undefined;
  }
  function clear(separate=true,keepTake=false){
    picking.clear();
    // Rebuilding the HTML feed alone does not end this authorised strike.
    if(separate)impact.reset();
    if(!keepTake){direction.reset();poses.reset();injury.reset();waiting=null;}
    resize?.disconnect();width=height=undefined;
    intersection?.disconnect?.();offscreen=false;
    scene?.canvas.remove();
    if(host){
      const section=host.closest?.('#combatArtViewer');
      section?.resetCameraLabel?.();
      section?.cameraLoading?.(false);
    }
    settle=forecastAt=0;
    last=null;host=null;spoken=null;due=period=0;
    pair.at=undefined;
    pictured=source=undefined;
    if(separate){directed=false;levels.clear();meter?.secondBreak?.();lens.reset();pressure=0;limited=false;restoreAt=0;}
  }
  function release(){
    const op=pending;pending=null;
    op?.abort();
    const old=scene;scene=null;retryAt=0;warmed=false;
    try{old?.destroy();}catch{}
  }
  function stop(){
    requested=null;clear();action=previous=lastYaw=lastPitch=undefined;quietUntil=0;
    maxFailed=false;
    release();
  }
  function fail(now){
    stop();
    if(profile===max)maxFailed=true;
    else retryAt=now+3000;
  }
  function start(backend,models,initial){
    const op=pending=new AbortController();
    function lost(){
      if(pending!==op)return;
      if(backend==='webgpu'){stop();start('webgl');}
      else fail(performance.now());
    }
    create({profile,backend,signal:op.signal,waitForAll:true,lost,getTextureMark:()=>meter?.activeTextureMark}).then(value=>{
      if(pending!==op){value.destroy();return;}
      scene=value;
      scene.canvas.setAttribute('role','img');
      if(initial)scene.villageReady?.(initial.room?.(),initial.scenery);
      if(models&&scene.warmModel)for(const model of models)scene.warmModel(model);
      if(initial)try{scene.warmBackdrop?.(initial.cameraTheme||'field');}catch{/* The live shot prepares it too. */}
    }).catch(lost);
  }
  // The opening warm-up is detached. Only the active actor and a
  // selected, visible partner may start a full-resolution lens load.
  function warm(s,items){
    if(pending||retryAt||s.planning||preference?.matches||!s.cameraVisible)return;
    const section=s.root?.querySelector?.('#combatArtViewer');
    if(section?.dataset?.view!=='camera'||section.dataset.battleId!==String(s.fight.id))return;
    const feed=section.querySelector('.combat-camera-feed');
    if(!feed?.clientWidth||!feed.clientHeight||feed.hidden||feed.isConnected===false)return;
    const actor=s.fight.active_actor_id;
    const subjects=items.filter(p=>(p.id===actor||p.id===s.focus)&&permitted(p,s));
    if(!subjects.some(p=>p.id===actor))return;
    profile=selectedProfile(s,section);
    start('webgpu',new Set(subjects.map(p=>p.model)),s);
  }
  // A busy map can skip the next draw. A revoked view must not wait for it.
  function recheck(s,items,room){
    if(!host||!pictured)return;
    try{
      // Include bodies and light sources at the edge of the frame. A stale
      // wall or open door cannot survive a visibility change either.
      if(source!==room){clear();return;}
      for(const id of pictured){
        const item=items.find(p=>p.id===id);
        if(!item){clear(true,direction.handedOff(id,s.fight));return;}
        if((item.shown===false&&!landed(item,s))||!permitted(item,s)){clear();return;}
      }
    }catch{clear();}
  }
  // Readiness is local to this lens. It must never hold back the map.
  function canPair(s,now){
    if(pair.at==null||now<pair.at||now-pair.at>100||now+1<due||!pictured||!scene?.canDraw||
       offscreen||!host||host.hidden||host.isConnected===false||width===0||height===0||
       scene.canvas.parentNode!==host||preference?.matches||s.motion===false||s.planning||
       s.fight?.active_actor_id!==pair.actor||s.focus!==pair.focus||s.fight?.round_number!==pair.round||
       s.cinema!==pair.intent)return true;
    try{
      const section=s.root?.querySelector?.('#combatArtViewer');
      if(section?.dataset?.view!=='camera'||section.dataset.battleId!==String(s.fight.id)||
         selectedProfile(s,section)!==profile||section.querySelector('.combat-camera-feed')!==host)return true;
      return scene.canDraw();
    }catch{return true;}
  }
  function blockedSlot(now){
    pressure=Math.min(6,pressure+1);
    if(pressure>=3){limited=true;restoreAt=now+250;}
  }
  function update(s,items,cue,now,recovering=false,hardware=false,room,map60=true,independent=false){
    try{
      // The board owns the clock. A missed map frame can trim extras
      // but does not cost the close-up another frame on recovery.
      if(independent&&!cue&&!items.some(p=>p.target)&&!canPair(s,now)){meter?.secondBusy?.();return;}
      // At 75 Hz, alternating 13 and 27 ms pulses are a healthy 60 Hz
      // schedule. A deliberately omitted map pulse is not GPU pressure.
      const paced=period===pairStep&&now-previous<=2*pairStep+1&&now-due<pairStep;
      const late=(recovering&&!independent)||!paced&&now-previous>22;
      const rotating=previous!=null&&(s.yaw!==lastYaw||s.pitch!==lastPitch);
      lastYaw=s.yaw;lastPitch=s.pitch;
      if(late)quietUntil=now+350;
      previous=now;
      const section=s.root?.querySelector?.('#combatArtViewer');
      if(!section?.dataset?.view||section.dataset.battleId!==String(s.fight.id)){
        if(host)clear();
        return;
      }
      if(maxFailed){
        section.dataset.cameraMax='false';
        section.cameraMaxFailed?.();
        maxFailed=false;
      }
      // Only the isolated rotation trial opts into the light close-up.
      const selected=selectedProfile(s,section);
      if(profile!==selected){
        // Change just this renderer. Preserve the current take, tab choice
        // and action clock, including a cut in the middle of an attack.
        if(pending){clear(true,true);release();}
        profile=selected;retryAt=0;
      }
      if(now<retryAt)return;
      // A fresh attack takes precedence once. A manual tab click later in
      // the same animation must still work.
      const current=cue?.row?.id||(cue?.solo?cue.id:items.find(p=>p.id===s.fight.active_actor_id)?.cue?.rowId);
      if(current&&current!==action)section.selectView?.('camera');
      action=current;
      const view=section.dataset.view;
      const inspect=view==='hit'&&section.dataset.zone&&section.dataset.victim;
      if(view!=='camera'&&!inspect){
        if(host)clear();
        return;
      }
      const feed=section.querySelector('.combat-camera-feed');
      const reduced=!!preference?.matches||s.motion===false;
      const canWait=!cue&&!inspect&&!s.planning&&!reduced&&!items.some(p=>p.cue?.rowId&&p.cue.source===s.fight.active_actor_id);
      let intent=canWait?s.cinema:null;
      // KP and the action can arrive before hydration completes. Keep the
      // previous question only while the board holds that same visible token.
      if(canWait&&!intent&&waiting?.target&&waiting.actor===s.fight.active_actor_id&&
          waitingRound===s.fight.round_number&&waitingFight===s.fight.id&&
          items.some(p=>p.held&&p.id===waiting.target))intent=waiting;
      const skipHit=inspect||reduced||s.planning||!!intent;
      const tail=injury.continuation(s,items,cue,now,skipHit);
      const subjects=inspect?items.filter(p=>p.id===inspect&&p.shown&&permitted(p,s)):
        cameraSubjects(items,s,cue,intent||tail);
      if(!subjects.length||!feed){
        if(host)clear();
        section.cameraWaiting?.(!subjects.length);
        return;
      }
      section.cameraWaiting?.(false);
      recheck(s,items,room);
      const key=subjects.length===1?String(subjects[0].id):subjects[0].id+'/'+subjects[1].id;
      if(last!==key||host!==feed||lastView!==view){
        clear(last!==key||lastView!==view,true);
        last=key;host=feed;lastView=view;settle=now+250;
        observe(feed);
        const names=subjects.map(p=>s.actors.find(a=>a.id===p.id)?.name_snapshot||'Kombatant');
        caption=names.join(' · ');
      }
      if(offscreen||feed.hidden||width===0||height===0)return sleep();
      const point=impact.frame(s,subjects,cue,room,now,!!inspect||reduced||s.planning);
      const shot=direction.read(s,subjects,intent,cue,now,!!inspect||reduced);
      const wound=injury.frame(s,subjects,cue,now,tail,skipHit);
      waiting=shot?.wait?intent:null;
      waitingRound=s.fight.round_number;waitingFight=s.fight.id;
      const actionMotion=!!(wound||shot?.motion||inspect||cue||
        subjects.some(p=>p.moving||p.active||p.cue||p.travel||p.data?.walk||p.data?.failure));
      // Include the last directed pose and every interpolated lens frame
      // in both cadence and timing. A stopped body need not mean a cut.
      const lensMoving=!actionMotion&&!reduced&&((directed&&!!shot)||lens.settling(subjects));
      const motion=actionMotion||lensMoving;
      // A late browser pulse alone says nothing about the cost of the
      // visible cast. Require repeated unavailable slots. Decay on clean
      // draws, not on idle polls that never submitted a picture.
      if(recovering&&!independent)blockedSlot(now);
      else if(!pressure&&now>=restoreAt)limited=false;
      const fast=hardware&&map60&&profile.fps>=60&&!reduced&&scene?.name==='WebGPU'&&!scene.software;
      const rate=!motion?15:fast?60:30;
      if(rate!==60)pair.at=undefined;
      const interval=1000/rate;
      // A new motion must not inherit the rest pose's remaining delay.
      const contact=!!point||shot?.phase==='strike'&&subjects[1]?.t===subjects[1]?.beat;
      if(!contact&&interval>=period&&now+1<due)return;
      if(!contact&&recovering&&!fast&&scene?.canvas.parentNode===feed){meter?.secondYield?.();return;}
      // On a 75 Hz display the next pulse can be 10 ms after a 60 Hz
      // deadline. Keep that phase unless the board stalled or we lost
      // a whole period. Never submit twice on the same board pulse.
      const steady=!contact&&interval===period;
      due=rate===60&&steady?nextPair(now,due):
        (!contact&&!late&&interval===period&&now-due<interval?due:now)+interval;
      period=interval;
      const w=width??feed.clientWidth,h=height??feed.clientHeight;
      if(!w||!h)return sleep();
      meter?.secondDue?.(now,motion,rate,independent);
      if(meter?.token&&pictured&&scene?.canvas.parentNode!==feed)meter.secondDetached?.();
      if(!pending)start('webgpu',new Set(subjects.map(p=>p.model)),s);
      if(!scene)return;
      if(scene.villageReady?.(room,s.scenery)===false){
        if(!pictured)section.cameraLoading?.(true);
        return;
      }
      // Both WebGPU slots are available to all actions, including a held
      // spell. Do not extrapolate secondary queue load from the map's gap.
      if(scene.canDraw&&!scene.canDraw()){
        blockedSlot(now);quietUntil=now+250;meter?.secondBusy?.();return;
      }
      const sample=meter?.secondSample?.(now,motion,rate);
      if(independent&&sample)sample.independent=true;
      // The secondary renderer writes contact/marker data only to its copies.
      const actors=subjects.map(p=>({...p}));
      const [a,b]=actors;
      if(shot?.wait&&b&&!a.moving&&!b.moving){
        // A remote defender may be facing a closer enemy on the map.
        // On this cut only, match the eye line to the announced pair.
        a.angle=Math.atan2(b.x-a.x,b.y-a.y);
        b.angle=Math.atan2(a.x-b.x,a.y-b.y);
      }
      poses.frame(actors,shot?.wait,now,!shot);
      // Only the legacy running clip needs a calmer close-up cadence.
      if(a.model==='evalin'&&a.data?.walk&&!a.data.gait){
        const [phase,weight]=a.data.walk;
        a.data={...a.data,walk:[phase*.62,weight*.62]};
      }
      for(const p of actors){
        if(inspect){
          p.cameraZone=section.dataset.zone;
          p.cameraGlow=.35+.13*Math.cos(now*.006);
        }else if(p.target&&p.hitZone&&p.t>=p.beat&&p.t-p.beat<1.15){
          p.cameraZone=p.hitZone;
          p.cameraGlow=.52*(1-(p.t-p.beat)/1.15);
        }
      }
      const viewport={clientWidth:w,clientHeight:h,viewBox:{baseVal:{x:0,y:0,width:w,height:h}}};
      const output=profile===realism&&scene.name==='WebGPU'&&!scene.software?largeRealism:profile;
      const rect=framing(viewport,actors,output,b?'duel':'portrait',a.id,b?.id,0,{limit:scene.limit,fullBody:!!inspect});
      rect.timeOfDay=s.timeOfDay;
      const constrained=!!scene.software||limited;
      if(!inspect&&!reduced&&cue?.kind==='down'&&s.defeatedImage){
        const victim=actors.find(p=>p.id===cue.victim&&p.target&&p.kind==='down');
        if(victim)rect.coin={image:s.defeatedImage,x:victim.x,y:victim.y,
          pose:coinPose(victim.t),t:victim.t,glow:s.glow};
      }
      if(wound)injuryLens(rect,b,wound);
      else lens.frame(rect,actors,cue,now,!!inspect,reduced,shot);
      const place=secondPlace(s,rect,room,now,reduced);
      rect.room=place.room;
      rect.scenery=s.scenery;
      rect.backdrop={theme:place.theme,now:reduced?0:now,reduced,constrained,inspect:!!(inspect||wound)};
      const extra=secondCast(rect,items,s,actors,{inspect:!!inspect,constrained,reduced,now,levels,theme:place.theme,lights:place.lights});
      pair.at=undefined;
      rect.defeatedImage=s.defeatedImage;
      rect.actionMotion=motion||recovering||rotating;
      const ready=scene.draw(actors,rect,sample);
      if(!ready||ready.length<subjects.length){
        if(ready)picking.clear();
        if(profile===max&&!pictured)section.cameraLoading?.(true);
        return;
      }
      // A loaded background model cannot stand in for either principal.
      if(point){
        if(!ready[0]?.shown||!ready[1]?.shown||ready[0].id!==a.id||ready[1].id!==b.id)return;
        point.sent=true;
      }
      if(!recovering&&pressure>0)pressure--;
      directed=!!shot?.motion;
      if(rate===60&&!inspect&&!cue&&!wound&&a.id===s.fight.active_actor_id){
        pair.at=now;pair.actor=a.id;pair.round=s.fight.round_number;
        pair.focus=s.focus;pair.intent=s.cinema;
      }
      // A detached MAX rig can cost more memory than the whole map.
      // Under pressure load only requested shots. Keep normal camera cuts
      // independent of whether a spare was prepared.
      const quiet=fast&&!constrained&&!lensMoving&&!rotating&&!recovering&&!cue&&!wound&&!shot?.motion&&!inspect&&
        !s.planning&&!requested&&!a.moving&&!b?.moving&&now>=quietUntil;
      if(!constrained&&!recovering&&!cue&&!inspect&&!reduced&&!wound&&
         items.some(p=>p.model==='lyra'&&p.shown&&permitted(p,s))){
        scene.warmFire?.(sample?.mark);
      }
      if(!quiet)settle=now+250;
      if(quiet&&now>=settle&&now>=forecastAt&&scene.prepareNext&&!globalThis.matchMedia?.('(pointer: coarse)')?.matches){
        const model=nextModel(s.fight,items,p=>permitted(p,s));
        forecastAt=now+(model&&scene.prepareNext(model,now)?30:300);
      }
      // Rest shots deliberately arrive slowly. Only motion needs a
      // stable browser rhythm before preparing a detached MAX rig.
      if((!motion||now>=quietUntil)&&!constrained&&!warmed&&!rotating&&!recovering&&
         !s.fight.initiative?.order?.length&&scene.warmAstrid&&items.some(p=>p.model==='astrid'&&p.shown&&permitted(p,s))){
        warmed=true;
        scene.warmAstrid();
      }
      if(requested){
        if(now-requested.at>5000||requested.id!==s.focus)requested=null;
        else if(subjects.some(p=>p.id===requested.id)){
          if(requested.token&&requested.token===meter?.token)meter.stage('diceFocus',requested.at);
          requested=null;
        }
      }
      if(!motion&&!recovering&&!rotating&&!reduced&&!inspect&&!constrained&&(!fast||!s.fight.initiative?.order?.length)){
        scene.prime?.(items.filter(p=>p.shown&&permitted(p,s)),now);
      }
      pictured=subjects.map(p=>p.id).concat(extra);
      source=room;
      if(sample){
        sample.constrained=constrained;
        sample.lensMoving=lensMoving;
        sample.cssWidth=w;sample.cssHeight=h;
        sample.rateReason=!motion?'idle':fast?'active':reduced?'reduced':profile.fps<60?'profile':
          !map60?'board':scene.name!=='WebGPU'?'backend':'hardware';
        sample.cameraMax=profile===max;
        if(profile===base)sample.cameraBase=true;
        if(scene.paired)sample.paired=true;
        sample.backend=scene.name;
        if(!inspect)meter.walk?.(sample,ready);
        meter.secondFrame(sample,rect.w,rect.h);
        meter.stage('camera2',sample.start);
      }
      meter?.rehearsal?.camera(now,motion,subjects.length===2?cue:null,inspect?null:subjects,wound);
      if(sample&&!inspect)meter.drawn?.('camera',subjects.length===2?cue:null,
        ready.length===subjects.length?ready:ready.slice(0,subjects.length),wound,!!point&&(point.at<now||point.crossed===true));
      const note=wound?.id;
      if(scene.canvas.parentNode!==feed||spoken!==note){
        section.cameraLoading?.(false);
        if(!inspect)section.querySelector('.combat-camera-label').textContent=caption;
        const detail=wound?' · '+wound.label+' · −'+wound.damage.net_damage+' KP':'';
        const label=profile===max?'MAX':profile===base?'BAS':'Realism';
        scene.canvas.setAttribute('aria-label','Kamera 2 · '+label+' · '+section.querySelector('.combat-camera-label').textContent+detail);
        spoken=note;
        if(scene.canvas.parentNode!==feed)feed.append(scene.canvas);
      }
      if(inspect)picking.clear();
      else picking.show(feed,feed,scene,rect.cam,ready,s);
      // Only a successful, attached fast view may lend its deadline to
      // the board. A busy, sleeping, independent or slower lens cannot.
      if(rate===60&&!independent&&scene.canvas.parentNode===feed)return due;
    }catch{fail(now);}
  }
  function independent(){
    return !!(pictured&&host&&scene?.name==='WebGPU'&&!scene.paired&&!scene.pairedSlots&&!scene.software);
  }
  return {requestFocus,warm,update,clear,recheck,canPair,independent,stop,
    get pairedSlots(){return scene?.pairedSlots;}};
}
