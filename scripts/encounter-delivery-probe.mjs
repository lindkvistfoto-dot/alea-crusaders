// Passive Playwright probe. Arm on already open, same-host DEV encounter
// frames before a single isolated action. Never submits a click or an RPC.
// One observer per relevant viewer, including two sessions of the same user.
export function summarizeDelivery(start,frames,limit=6500){
  if(!frames.length||!Number.isFinite(start))throw Error('Missing click or viewers');
  const times=frames.map(t=>Number.isFinite(t)&&t>=start&&t-start<=limit?t-start:null);
  const missing=times.filter(t=>t===null).length;
  const last=missing?null:Math.max(...times);
  return {clients:times.length,missing,firstMs:missing===times.length?null:Math.min(...times.filter(t=>t!==null)),
    lastMs:last,within300:last!==null&&last<=300};
}

function observe({expected,selector,limit}){
  if(window.ALEA_SUPABASE_CONFIG?.name!=='development'||document.hidden||window.aleaDeliveryProbe)
    throw Error('Expected one visible DEV encounter per frame');
  // performance.timeOrigin + now is comparable between contexts of the
  // same browser. It must not be used to compare separate devices.
  const now=()=>performance.timeOrigin+performance.now();
  let resolve,raf,timer,first=false;
  const promise=new Promise(r=>{resolve=r;});
  const stop=value=>{
    cancelAnimationFrame(raf);clearTimeout(timer);
    document.removeEventListener('click',click,true);
    document.removeEventListener('visibilitychange',hide);
    resolve(value);
  };
  function hide(){if(document.hidden)stop(null);}
  function click(e){
    if(e.isTrusted&&e.target.closest?.(selector))stop(now());
  }
  const visible=el=>{
    if(!el?.isConnected||!el.checkVisibility({opacityProperty:true,visibilityProperty:true}))return false;
    const r=el.getBoundingClientRect();
    return r.width>0&&r.height>0&&r.top<innerHeight&&r.left<innerWidth&&r.right>0&&r.bottom>0;
  };
  const initialToken=expected?.kind==='move'?
    document.querySelector('#combatPage [data-token-id="'+CSS.escape(expected.actor)+'"]'):null;
  function correct(checkOld=false){
    const e=expected;
    if(document.hidden||typeof activeCombat==='undefined'||!activeCombat||activeCombat.id!==e.fight)return false;
    if(e.kind==='dice'){
      const card=document.querySelector('#combatDiceLayer [role="status"]');
      const dice=card?.children[1]?.querySelectorAll('span');
      return visible(card)&&card.firstElementChild.textContent===e.title&&dice?.length===e.faces.length&&
        e.faces.every(([s,v],i)=>Number(dice[i].firstChild.textContent)===v&&dice[i].lastChild.textContent==='T'+s)&&
        card.lastElementChild.textContent===e.outcome;
    }
    const token=document.querySelector('#combatPage [data-token-id="'+CSS.escape(e.actor)+'"]');
    const actor=combatants.find(a=>a.id===e.actor);
    if(!actor||!visible(token))return false;
    if(e.kind==='move')return (checkOld||token!==initialToken)&&actor.q===e.q&&actor.r===e.r&&Number(actor.movement_remaining)===e.remaining&&
      !token.getAnimations().some(a=>a.playState==='running'||a.pending);
    if(e.kind==='turn'){
      const badges=[...document.querySelectorAll('#combatPage .combat-active-turn-badge')].filter(visible);
      return activeCombat.active_actor_id===e.actor&&activeCombat.round_number===e.round&&badges.length===1&&
        token.contains(badges[0])&&!badges[0].closest('[data-direct-turn]');
    }
    if(e.kind==='loss'){
      const bar=token.querySelector('.combat-indicator-status');
      return visible(bar)&&combatIndicatorSnapshot?.seen.has(e.logId)&&
        bar.getAttribute('aria-label')?.split(' · ')[0]===e.vitals;
    }
    return false;
  }
  function frame(){
    try{
      const matches=correct();
      if(matches&&first)return stop(now());
      first=matches;
      raf=requestAnimationFrame(frame);
    }catch{stop(null);}
  }
  if(selector)document.addEventListener('click',click,true);
  else if(correct(true))throw Error('Expected result already visible before click');
  else raf=requestAnimationFrame(frame);
  document.addEventListener('visibilitychange',hide);
  timer=setTimeout(()=>stop(null),limit);
  window.aleaDeliveryProbe={promise,dispose(){stop(null);delete window.aleaDeliveryProbe;}};
}

export async function armDelivery({sender,viewers,selector,expected,limit=6500}){
  const frames=[...viewers,sender];
  if(!selector||!viewers.length||!expected.fight||!['turn','move','loss','dice'].includes(expected.kind)||
     new Set(frames).size!==frames.length||frames.some(f=>f.page().context().browser()!==sender.page().context().browser()))
    throw Error('Select distinct, same-browser encounter frames');
  const armed=[];
  const dispose=()=>Promise.all(armed.map(f=>f.evaluate(()=>window.aleaDeliveryProbe?.dispose()).catch(()=>{})));
  try{
    for(const f of frames){
      await f.evaluate(observe,{expected:f===sender?null:expected,selector:f===sender?selector:null,limit});
      armed.push(f);
    }
    return async()=>{
      try{
        const [start,...times]=await Promise.all([sender,...viewers].map(f=>
          f.evaluate(()=>window.aleaDeliveryProbe.promise).catch(()=>null)));
        return summarizeDelivery(start,times,limit);
      }finally{await dispose();}
    };
  }catch(error){await dispose();throw error;}
}
