import {astrid,guard,blade,direction,cells,observer,outcome} from './events.js';
import {layer,tokens} from './layer.js';

// This controller is installed only in a normal DEV encounter frame. All
// operations are best-effort, including the synchronous calls from runtime.
export function prometheus({view,compatible,createWorker=()=>new Worker(
  new URL('./worker.js',import.meta.url),{type:'module',name:'PROMETHEUS 05'})}){
  let observe=observer(),worker,ready,disabled,canvas,ctx,rest;
  let legacy,playing,request,serial=0,inFlight=false,buffer;
  function cancel(){
    cancelAnimationFrame(request);
    const old=playing;playing=null;
    old?.layer?.remove();
  }
  function stop(){
    cancel();worker?.terminate();worker=null;ready=false;inFlight=false;
    legacy=buffer=rest=ctx=canvas=null;observe=observer();
  }
  function fail(){disabled=true;stop();}
  function safe(fn){
    return (...args)=>{try{return fn(...args);}catch{fail();return false;}};
  }
  function put(bytes){
    ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes),canvas.width),0,0);
  }
  function prepare(){
    if(worker||disabled)return;
    const current=worker=createWorker();
    current.onerror=()=>{if(current===worker)fail();};
    current.onmessage=safe(({data})=>{
      if(current!==worker)return;
      if(data.failed)return fail();
      if(data.rest){
        canvas=document.createElement('canvas');
        canvas.width=canvas.height=data.size;
        ctx=canvas.getContext('2d');
        if(!ctx)return fail();
        rest=data.rest;ready=true;return;
      }
      inFlight=false;buffer=data.buffer;
      if(!playing||playing.id!==data.id)return;
      if(!valid()||performance.now()-playing.sent>450)return cancel();
      put(buffer);playing.t=data.t;playing.layer.position(data.t);
    });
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
    if(inFlight&&now-p.sent>480)return fail();
    if(!inFlight&&now-p.sent>=1000/30){
      p.sent=performance.now();inFlight=true;
      worker.postMessage({kind:p.kind,t,angle:p.angle,id:p.id,buffer},buffer?[buffer]:[]);
      buffer=null;
    }
    request=requestAnimationFrame(tick);
  });
  function confirmed(){
    const s=view();
    if(!s)return stop();
    const cue=observe(s);
    if(s.motion&&!worker&&s.actors.some(astrid)&&s.actors.some(c=>guard(c)&&c.status==='active'))prepare();
    if(!s.enabled)return cancel();
    if(!cue||!ready)return rebind();
    cancel();
    if(legacy===cue.row.id)return;
    if(!compatible(cue.a,cue.b,cue.row.result.weapon_key))return;
    const i=(Math.round((cue.angle+Math.PI/2)*3/Math.PI)+6)%6;
    put(rest[i]);
    const now=performance.now();
    playing={...cue,id:++serial,start:now,t:0,sent:now,action:cue.row.id,round:cue.row.round_number,
      fight:cue.row.combat_id,resolution:cue.row.result.resolution_id};
    rebind();
    if(playing)request=requestAnimationFrame(tick);
  }
  function handles(a,b,weapon,action){
    if(playing)cancel();
    const s=ready&&view();
    const match=!!s?.enabled&&astrid(a)&&guard(b)&&b.status==='active'&&blade(weapon?.name)&&
      direction(a,b)!==null&&compatible(a,b,null,weapon)&&!!tokens(s.root,a,b);
    // If the original effect started during warm-up, do not replay this
    // action when its result arrives after the worker becomes ready.
    legacy=match?null:action?.id;
    return match;
  }
  return {confirmed:safe(confirmed),redraw:safe(rebind),handles:safe(handles),stop:safe(stop)};
}
