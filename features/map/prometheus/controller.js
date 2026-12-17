import {standby,idlePair} from './standby.js';
import {RETURN,SPEED} from './life.js';
import {astrid,guard,blade,direction,cells,observer,outcome} from './events.js';
import {adaptiveQuality} from './quality.js';
import {IMPACT,END,KICK_FRAMES} from './coin.js';
import {layer,tokens,fitSeal} from './layer.js';

// This controller is installed only in a normal DEV encounter frame. All
// operations are best-effort, including the synchronous calls from runtime.
export function prometheus({view,loadout,mode,onFallback,createWorker=()=>new Worker(
  new URL('./worker.js',import.meta.url),{type:'module',name:'PROMETHEUS 37'})}){
  let quality=adaptiveQuality(mode);
  let observe=observer(),worker,ready,canvas,ctx,rest;
  let legacy,warming,playing,request,serial=0,inFlight=false,buffer;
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
  function restPair(s,carry){
    if(playing||!ready||!quality.idle)return idle.stop();
    idle.sync(s,warming,carry);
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
  function restoreSeals(s){
    const key=s&&JSON.stringify([s.fight.id,s.viewer]);
    if(key!==session){session=key;seals.clear();}
    for(const [id,bones] of seals){
      const target=s.actors.find(x=>x.id===id);
      if(!guard(target)||target.status!=='dead')seals.delete(id);
      else fitSeal(s.root,id,bones);
    }
  }
  // The token owns the final small canvas, independent of the transient
  // attack layer. Reuse it after an SVG redraw without starting the bell.
  function settle(p,t){
    if(!p.frames)return;
    const i=KICK_FRAMES.findLastIndex(offset=>t>=IMPACT+offset);
    if(i<0||i===p.index)return;
    const pixels=new Uint8ClampedArray(p.frames[i]);
    if(!p.bones){
      p.bones=document.createElement('canvas');
      p.bones.width=p.bones.height=Math.sqrt(pixels.length/4);
      p.bones.style.cssText='width:100%;height:100%;display:block;pointer-events:none';
      seals.set(p.b.id,p.bones);
      fitSeal(view()?.root,p.b.id,p.bones);
    }
    p.bones.getContext('2d').putImageData(new ImageData(pixels,p.bones.width),0,0);
    p.index=i;
    if(i===p.frames.length-1)p.frames=null;
  }
  function show(p,t){
    if(t>=IMPACT)settle(p,t);
    p.t=t;p.layer.position(t);
    if(p.kind==='down'&&t>=IMPACT&&!p.landed){
      p.landed=true;
      try{if(bell)audio()?.playLocalEvent?.(bell);}catch{}
    }
  }
  function cancel(){
    cancelAnimationFrame(request);
    const old=playing;playing=null;
    if(old?.landed)settle(old,END);
    old?.layer?.remove();
  }
  function stop(){
    cancel();idle.stop();watchers?.abort();worker?.terminate();worker=null;ready=false;inFlight=false;
    unlockEvents?.abort();seals.clear();
    bell=legacy=warming=buffer=rest=ctx=canvas=null;observe=observer();
  }
  // The cached preset never changes on overload. Stop the worker and
  // release both tokens, then let the ordinary board handle this fight.
  function fail(reason='error'){
    quality.fallback(reason);
    stop();
    onFallback?.(reason);
  }
  function configure(preference){
    const current=quality.snapshot();
    if(current.mode===preference&&!current.reason)return;
    stop();
    idle.reset();
    quality=adaptiveQuality(preference);
    onFallback?.(null);
    // Seed a fresh observer, so switching on cannot replay an old attack.
    if(!quality.flat)confirmed();
  }
  function safe(fn){
    return (...args)=>{try{return fn(...args);}catch{fail();return false;}};
  }
  function put(bytes){
    // Change the drawing buffer, never the SVG footprint or camera.
    const width=Math.sqrt(bytes.byteLength/4);
    if(canvas.width!==width)canvas.width=canvas.height=width;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes),canvas.width),0,0);
  }
  function prepare(kit){
    if(!kit||quality.flat||warming?.split('-')[0]===kit.split('-')[0])return;
    idle.stop();warming=kit;ready=false;
    if(worker){worker.postMessage({warm:kit,ceiling:quality.ceiling});return;}
    // Use the ordinary cached marker loader ahead of the first defeat.
    globalThis.combatLoadDefeatedArt?.();
    unlockEvents=new AbortController();
    for(const event of ['pointerup','keydown']){
      globalThis.addEventListener?.(event,arm,{passive:true,signal:unlockEvents.signal});
    }
    watchers=new AbortController();
    const update=safe(()=>rebind());
    document.addEventListener('visibilitychange',update,{signal:watchers.signal});
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change',update,{signal:watchers.signal});
    const current=worker=createWorker();
    current.onerror=()=>{if(current===worker)fail();};
    current.onmessage=safe(({data})=>{
      if(current!==worker)return;
      if(data.failed)return fail();
      if(data.rest){
        if(warming!==data.kit)return;
        canvas=document.createElement('canvas');
        canvas.width=canvas.height=data.size;
        ctx=canvas.getContext('2d');
        if(!ctx)return fail();
        quality.warm(data.samples);
        rest=data.rest;bell=data.bell;ready=true;restPair(view());return;
      }
      inFlight=false;buffer=data.buffer;
      if(data.idle)return idle.accept(data);
      if(!playing||playing.id!==data.id)return;
      if(!valid())return cancel();
      const elapsed=performance.now()-playing.sent;
      // End-pose replies include a batch of coin frames. They do not
      // represent the cost of drawing one attack frame.
      if(!data.endPose)quality.sample(data.render,elapsed,playing.gap);
      if(quality.flat)return fail('slow');
      playing.gap=0;
      if(elapsed>450)return cancel();
      if(data.endPose){
        playing.endFrame=buffer;playing.frames=data.frames;
        return;
      }
      put(buffer);show(playing,data.t);
    });
    current.postMessage({warm:kit,ceiling:quality.ceiling});
  }
  function valid(){
    const state=view();
    if(!state||!state.enabled||state.viewer!==playing.viewer||
       state.fight.round_number!==playing.round||state.fight.active_actor_id!==playing.a.id||
       state.fight.id!==playing.fight)return false;
    const a=state.actors.find(x=>x.id===playing.a.id),b=state.actors.find(x=>x.id===playing.b.id);
    return astrid(a)&&guard(b)&&cells(a,b)===playing.cells&&
      (b.status==='dead')===(playing.kind==='down')&&
      state.actions.some(row=>row.id===playing.action&&row.player_visible===true&&
        row.combatant_id===a.id&&row.target_combatant_id===b.id&&
        row.result?.resolution_id===playing.resolution&&outcome(row,b)===playing.kind)&&
      playing.layer?.map.isConnected&&playing.layer.from.isConnected&&playing.layer.to.isConnected;
  }
  function rebind(){
    if(quality.flat)return;
    const s=view();
    restoreSeals(s);
    if(!playing)return restPair(s);
    const nodes=tokens(s?.root,playing.a,playing.b);
    if(!nodes)return cancel();
    if(playing.layer?.from!==nodes.from||playing.layer.to!==nodes.to){
      playing.layer?.remove();
      playing.layer=layer(nodes,canvas,playing.kind,playing.keep);
      playing.layer.position(playing.t);
    }
    if(!valid())cancel();
  }
  // Absolute time, one outstanding frame, no catch-up queue and no idle RAF.
  const tick=safe(now=>{
    if(!playing)return;
    if(!valid())return cancel();
    const p=playing,t=(now-p.start)*.00165;
    if(t>=(p.kind==='down'?END:3.14)){
      const s=view();
      cancel();
      if(p.kind!=='down'){
        const carry={start:p.start-p.time*1000,recovery:p.start+RETURN*1000/SPEED};
        if(p.keep&&p.t>=2.95){
          carry.canvas=canvas;
          carry.last={time:p.time+p.t/SPEED,after:(p.t-RETURN)/SPEED};
        }
        restPair(s,carry);
      }
      return;
    }
    // During the drop prepare one static hero frame and the guard's last
    // poses. The SVG disc stays above the guard without covering Astrid.
    if(p.kind==='down'&&p.t>=3.14){
      if(!p.endFrame&&!inFlight){
        p.sent=performance.now();inFlight=true;
        worker.postMessage({kind:p.kind,t:IMPACT,endPose:true,width:quality.width,
          angle:p.angle,kit:p.kit,id:p.id,buffer},buffer?[buffer]:[]);
        buffer=null;
      }
      if(inFlight&&now-p.sent>480)return fail('slow');
      if(t>=IMPACT&&!p.landed&&p.endFrame)put(p.endFrame);
      show(p,p.endFrame?t:Math.min(t,IMPACT-.001));
      request=requestAnimationFrame(tick);
      return;
    }
    p.gap=Math.max(p.gap,now-p.last);
    p.last=now;
    if(inFlight&&now-p.sent>480)return fail('slow');
    if(!inFlight&&now+1>=p.due){
      // A delayed worker may skip a sample. Preserve the contact pose once
      // without changing the clock or queuing the missed frames.
      const at=(p.kind==='parry'||p.kind==='down')&&p.t<1.30&&t>1.47&&t<1.75?1.34:
        p.kind==='down'?Math.min(t,3.16):t;
      p.due=Math.max(now,p.due)+1000/quality.fps;
      p.sent=performance.now();inFlight=true;
      const life=!p.previous&&at<RETURN?null:{time:p.time+at/SPEED,after:p.after==null?null:p.after+at/SPEED};
      worker.postMessage({kind:p.kind,t:at,life,width:quality.width,angle:p.angle,kit:p.kit,id:p.id,buffer},buffer?[buffer]:[]);
      buffer=null;
    }
    request=requestAnimationFrame(tick);
  });
  function confirmed(){
    if(quality.flat)return;
    const s=view();
    if(!s)return stop();
    const cue=observe(s);
    const a=s.actors.find(astrid),b=s.actors.find(c=>guard(c)&&c.status==='active');
    if(s.motion&&a&&b&&!playing&&!cue)prepare(loadout(a,b));
    if(!s.enabled){idle.stop();return cancel();}
    if(!cue||!ready)return rebind();
    cancel();
    if(legacy===cue.row.id)return idle.stop();
    const kit=loadout(cue.a,cue.b,cue.row.result.weapon_key,null,cue.row.result.parry);
    if(!kit||kit.split('-')[0]!==warming.split('-')[0])return idle.stop();
    restoreSeals(s);
    if(cue.kind==='down')seals.set(cue.b.id,null);
    const i=(Math.round((cue.angle+Math.PI/2)*3/Math.PI)+6)%6;
    quality.begin();
    const previous=idle.take(cue,kit);
    if(!previous)put(rest[kit][i]);
    const keep=quality.idle&&cue.kind!=='down'&&idlePair(s)?.cells===cue.cells&&loadout(cue.a,cue.b)===kit;
    const now=performance.now();
    playing={...cue,kit,keep,previous,time:previous?.time??0,after:previous?.after,id:++serial,start:now,t:0,sent:now,last:now,due:now+28,gap:0,action:cue.row.id,round:cue.row.round_number,
      fight:cue.row.combat_id,resolution:cue.row.result.resolution_id};
    rebind();
    if(playing)request=requestAnimationFrame(tick);
  }
  function handles(a,b,weapon,action){
    if(playing)cancel();
    const s=ready&&view();
    const match=!!s?.enabled&&astrid(a)&&guard(b)&&b.status==='active'&&blade(weapon?.name)&&
      direction(a,b)!==null&&loadout(a,b,null,weapon)?.split('-')[0]===warming.split('-')[0]&&
      !!tokens(s.root,a,b);
    // If the original effect started during warm-up, do not replay this
    // action when its result arrives after the worker becomes ready.
    if(!match)idle.stop();
    legacy=match?null:action?.id;
    return match;
  }
  return {configure:safe(configure),stats:()=>({...quality.snapshot(),...idle.stats()}),confirmed:safe(confirmed),redraw:safe(rebind),handles:safe(handles),stop:safe(stop)};
}
