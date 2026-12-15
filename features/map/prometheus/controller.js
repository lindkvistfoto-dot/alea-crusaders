import {astrid,guard,blade,direction,cells,observer,outcome} from './events.js';
import {adaptiveQuality} from './quality.js';
import {layer,tokens} from './layer.js';

// This controller is installed only in a normal DEV encounter frame. All
// operations are best-effort, including the synchronous calls from runtime.
export function prometheus({view,loadout,createWorker=()=>new Worker(
  new URL('./worker.js',import.meta.url),{type:'module',name:'PROMETHEUS 06'})}){
  const quality=adaptiveQuality();
  let observe=observer(),worker,ready,disabled,canvas,ctx,rest;
  let legacy,warming,playing,request,serial=0,inFlight=false,buffer;
  function cancel(){
    cancelAnimationFrame(request);
    const old=playing;playing=null;
    old?.layer?.remove();
  }
  function stop(){
    cancel();worker?.terminate();worker=null;ready=false;inFlight=false;
    legacy=warming=buffer=rest=ctx=canvas=null;observe=observer();
  }
  function fail(){disabled=true;stop();}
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
    if(!kit||disabled||warming?.split('-')[0]===kit.split('-')[0])return;
    warming=kit;ready=false;
    if(worker){worker.postMessage({warm:kit});return;}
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
        rest=data.rest;ready=true;return;
      }
      inFlight=false;buffer=data.buffer;
      if(!playing||playing.id!==data.id)return;
      if(!valid())return cancel();
      const elapsed=performance.now()-playing.sent;
      quality.sample(data.render,elapsed,playing.gap);
      playing.gap=0;
      if(elapsed>450)return cancel();
      put(buffer);playing.t=data.t;playing.layer.position(data.t);
    });
    current.postMessage({warm:kit});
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
    if(!playing)return;
    const nodes=tokens(view()?.root,playing.a,playing.b);
    if(!nodes)return cancel();
    if(playing.layer?.from!==nodes.from||playing.layer.to!==nodes.to){
      playing.layer?.remove();
      playing.layer=layer(nodes,canvas,playing.kind);
      playing.layer.position(playing.t);
    }
    if(!valid())cancel();
  }
  // Absolute time, one outstanding frame, no catch-up queue and no idle RAF.
  const tick=safe(now=>{
    if(!playing)return;
    if(!valid())return cancel();
    const p=playing,t=(now-p.start)*.00165;
    if(t>=(p.kind==='down'?3.82:3.14))return cancel();
    p.gap=Math.max(p.gap,now-p.last);
    p.last=now;
    if(inFlight&&now-p.sent>480)return fail();
    if(!inFlight&&now+1>=p.due){
      // A delayed worker may skip a sample. Preserve the contact pose once
      // without changing the clock or queuing the missed frames.
      const at=(p.kind==='parry'||p.kind==='down')&&p.t<1.30&&t>1.47&&t<1.75?1.34:t;
      p.due=Math.max(now,p.due)+1000/30;
      p.sent=performance.now();inFlight=true;
      worker.postMessage({kind:p.kind,t:at,width:quality.width,angle:p.angle,kit:p.kit,id:p.id,buffer},buffer?[buffer]:[]);
      buffer=null;
    }
    request=requestAnimationFrame(tick);
  });
  function confirmed(){
    const s=view();
    if(!s)return stop();
    const cue=observe(s);
    const a=s.actors.find(astrid),b=s.actors.find(c=>guard(c)&&c.status==='active');
    if(s.motion&&a&&b&&!playing&&!cue)prepare(loadout(a,b));
    if(!s.enabled)return cancel();
    if(!cue||!ready)return rebind();
    cancel();
    if(legacy===cue.row.id)return;
    const kit=loadout(cue.a,cue.b,cue.row.result.weapon_key,null,cue.row.result.parry);
    if(!kit||kit.split('-')[0]!==warming.split('-')[0])return;
    const i=(Math.round((cue.angle+Math.PI/2)*3/Math.PI)+6)%6;
    quality.begin();
    put(rest[kit][i]);
    const now=performance.now();
    playing={...cue,kit,id:++serial,start:now,t:0,sent:now,last:now,due:now+28,gap:0,action:cue.row.id,round:cue.row.round_number,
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
    legacy=match?null:action?.id;
    return match;
  }
  return {stats:quality.snapshot,confirmed:safe(confirmed),redraw:safe(rebind),handles:safe(handles),stop:safe(stop)};
}
