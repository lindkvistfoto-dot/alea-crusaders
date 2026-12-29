// Only projected public faces enter this layer. T3 has no transmitted raw
// T6 face. Keep it as a labelled number instead of inventing a physical die.
export function replayEntries(data,base){
  if(data.stage==='rolling'){
    if(!['attack','shield','parry','durability','magic','antimagic','resist'].includes(data.kind))return [];
    return [{type:'d20',value:1,base}];
  }
  const entries=[];
  for(const [sides,value] of data.faces){
    if(!Number.isInteger(value)||value<1||value>sides)return [];
    if(sides===100){
      entries.push({base,type:'d100',value:Math.floor(value%100/10)*10},
        {base,type:'d10',value:value%10||10});
    }else if([4,6,8,10,20].includes(sides))entries.push({base,type:'d'+sides,value});
  }
  return entries.length<=6?entries:[];
}

// A timer can run before the browser has given the landed die a single
// paint. Only guard the local presentation; dispatch and reads never await it.
const unpainted=new WeakSet();
export function paintReplay(host,event,style,reduced){
  const rolling=event.data.stage==='rolling';
  try{
    const audio=window.parent?.aleaAudio||window.aleaAudio;
    audio?.play(rolling?'dice.roll':'dice.land');
  }catch{ /* Sound is optional. */ }
  if(reduced())return;
  const data=event.flight?{stage:'result',faces:event.flight.faces}:event.data;
  // A raw T3 face isn't in the public payload. Keep mixed pools intact.
  if(data.faces?.some(([sides])=>sides===3))return;
  const entries=replayEntries(data,style.themeColor);
  if(!entries.length)return;
  host.style.setProperty('--die-count',entries.length);
  if(rolling&&host.animate)host.animate([
    {transform:'translate(-10vw,-9vh) rotate(-8deg)'},
    {transform:'translate(-3vw,-2vh)',offset:.60},
    {transform:'none'}
  ],{duration:event.flight?.duration||640,easing:'ease-out'});
  let stopped=false,release;
  if(event.landed)unpainted.add(event);
  import('../../src/features/dice/initiative/scene.js').then(async scene=>{
    await scene.prepareReplay();
    if(stopped||!host.isConnected||document.hidden||reduced())return;
    release=scene.replayDice(host,entries,rolling,event.flight?.duration,!rolling);
    if(!release||rolling)return;
    // Freeze the already-rendered face once, before the next throw borrows
    // this same WebGL canvas. No additional WebGL contexts, encoders or tickers.
    const source=host.querySelector('canvas');
    if(!source)return;
    const still=document.createElement('canvas');
    still.width=source.width;still.height=source.height;
    still.className=source.className;
    still.setAttribute('aria-hidden','true');
    still.getContext('2d').drawImage(source,0,0);
    release();
    host.append(still);
  }).catch(()=>{ /* The validated result remains readable without WebGL. */ }).finally(()=>{
    if(!unpainted.has(event))return;
    if(!release||stopped||document.hidden){unpainted.delete(event);return;}
    requestAnimationFrame(()=>requestAnimationFrame(()=>unpainted.delete(event)));
  });
  return ()=>{stopped=true;unpainted.delete(event);release?.();};
}

const sameRoll=(a,b)=>a.actor===b.actor&&(a.target??null)===(b.target??null)&&
  a.data.kind===b.data.kind&&!!a.data.confirmation===!!b.data.confirmation;

const flightMs=640,headStart=75,readMs=720;
// A calibrated server stamp measures time already lost in transit after
// publication. Never compare the two computers' wall clocks directly.
export function remainingFlight(event,serverNow){
  const age=Number.isFinite(event.sentAt)&&Number.isFinite(serverNow)?
    Math.max(0,serverNow-event.sentAt):0;
  return Math.max(0,flightMs-Math.max(0,age-headStart));
}

function windup(event,duration){
  return {...event,landed:false,flight:{duration,faces:event.data.faces},
    data:{...event.data,stage:'rolling',faces:[],outcome:null}};
}
// The same ordered presentation clock runs on both sides. A dispatch
// callback may arrive after a network error, a tab switch or an encounter
// change. Never show a second roll, and never retry a sampled face here.
export function castAhead(publish,view,active,reduced,prepare=()=>{},measure=()=>{}){
  const rows=new Map(),casts=new WeakMap();
  let generation=0,lastPublic;
  const sequence=rollSequence(view,()=>rows,active,()=>performance.now(),()=>reduced()?0:flightMs);
  function roll(description,rolls,style){
    const {roller,target,kind,confirmation=false}=description;
    const local=description.localOnly||roller.visible_to_players===false||target?.visible_to_players===false;
    const event={actor:roller.id,target:target?.id||null,local,note:{},queuedAt:performance.now(),
      data:{kind,stage:'result',confirmation,faces:rolls.map(r=>[r.sides,r.value])}};
    const state={event,generation,style,started:false,after:[]};
    casts.set(rolls,state);
    function start(sent){
      if(state.started||generation!==state.generation)return;
      state.started=true;
      if(sent)measure('diceDispatch',event.queuedAt);
      if(!active())return;
      rows.set(roller.id,roller);
      if(target)rows.set(target.id,target);
      if(sent&&!confirmation&&kind==='attack')prepare({actor:event.actor,target:event.target,data:{kind,stage:'rolling'}});
      sequence.show(event,rows,()=>style,sent?headStart:0);
      for(const next of state.after)next(false);
      state.after.length=0;
    }
    if(local){
      if(lastPublic&&!lastPublic.started)lastPublic.after.push(start);
      else queueMicrotask(()=>start(false));
    }else{
      lastPublic=state;
      publish(description,'result',rolls,null,null,start);
    }
  }
  roll.detail=(rolls,text)=>{const state=casts.get(rolls);if(state)state.event.note.text=text;};
  roll.outcome=(rolls,outcome)=>{
    const state=casts.get(rolls);
    if(!state||generation!==state.generation)return;
    const {event,style}=state;
    event.data.outcome=outcome;
    if(state.started)sequence.show({...event,data:{...event.data,stage:'outcome'}},rows,()=>style);
  };
  roll.clear=()=>{generation++;lastPublic=null;rows.clear();sequence.clear();};
  return roll;
}

