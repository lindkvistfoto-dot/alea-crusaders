import {sessionKey,present,modelOf} from './magic-events.js';

// One active turn, one visual owner. Never postpone dice, writes, KP or
// controls. Only transient effects can wait for a frame actually on screen.
function scope(s){
  if(!s?.enabled||!s.motion)return;
  return JSON.stringify([sessionKey(s),s.fight.round_number,s.fight.active_actor_id]);
}
const visible=(s,id)=>s.actors.some(c=>c.id===id&&c.visible_to_players===true&&
  !c.state?.in_reserve&&['active','dead'].includes(c.status));
const matches=(p,row)=>p&&(!p.id||p.id===row.id)&&p.source===row.combatant_id&&
  p.target===row.target_combatant_id&&(!p.resolution||p.resolution===row.result?.resolution_id);

export function bodyAttack(actor,target,name,mode,kit){
  if(!present(target)||actor?.id===target.id)return false;
  const model=modelOf(actor);
  if(model==='evalin')return !!kit?.armed&&/^kastspjut$/iu.test(String(name).trim());
  return mode==='melee'&&(model==='fire'||model==='lyra'&&/stav/iu.test(name));
}

// Thresholds in the source clip clocks. Fire winds up to 1.36, the staff
// touches at 1.18, Evalin releases at zero. Travel contributes no contact.
export function atContact(model,pose){
  if(model==='lyra')return pose.clip==='strike'&&pose.t>=1.18;
  if(model==='fire')return pose.clip===3&&pose.t>=1.36;
  return model==='evalin'&&typeof pose.clip==='number'&&pose.clip>0&&pose.u>=(pose.clip===42?.12:0);
}
export function impactClock(view){
  let current,timer;
  function valid(p,s){
    return !!p&&p.scope===scope(s)&&visible(s,p.source)&&visible(s,p.target)&&
      (!p.id||s.actions.some(row=>row.id===p.id&&row.combatant_id===p.source&&row.player_visible===true&&
        (!row.target_combatant_id||row.target_combatant_id===p.target)&&
        (!p.resolution||!row.result?.resolution_id||row.result.resolution_id===p.resolution)));
  }
  function release(p,play){
    if(!p||p.done)return;
    p.done=true;clearTimeout(timer);
    const node=p.label;
    if(node){
      p.mask?.cancel();p.mask=null;
      if(node.isConnected){
        for(const a of node.getAnimations?.()||[]){a.currentTime=0;a.play();}
        p.resume?.(node);
      }
    }
    if(play&&p.fx)try{p.fx();}catch{} // cosmetics cannot fail an action
    p.fx=p.resume=p.label=null;
  }
  function reset(play=false){
    release(current,play&&valid(current,view()));current=null;
  }
  function watchdog(p){
    p.deadline??=performance.now()+1350;
    clearTimeout(timer);
    timer=setTimeout(()=>{if(current===p)release(p,valid(p,view()));},Math.max(0,p.deadline-performance.now()));
  }
  function reserve(s,a,b,action,directed){
    if(!scope(s)||a?.id!==s.fight.active_actor_id||!present(a)||!present(b))return false;
    const id=action?.id;
    // Only an actual attack on this board can suppress a duplicate rolling cue.
    if(id&&current?.id===id&&current.target===b.id&&valid(current,s))return true;
    reset();
    current={scope:scope(s),source:a.id,target:b.id,id,directed};
    return directed;
  }
  function allows(row){
    return !matches(current,row)||current.directed;
  }
  function impact(action,result,fx){
    const p=current;
    if(!action?.id||action.combatant_id!==p?.source||!result?.resolution_id||!result.hit_resolved||result.awaiting_parry||
       !valid(p,view())||!p.directed||p.done||p.id!==action.id||
       p.resolution&&p.resolution!==result.resolution_id)return false;
    p.resolution=result.resolution_id;p.fx=fx;watchdog(p);
    return true;
  }
  function pause(p,label){
    if(!label||p.done||p.label===label)return;
    if(p.label?.isConnected)for(const a of p.label.getAnimations?.()||[])a.play();
    p.label=label;
    if(label.style?.animationDelay.startsWith('-'))label.style.animationDelay='';
    // Do not change the SVG text or copy a paused CSS state to another hit.
    for(const a of label.getAnimations?.()||[])a.pause();
    p.mask?.cancel();
    p.mask=label.animate?.([{opacity:0},{opacity:0}],{duration:1400,fill:'both'});
    watchdog(p);
  }
  function loss(event,node,resume){
    const p=current;
    if(!valid(p,view())||!p.directed||p.done||p.target!==event.target||p.source!==event.actor||
       p.logId!=null||!(event.data>0))return;
    p.logId=event.logId;p.delta=event.data;p.resume=resume;
    pause(p,node.firstElementChild);
  }
  function redraw(s){
    const p=current;
    if(!p)return;
    if(!valid(p,s))return reset();
    if(p.done||!p.directed||!p.delta)return;
    const token=s.root?.querySelector('[data-token-id="'+CSS.escape(String(p.target))+'"]');
    const label=token?.querySelector('.combat-indicator-loss-anchor text');
    if(label?.textContent==='−'+p.delta+' KP'&&(!label.nextElementSibling||p.logId!=null))pause(p,label);
  }
  function begin(s,row){
    if(!scope(s)||!row?.result?.resolution_id||row.player_visible!==true||row.action_type!=='attack'||!allows(row))return;
    if(current&&current.scope!==scope(s))reset();
    if(!matches(current,row)){
      reset();
      current={scope:scope(s),source:row.combatant_id,target:row.target_combatant_id,directed:true};
    }
    const p=current,d=row.result.damage;
    p.id=row.id;p.resolution=row.result.resolution_id;
    const delta=d?.kp_before-d?.kp_after;
    if(p.delta&&p.delta!==delta)release(p,valid(p,s));
    if(delta>0&&d.net_damage>0&&!d.spell_damage)p.delta=delta;
    redraw(s);
    return p;
  }
  function contact(p){
    if(p&&p===current&&!p.done)release(p,valid(p,view()));
  }
  return {reserve,allows,impact,begin,contact,redraw,reset,loss};
}
