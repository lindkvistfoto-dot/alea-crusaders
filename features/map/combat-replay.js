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

export function paintReplay(card,event,style,reduced){
  const rolling=event.data.stage==='rolling';
  try{
    const audio=window.parent?.aleaAudio||window.aleaAudio;
    audio?.play(rolling?'dice.roll':'dice.land');
  }catch{ /* Sound is optional. */ }
  if(reduced())return;
  const entries=replayEntries(event.data,style.themeColor);
  if(!entries.length)return;
  const host=document.createElement('div');
  host.style.cssText='display:flex;justify-content:center;max-width:100%;width:'+entries.length*86+'px;margin:auto;pointer-events:none';
  host.className='combat-replay-dice';
  card.insertBefore(host,card.children[1]);
  let stopped=false,release;
  import('../../src/features/dice/initiative/scene.js').then(scene=>{
    if(stopped||!host.isConnected||document.hidden||reduced())return;
    release=scene.replayDice(host,entries,rolling);
  }).catch(()=>{ /* The validated result remains readable without WebGL. */ });
  return ()=>{stopped=true;release?.();};
}

const sameRoll=(a,b)=>a.actor===b.actor&&(a.target??null)===(b.target??null)&&
  a.data.kind===b.data.kind&&!!a.data.confirmation===!!b.data.confirmation;

// Separate the presentation clock from the reader. A burst can contain
// attack, defence, hit location and damage in one task. Do not lose the
// intervening labels, block the board, or delay any action acknowledgement.
export function rollSequence(view,roster,active,now=()=>performance.now()){
  const pending=[];
  let timer,until=0;
  function clear(){
    clearTimeout(timer);timer=null;pending.length=0;until=0;view.clear();
  }
  const allowed=(e,rows)=>rows.has(e.actor)&&(!e.target||rows.has(e.target));
  function drain(){
    timer=null;
    if(!active()){clear();return;}
    while(pending.length){
      const wait=until-now();
      if(wait>0){timer=setTimeout(drain,wait);return;}
      const {event,present}=pending.shift();
      const rows=roster();
      if(!allowed(event,rows)||!view.show(event,rows,present))continue;
      if(event.data.stage==='result')until=now()+(pending.length>3?270:510);
    }
  }
  function show(event,rows,present){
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
    if(pending.length>=8){
      const winding=pending.findIndex(p=>p.event.data.stage==='rolling');
      pending.splice(Math.max(0,winding),1);
    }
    pending.push({event:{...event,data:{...event.data}},present});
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