// Separate the presentation clock from the reader. A burst can contain
// attack, defence, hit location and damage in one task. Do not lose the
// intervening labels, block the board, or delay any action acknowledgement.
export function rollSequence(view,roster,active,now=()=>performance.now(),flight=null){
  const pending=[];
  let timer,until=0,rolling,landing;
  function clear(){
    clearTimeout(timer);timer=null;pending.length=0;until=0;rolling=landing=null;view.clear();
  }
  const allowed=(e,rows)=>rows.has(e.actor)&&(!e.target||rows.has(e.target));
  function drain(){
    timer=null;
    if(!active()){clear();return;}
    while(pending.length){
      const wait=Math.max(until,pending[0].start)-now();
      if(wait>0){timer=setTimeout(drain,wait);return;}
      // A stalled graphics context must never lock the sequence.
      if(landing&&unpainted.has(landing)&&now()<until+400){
        timer=setTimeout(drain,16);return;
      }
      landing=null;
      const item=pending.shift(),{event,present}=item;
      const rows=roster();
      if(!allowed(event,rows))continue;
      if(flight&&event.data.stage==='result'&&!event.landed&&!(rolling&&sameRoll(rolling,event))){
        event.landed=true;
        // Transport and presentation have separate clocks. A preceding
        // card must not turn a whole burst into static numbers.
        const duration=item.duration;
        if(duration>100&&view.show(windup(event,duration),rows,present)){
          pending.unshift(item);until=now()+duration;continue;
        }
      }
      if(event.data.stage==='result'&&event.note?.text)event.localDetail=event.note.text;
      rolling=event.data.stage==='rolling'?event:null;
      if(!view.show(event,rows,present))continue;
      if(event.data.stage==='result'){
        until=now()+(flight?readMs:pending.length>3?270:510);
        landing=event;
      }
    }
  }
  function show(event,rows,present,lead=0){
    if(!active()||!allowed(event,rows))return false;
    const tail=pending.at(-1)?.event;
    if(event.data.stage==='outcome'){
      if(!tail)return view.show(event,rows,present);
      if(!sameRoll(tail,event)||tail.data.stage!=='result')return false;
      tail.data.outcome=event.data.outcome;
      return true;
    }
    // A buffered result already animates its own landing.
    if(tail&&tail.data.stage==='rolling'&&sameRoll(tail,event))pending.pop();
    // On extended reconnects discard obsolete wind-ups first. Bound the
    // backlog so old animations cannot keep the next turn waiting.
    if(!flight&&pending.length>=8){
      const winding=pending.findIndex(p=>p.event.data.stage==='rolling');
      pending.splice(Math.max(0,winding),1);
    }
    const start=now()+lead;
    const duration=flight&&event.data.stage==='result'?flight(event):0;
    // A follow-up already waiting behind a cast is part of the performance.
    // Keep its receipt, but separate it from latency to the first response.
    const queuedPresentation=Boolean(flight&&(pending.length||until>start||unpainted.has(landing)));
    pending.push({event:{...event,queuedPresentation,data:{...event.data}},present,start,
      duration});
    if(timer==null)drain();
    return true;
  }
  return {show,clear,restrict(rows){
    view.restrict(rows);
    for(let i=pending.length-1;i>=0;i--)if(!allowed(pending[i].event,rows))pending.splice(i,1);
  }};
}

// The confirmed board still owns hit reactions, damage and defeat. This
// pairs only the visible wind-up and its finish across separate messages.
export function attackReplay({start,reduced}){
  let current,timer;
  function clear(){
    const fx=current?.fx;
    current=null;clearTimeout(timer);
    try{fx?.stop();}catch{ /* detached SVG */ }
  }
  function accept(actor,target,data,recover){
    if(!actor||!target||reduced()){clear();return;}
    const match=current&&current.actor===actor.id&&current.target===target.id&&current.mode===data.kind;
    if(!data.confirmation&&(data.stage==='rolling'||recover&&data.stage==='result'&&!match)){
      clear();
      current={actor:actor.id,target:target.id,mode:data.kind,fx:start(actor,target,data.kind)};
      timer=setTimeout(clear,12000);
    }else if(!match)return;
    if(data.outcome&&(data.stage==='result'||data.stage==='outcome')){
      const fx=current.fx;
      current=null;clearTimeout(timer);fx?.finish(data.outcome);
    }
  }
  return {accept,clear,restrict(rows){
    if(current&&(!rows.has(current.actor)||!rows.has(current.target)))clear();
  }};
}
