import {warmBronze,bronzeImpact} from './bronze-sound.js';
import {toll} from './toll.js';
import {hexLevel} from '../hex-presentation.js';
import {impactClock} from './impact-clock.js';
import {pixiBoard,visibleDefeat} from './pixi-board.js';
import {magicStage} from './magic-stage.js';
import {modelOf} from './magic-events.js';
import {standby,idlePair} from './standby.js';
import {RETURN,SPEED} from './life.js';
import {astrid,heroine,foe,grave,guard,arrivals,cells,weak,blade,shortSword,pairFor,direction,observer,resolvedPair} from './events.js';
import {geometry,claw} from './grave-space.js';
import {nextFrame} from './graphics-budget.js';
import {adaptiveQuality} from './quality.js';
import {frameMeter} from './frame-meter.js';
import {IMPACT,END,KICK_FRAMES} from './coin.js';
import {layer,tokens,fitSeal} from './layer.js';

// ImageBitmaps stay on their drawing path through compositing. A CPU
// fallback still transfers an ArrayBuffer with packed RGBA data.
function paintFrame(canvas,ctx,frame,fallen){
  const bitmap=!!frame.close;
  const src=bitmap?frame.width:Math.sqrt(frame.byteLength/4);
  const width=bitmap&&fallen?src/2:src;
  if(canvas.width!==width)canvas.width=canvas.height=width;
  if(!bitmap){
    ctx.putImageData(new ImageData(new Uint8ClampedArray(frame),width),0,0);
    return;
  }
  // The opponent is offset from the centre of a five-radius duel. The
  // Gravgast uses a different geometry and always arrives cropped by CPU.
  let x=0,y=0;
  if(fallen){
    const radius=(fallen.incoming?-1:1)*src*Math.sqrt(3)/10;
    x=Math.round(src/4-Math.sin(fallen.angle)*radius);
    y=Math.round(src/4-Math.cos(fallen.angle)*radius);
  }
  ctx.globalCompositeOperation='copy';
  ctx.drawImage(frame,x,y,width,width,0,0,width,width);
}
function releaseFrames(p){
  p?.endFrame?.close?.();
  for(const frame of p?.frames||[])frame.close?.();
}

// This controller is installed only in a normal DEV encounter frame. All
// operations are best-effort, including the synchronous calls from runtime.
export function prometheus({view:readView,rehearsal,canRefresh,kitsFor,loadout=(actor,...args)=>kitsFor(actor)(...args),mode,onFallback,onHexQuality,createWorker=()=>new Worker(
  new URL('./worker.js',import.meta.url),{type:'module',name:'PROMETHEUS 39'})}){
  // Only the renderer may borrow the last presented GM view during a
  // same-fight read. Retire it on exit, user change or a superseding read.
  let reading;
  function view(){
    if(!reading)return readView();
    if(!canRefresh(reading)){reading=null;return readView();}
    return document.hidden?{...reading,enabled:false,planning:false,suspended:true}:reading;
  }
  function beginRefresh(id){
    if(!canRefresh||!board.active)return;
    const s=view();
    reading=null;
    if(!(s?.enabled||s?.suspended)||!s.motion||(id!=null&&id!==s.fight.id)||!canRefresh(s))return;
    const room=s.room?.();
    const snapshot=reading={...s,enabled:true,suspended:false,room:()=>room};
    return ()=>{if(reading===snapshot)reading=null;};
  }
  let backend,renderWidth,gpuReady,gpuReason,calibration;
  let quality=adaptiveQuality(mode);
  let magicLevel=2,decoration;
  function syncHex(){
    const next=hexLevel(Math.min(quality.hexLevel,magicLevel));
    if(next===decoration)return;
    decoration=next;onHexQuality?.(next);
  }
  const meter=frameMeter(rehearsal);
  const clock=impactClock(view);
  const magic=magicStage({view,mode,clock,meter,duel:()=>!!playing,
    onLevel(level){magicLevel=level;syncHex();},
    onFallback:reason=>onFallback?.(reason==='slow'?'webgl-slow':'webgl')
  });
  syncHex();
  let arrive=arrivals(),entry,observe=observer(),worker,ready,canvas,ctx,rest;
  let variants,playing,request,serial=0,warmSeq=0,inFlight=false,buffer;
  let bell,session,unlockEvents;
  const seals=new Map();
  let watchers;
  const idle=standby({view,loadout,safe,watchdog:()=>fail('slow'),canDraw:()=>!playing&&ready&&!inFlight,
    attach:bytes=>{put(bytes);return canvas;},
    send(data){
      inFlight=true;
      worker.postMessage({...data,buffer},buffer?[buffer]:[]);
      buffer=null;
    }
  });
  const board=pixiBoard({view,mode,loadout,kitsFor,magic,clock,meter,onFallback,
    resume:safe(()=>{confirmed();magic.sync();}),
    effects:{level:()=>decoration,get glow(){return view()?.glow;}},
    land
  });
  const desktopCoin=()=>globalThis.aleaPrometheus?.coinArt;
  function land(){
    try{
      const samples=desktopCoin()?bronzeImpact():(bell??=toll());
      if(samples)audio()?.playLocalEvent?.(samples);
    }catch{}
  }
  function restPair(s,carry){
    if(!playing&&board.sync(s)){
      // The first confirmed read can finish inside an inert iframe. Its
      // first visible redraw must seed the cast without replaying actions.
      if(!watchers||watchers.signal.aborted)board.fall(s);
      watch();
      return idle.stop();
    }
    if(playing||!ready||!quality.idle)return idle.stop();
    idle.sync(s,rest,carry);
  }
  function audio(){
    try{return globalThis.parent?.aleaAudio||globalThis.aleaAudio;}
    catch{return globalThis.aleaAudio;}
  }
  function arm(){
    if(!view()?.enabled)return;
    try{audio()?.unlock?.();}catch{}
    unlockEvents?.abort();
  }
  function clearSeals(){
    for(const seal of seals.values())seal.release?.();
    seals.clear();
  }
  function bindSeal(root,id,seal){
    const release=fitSeal(root,id,seal.bones,view()?.defeatedArt);
    if(release!==seal.release)seal.release?.();
    seal.release=release;
  }
  function restoreSeals(s){
    const key=s&&JSON.stringify([s.fight.id,s.viewer]);
    if(key!==session){session=key;clearSeals();}
    for(const [id,seal] of seals){
      const target=s.actors.find(x=>x.id===id);
      if(!(foe(target)||heroine(target))||target.status!=='dead'){
        seal.release?.();seals.delete(id);
      }else bindSeal(s.root,id,seal);
    }
  }
  // The token owns the final small canvas, independent of the transient
  // attack layer. Reuse it after an SVG redraw without starting the bell.
  function settle(p,t){
    if(!p.frames?.length)return;
    const i=KICK_FRAMES.findLastIndex(offset=>t>=IMPACT+offset);
    if(i<0||i===p.index)return;
    if(!p.bones){
      p.bones=document.createElement('canvas');
      p.bones.style.cssText='width:100%;height:100%;display:block;pointer-events:none';
      const seal=seals.get(p.victim);
      if(seal){
        seal.bones=p.bones;
        bindSeal(view()?.root,p.victim,seal);
      }
    }
    paintFrame(p.bones,p.bones.getContext('2d'),p.frames[i],p);
    p.index=i;
    if(i===p.frames.length-1){
      for(const frame of p.frames)frame.close?.();
      p.frames=null;
    }
  }
  function show(p,t){
    if(t>=IMPACT)settle(p,t);
    p.waiting=false;p.t=t;p.layer.position(t);
    if(t>=(p.incoming||p.kind==='parry'||p.kind==='down'?1.30:1.343))clock.contact(p.contact);
    if(p.kind==='down'&&t>=IMPACT&&!p.landed){
      p.landed=true;
      land();
    }
  }
  function cancel(){
    cancelAnimationFrame(request);
    const old=playing;playing=null;
    try{if(old?.landed)settle(old,END);}
    finally{releaseFrames(old);old?.layer?.remove();}
  }
  function stop(){
    reading=null;
    meter.interrupt();
    board.stop();clock.reset();magic.stop();
    cancel();idle.stop();watchers?.abort();worker?.terminate();worker=null;ready=false;inFlight=false;
    unlockEvents?.abort();clearSeals();
    bell=entry=variants=buffer=rest=ctx=canvas=null;observe=observer();arrive=arrivals();
  }
  // The cached preset never changes on overload. Stop the worker and
  // release both tokens, then let the ordinary board handle this fight.
  function fail(reason='error'){
    clock.reset(true);quality.fallback(reason);syncHex();
    stop();
    onFallback?.(reason);
  }
  function configure(preference){
    const current=quality.snapshot();
    if(current.mode===preference&&!current.reason&&!board.failed){
      if(!magic.stats().failed)return;
      // Retry the WebGL side independently. An ongoing CPU duel and its
      // contact clock must not be discarded by a failed spell renderer.
      magic.configure(preference);
      magicLevel=2;syncHex();onFallback?.(null);magic.sync(true);
      return;
    }
    clock.reset(true);stop();
    board.configure(preference);idle.reset();magic.configure(preference);
    quality=adaptiveQuality(preference);magicLevel=2;syncHex();
    onFallback?.(null);
    // Seed a fresh observer, so switching on cannot replay an old attack.
    if(!quality.flat)confirmBoard();
  }
  function safe(fn){
    return (...args)=>{try{return fn(...args);}catch{fail();return false;}};
  }
  function put(frame){
    // Change the drawing buffer, never the SVG footprint or camera.
    paintFrame(canvas,ctx,frame);
  }
  function watch(){
    if(watchers&&!watchers.signal.aborted)return;
    // Use the ordinary cached marker loader ahead of the first defeat.
    globalThis.combatLoadDefeatedArt?.();
    if(desktopCoin())warmBronze();
    unlockEvents=new AbortController();
    for(const event of ['pointerup','keydown']){
      globalThis.addEventListener?.(event,arm,{passive:true,signal:unlockEvents.signal});
    }
    watchers=new AbortController();
    const update=safe(()=>{
      meter.interrupt(document.hidden?'hidden':'pause');
      if(board.active&&!document.hidden)magic.sync();
      rebind();
    });
    document.addEventListener('visibilitychange',update,{signal:watchers.signal});
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change',update,{signal:watchers.signal});
  }
  function prepare(kits){
    if(board.active)return;
    if(!kits.size||quality.flat||[...kits].every(k=>variants?.has(k)))return;
    idle.stop();variants=kits;ready=false;
    const message={warm:[...kits],warmSeq:++warmSeq,ceiling:quality.ceiling};
    if(worker){worker.postMessage(message);return;}
    watch();
    backend=renderWidth=gpuReason=calibration=null;gpuReady=false;
    const current=worker=createWorker();
    current.onerror=()=>{if(current===worker)fail();};
    current.onmessage=safe(({data})=>{
      try{receive(data);}
      finally{
        // Stale replies, detached maps and invalid cues still own buffers.
        data.buffer?.close?.();
        for(const frame of data.frames||[])frame.close?.();
      }
    });
    function receive(data){
      if(current!==worker||data.warmSeq!=null&&data.warmSeq!==warmSeq)return;
      if(data.failed)return fail();
      if(data.gpuReady!==undefined){
        gpuReady=data.gpuReady;gpuReason=data.gpuReason;
      }
      if(data.upgrade){
        if(playing)calibration=data.samples;
        else{quality.warm(data.samples);syncHex();}
        return;
      }
      if(data.rest){
        if(!variants||![...variants].every(k=>data.rest[k]))return;
        canvas=document.createElement('canvas');
        canvas.width=canvas.height=data.size;
        ctx=canvas.getContext('2d');
        if(!ctx)return fail();
        quality.warm(data.samples);syncHex();
        rest=data.rest;bell=data.bell;ready=true;
        if(!emerge(view()))restPair(view());
        return;
      }
      inFlight=false;buffer=data.buffer?.close?null:data.buffer;
      if(data.idle)return idle.accept(data);
      if(!playing||playing.id!==data.id)return;
      if(!valid())return cancel();
      const elapsed=performance.now()-playing.sent;
      // End-pose replies include a batch of coin frames. They do not
      // represent the cost of drawing one attack frame.
      if(elapsed>450){
        if(!data.endPose)quality.sample(data.render,elapsed,playing.gap);
        syncHex();
        if(quality.flat)return fail('slow');
        return cancel();
      }
      if(data.endPose){
        playing.endFrame=data.buffer;playing.frames=data.frames;
        data.buffer=data.frames=null;
        return;
      }
      const sample=playing.measure&&!document.hidden&&playing.measure===meter.token;
      const before=performance.now();
      put(data.buffer);
      const now=performance.now();
      backend=data.backend;renderWidth=canvas.width;
      if(sample)meter.pair(playing.measure,playing.id,now,quality.fps,data.render,elapsed,now-before,backend,renderWidth);
      quality.sample(data.render,now-playing.sent,playing.gap,playing.painted==null?0:now-playing.painted);
      playing.painted=now;playing.gap=0;
      syncHex();
      if(quality.flat)return fail('slow');
      show(playing,data.t);
    }
    current.postMessage(message);
  }
  function valid(){
    const state=view();
    if(!state||!state.enabled||state.viewer!==playing.viewer||
       state.fight.round_number!==playing.round||state.fight.active_actor_id!==playing.attacker||
       state.fight.id!==playing.fight)return false;
    if(playing.kind==='rise'){
      const b=state.actors.find(x=>x.id===playing.b.id);
      return grave(b)&&b.status==='active'&&cells(b,b)===playing.cells&&
        playing.layer?.map.isConnected&&playing.layer.to.isConnected;
    }
    const row=state.actions.find(r=>r.id===playing.action&&r.player_visible===true&&
      r.action_type==='attack'&&r.combat_id===playing.fight&&r.round_number===playing.round&&
      r.combatant_id===playing.attacker&&r.target_combatant_id===playing.victim&&
      r.result?.resolution_id===playing.resolution&&r.result.weapon_key===playing.weapon);
    const current=row&&resolvedPair(row,state.actors,state.actions);
    return current?.cells===playing.cells&&current.kind===playing.kind&&
      current.defense===playing.defense&&current.parryItem===playing.parryItem&&
      current.incoming===playing.incoming&&visibleDefeat(state,current)&&
      playing.layer?.map.isConnected&&playing.layer.from.isConnected&&playing.layer.to.isConnected;
  }
  function rebind(){
    if(quality.flat)return;
    const s=view();
    clock.redraw(s);restoreSeals(s);
    if(!playing)return restPair(s);
    const nodes=tokens(s?.root,playing.a,playing.b);
    if(!nodes)return cancel();
    if(playing.layer?.from!==nodes.from||playing.layer.to!==nodes.to){
      playing.layer?.remove();
      playing.layer=layer(nodes,canvas,playing.kind,playing.keep,playing.incoming,
        {level:()=>decoration,glow:s.glow});
      if(!playing.waiting)playing.layer.position(playing.t);
    }
    if(!valid())cancel();
  }
  // Absolute time, one outstanding frame, no catch-up queue and no idle RAF.
  const tick=safe(now=>{
    if(!playing)return;
    if(!valid())return cancel();
    const p=playing,elapsed=(now-p.start)*SPEED/1000;
    // Keep melee contact on the common clock. Leave time for the chains to
    // break and both hands to disappear before starting the existing drop.
    const t=p.kind==='rise'?elapsed*.415:
      p.banish&&elapsed>1.34?elapsed-Math.min((elapsed-1.34)*.63,2.77):elapsed;
    if(t>=(p.kind==='down'?END:3.14)){
      const s=view();
      cancel();
      if(p.kind==='down')board.sync(s);
      else{
        const carry={start:p.start-p.time*1000,recovery:p.start+RETURN*1000/SPEED};
        if(p.keep&&p.t>=2.95){
          carry.canvas=canvas;
          carry.last={time:p.time+p.t/SPEED,after:(p.t-RETURN)/SPEED};
        }
        restPair(s,carry);
      }
      return;
    }
    // Render the survivor separately. Only the defeated figure is
    // transferred to the original token underneath its SVG disc.
    if(p.kind==='down'&&p.t>=3.14){
      if(!p.endFrame&&!inFlight){
        p.sent=performance.now();inFlight=true;
        worker.postMessage({kind:p.kind,incoming:p.incoming,defense:p.defense,t:IMPACT,endPose:true,width:quality.width,
          angle:p.angle,kit:p.kit,distance:p.distance,weak:p.weak,id:p.id,buffer},buffer?[buffer]:[]);
        buffer=null;
      }
      if(inFlight&&now-p.sent>480)return fail('slow');
      if(t>=IMPACT&&!p.landed&&p.endFrame)put(p.endFrame);
      show(p,p.endFrame?t:Math.min(t,IMPACT-.001));
      request=requestAnimationFrame(tick);
      return;
    }
    if(meter.token&&!document.hidden)meter.tick(p.id,now);
    p.gap=Math.max(p.gap,now-p.last);
    p.last=now;
    if(inFlight&&now-p.sent>480)return fail('slow');
    if(!inFlight&&now+1>=p.due){
      // A delayed worker may skip a sample. Preserve the contact pose once
      // without changing the clock or queuing the missed frames.
      const at=(p.kind==='parry'||p.kind==='down'||p.incoming&&p.kind==='hit')&&p.t<1.30&&t>1.47&&t<1.75?1.34:
        p.kind==='down'?Math.min(t,3.16):t;
      p.due=nextFrame(p.due,now,quality.fps);
      p.measure=meter.token;
      p.sent=performance.now();inFlight=true;
      const life=!p.previous&&at<RETURN?null:{time:p.time+at/SPEED,after:p.after==null?null:p.after+at/SPEED};
      worker.postMessage({kind:p.kind,incoming:p.incoming,defense:p.defense,t:at,life,width:quality.width,
        parryItem:p.attemptedParry?p.parryItem:undefined,angle:p.angle,kit:p.kit,distance:p.distance,
        weak:p.weak,id:p.id,buffer},buffer?[buffer]:[]);
      buffer=null;
    }
    request=requestAnimationFrame(tick);
  });
  function emerge(s){
    if(!entry||playing)return false;
    if(board.active){
      const next=entry;entry=null;
      return board.emerge(s,next);
    }
    if(!ready)return false;
    const cue=entry;entry=null;
    const b=s?.actors.find(x=>x.id===cue.b.id);
    if(!s?.enabled||s.viewer!==cue.viewer||s.fight.id!==cue.fight||s.fight.round_number!==cue.round||
       !grave(b)||b.status!=='active'||cells(b,b)!==cue.cells||!rest['solo-grave'])return false;
    board.hide();idle.stop();quality.begin();syncHex();
    const now=performance.now();
    playing={...cue,attacker:s.fight.active_actor_id,distance:0,kit:'solo-grave',waiting:true,
      time:0,t:0,gap:0,id:++serial,start:now,last:now,due:now,sent:now};
    rebind();
    if(playing)request=requestAnimationFrame(tick);
    return !!playing;
  }
  function confirmed(){
    if(quality.flat)return;
    const s=view();
    if(!s)return stop();
    const cue=observe(s),arrival=arrive(s);
    if(cue)s.finishTravel?.(cue.a.id,cue.b.id);
    if(cue||!s.enabled||playing)entry=null;
    else if(arrival)entry=arrival;
    if(!board.active&&s.motion&&!playing&&!cue){
      const a=s.actors.find(astrid);
      // Cache six bearings per distinct visible kit, regardless of guard count.
      const kits=new Set();
      for(const b of s.actors){
        if(!foe(b)||b.status!=='active')continue;
        if(grave(b))kits.add('solo-grave');
        if(!a)continue;
        const kit=loadout(a,b);
        if(kit)kits.add(kit);
      }
      prepare(kits);
    }
    if(!s.enabled){
      if(board.active&&(s.planning||s.suspended))return rebind();
      board.stop();idle.stop();return cancel();
    }
    if(emerge(s))return;
    if(!cue||!ready&&!board.active)return rebind();
    cancel();
    if(!clock.allows(cue.row)){idle.stop();return rebind();}
    const parry=cue.kind==='parry'||cue.attemptedParry?cue.row.result.parry:null;
    let kit=loadout(cue.a,cue.b,cue.row.result.weapon_key,null,parry,cue.incoming);
    // An unsupported defending item must not erase the hit or conjure
    // missing equipment. Keep the ordinary reaction in that case.
    if(!kit&&cue.attemptedParry){
      cue.attemptedParry=false;
      kit=loadout(cue.a,cue.b,cue.row.result.weapon_key,null,null,cue.incoming);
    }
    if(!kit||!board.active&&!rest?.[kit]){idle.stop();return rebind();}
    if(board.active){
      if(!board.attack(s,cue,kit))return rebind();
      return;
    }
    if(!visibleDefeat(s,cue))return rebind();
    board.hide();
    restoreSeals(s);
    if(cue.kind==='down')seals.set(cue.victim,{});
    if(calibration){quality.warm(calibration);calibration=null;}
    const i=(Math.round((cue.angle+Math.PI/2)*3/Math.PI)+6)%6;
    quality.begin();syncHex();
    const previous=idle.take(cue,kit);
    const waiting=!previous&&(gpuReady||!rest[kit][i]);
    if(!previous&&!waiting)put(rest[kit][i]);
    const keep=quality.idle&&cue.kind!=='down'&&idlePair(s)?.cells===cue.cells&&loadout(cue.a,cue.b)===kit;
    const now=performance.now();
    playing={...cue,contact:clock.begin(s,cue.row),kit,keep,previous,waiting,distance:geometry(cue.a,cue.b).distance,weak:weak(cue.b),
      banish:grave(cue.b)&&!cue.incoming&&cue.kind==='down',time:previous?.time??0,after:previous?.after,id:++serial,start:now,t:0,sent:now,last:now,due:waiting?now:now+28,gap:0,action:cue.row.id,round:cue.row.round_number,
      fight:cue.row.combat_id,resolution:cue.row.result.resolution_id,
      attacker:cue.row.combatant_id,weapon:cue.row.result.weapon_key};
    rebind();
    if(playing)request=requestAnimationFrame(tick);
  }
  function confirmBoard(){
    confirmed();
    if(quality.flat)return;
    magic.sync(true);
    // Let a complete duel claim its victim first. Other attacks may now
    // supply the contact time for a guard's fall on the same board clock.
    if(board.active)board.fall(view());
  }
  function handles(a,b,weapon,action,mode='melee'){
    if(quality.flat)return false;
    const s=view();
    if(!s?.enabled||!s.motion||s.fight.active_actor_id!==a?.id)return false;
    s.finishTravel?.(a.id,b?.id);
    if(action?.status==='resolved'&&action.result?.resolution_id&&action.target_combatant_id===b?.id&&
       s.actions.some(row=>row.id===action.id&&row.result?.resolution_id===action.result.resolution_id))return true;
    entry=null;
    if(playing)cancel();
    // A player's rolling cue carries no weapon object. Only use the name
    // of an already visible planned action for this actor.
    const planned=action?.player_visible===true&&action.combatant_id===a.id&&
      action.combat_id===s.fight.id&&action.round_number===s.fight.round_number&&
      action.action_type==='attack'?action.source_data:null;
    const name=weapon?.name||planned?.weapon_name;
    const pair=mode==='melee'&&(ready||board.active)&&pairFor(a,b);
    if(!weapon&&!name&&pair&&board.active&&board.has(pair.a,pair.b)){
      // The public rolling event may precede the action row. Reserve only the
      // presentation. The actual weapon, reaction and KP must still validate.
      return clock.reserve(s,a,b,null,true);
    }
    const kit=pair&&loadout(pair.a,pair.b,weapon?null:planned?.weapon_key,weapon,null,pair.incoming);
    const match=!!pair&&b.status==='active'&&s.fight.active_actor_id===a.id&&
      (pair.incoming?(grave(pair.b)?claw:shortSword):blade)(name)&&direction(pair.a,pair.b)!==null&&
      !!kit&&(board.active?board.has(pair.a,pair.b):!!rest?.[kit])&&!!tokens(s.root,pair.a,pair.b);
    // If the original effect started during warm-up, do not replay this
    // action when its result arrives after the worker becomes ready.
    if(!match)idle.stop();
    const guardReady=!!b&&board.active&&board.hasGuard?.(a,b);
    return clock.reserve(s,a,b,action,match||magic.handles(a,b,name,mode,guardReady));
  }
  function travelModel(id){
    if(!board.active||document.hidden)return;
    const s=view();
    if(!s?.motion||!(s.enabled||s.planning)||s.fight.active_actor_id!==id)return;
    const actor=s.actors.find(x=>x.id===id);
    if(actor?.visible_to_players!==true||actor.status!=='active'||actor.state?.in_reserve)return;
    return astrid(actor)?'astrid':guard(actor)?'guard':modelOf(actor,s.fight.round_number);
  }
  function travel(id,start,duration,points,token,times,quick,visualClock){
    if(!token)return magic.travel(id,start,duration,points,times,quick);
    const s=view();
    if(quality.flat||!(s?.enabled||board.active&&s?.planning)||!s.motion||document.hidden||!token.isConnected)return;
    const actor=s.actors.find(x=>x.id===id);
    if(actor?.visible_to_players!==true||actor.status!=='active'||actor.state?.in_reserve||
      token.dataset.tokenId!=null&&token.dataset.tokenId!==String(id))return;
    // A confirmed move may arrive while the GM still has the plan open.
    // Mark each token first. The ordinary redraw binds the whole replacement
    // board once, after all animations have resumed at their original offsets.
    const stamp=String(++serial);
    token.dataset.prometheusMoving=stamp;
    if(board.active)board.travel(id,token,start,points,duration,times,quick,visualClock);
    if(playing&&(playing.a.id===id||playing.b.id===id))cancel();
    const pair=idlePair(s);
    if(pair&&(pair.a.id===id||pair.b.id===id))idle.stop();
    const release=magic.travel(id,start,duration,points,times,quick,visualClock);
    return safe(()=>{
      if(token.dataset.prometheusMoving!==stamp)return;
      delete token.dataset.prometheusMoving;
      if(typeof release==='function')release();
      if(token.isConnected&&!quality.flat&&!board.active)restPair(view());
    });
  }
  return {prepare:safe(()=>board.warm(view())),beginRefresh,impact:safe(clock.impact),loss:safe(clock.loss),travel:safe(travel),eld:magic.eld,flame:magic.flame,configure:safe(configure),stats:()=>({...quality.snapshot(),scene:board.stats(),backend,renderWidth,gpuReady,gpuReason,...idle.stats(),magic:magic.stats()}),
    measurement:{parry:meter.parry,roll:meter.roll,start(){meter.start();meter.observeBattle(view());},stop:meter.stop,finish:meter.finish,snapshot:meter.snapshot,
      get note(){return meter.token?meter.sceneNote:null;},
      get stage(){return meter.token?meter.stage:null;},
      get board(){return meter.token?meter.board:null;}},
    confirmed:safe(confirmBoard),focusChanged:safe(board.focusChanged),cameraChanged:safe(board.cameraChanged),travelModel:safe(travelModel),
    redraw:safe(()=>{
      const start=meter.token&&performance.now();
      if(!quality.flat)magic.sync();
      const bound=meter.token&&performance.now();
      if(meter.token)meter.stage('magic',start,bound);
      rebind();
      if(meter.token)meter.stage('bind',bound);
    }),handles:safe(handles),stop:safe(stop)};
}
