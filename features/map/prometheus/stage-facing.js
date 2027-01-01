import {impactOf} from './strike-reaction.js';
import {present,sessionKey} from './magic-events.js';
import {failedParryItem,matchesParry} from './events.js';
import {routePose} from './combat-route.js';

const facing=(a,b)=>Math.atan2(b.x-a.x,b.y-a.y);
const distance=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
const turnDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));

// Offsets on the already running attacker clip, in milliseconds.
export function guardContact({model,cue}){
  if(model==='lyra'&&cue.clip==='strike')return 1.18*1460/2.52;
  if(model==='lyra'&&cue.success)return (2.88-(cue.prepared?2.45:0))*1000/2.06;
  if(model==='fire'&&cue.clip===3)return (cue.end-cue.start)*1.36/3;
  if(model==='evalin'&&typeof cue.clip==='number')return (cue.end-cue.start)*(cue.clip===42?1.33:1.21)/2.58;
}

// Match the guard's authored contact to the weapon, not the action's
// arrival at this client. Only use melee cues already accepted for playback.
// The projectile, defeat animation and impact clock remain the sole owners
// of their respective events. This function never starts or releases one.
function guardResponse(attacker,guard,s,now){
  const cue=attacker.cue;
  if(guard.model!=='guard'||!cue?.rowId||cue.source!==attacker.id||
     !cue.resolution||guard.id!==cue.target||now<cue.start||now>=cue.end)return;
  const row=s.actions.find(a=>a.id===cue.rowId&&a.combat_id===s.fight.id&&
    a.round_number===s.fight.round_number&&a.action_type==='attack'&&
    a.combatant_id===attacker.id&&a.target_combatant_id===guard.id&&
    a.player_visible===true&&a.status==='resolved'&&a.result?.resolution_id===cue.resolution);
  const r=row?.result;
  if(!r||r.hit_resolved!==true||r.awaiting_parry!==false||r.attack_mode!=='melee'||
     typeof r.success!=='boolean'||r.outcome==='fumble'||!matchesParry(row,s.actions))return;
  const contact=cue.clip!==42&&guardContact(attacker);
  if(!(contact>0))return;
  const parry=r.success&&r.parry_decision==='parried'&&r.parry?.success===true;
  const item=parry?r.parry.item_kind:failedParryItem(r);
  const equipped=(item==='shield'||item==='weapon')&&
    (guard.kit?.endsWith('dual')||guard.kit?.endsWith(item));
  if(r.damage?.defeated||guard.kind==='down'){
    // A companion's fatal blow already drives the solo fall clock.
    // Decorate that pose only, never restart it or replace its hit zone.
    if(!parry&&equipped&&guard.target&&guard.kind==='down'&&
       r.damage?.defeated===true&&r.damage.kp_after===0&&r.damage.net_damage>0){
      guard.attemptedParry=true;guard.parryItem=item;
    }
    return;
  }
  if(parry){
    if(r.damage||!equipped)return;
  }else if(r.success){
    if(r.parry_decision==='parried'||r.parry?.success||!(r.damage?.net_damage>=0))return;
  }else if(r.damage||r.parry||r.outcome!=='fail')return;
  const elapsed=now-cue.start,beat=parry?1.30:1.343;
  const recovery=Math.min(1450,cue.end-cue.start)-contact;
  if(recovery<=0||elapsed>contact+recovery)return;
  if(parry)guard.defense=item;
  else if(r.success){
    if(equipped){guard.attemptedParry=true;guard.parryItem=item;}
    if(r.damage.net_damage===0)guard.defense='armor';
    guard.impact=impactOf(row);
    guard.hitZone=r.hit_location?.key;
  }
  guard.kind=parry?'parry':r.success?'hit':'miss';
  guard.beat=beat;
  guard.t=elapsed<contact?beat*elapsed/contact:beat+(3.14-beat)*(elapsed-contact)/recovery;
  guard.target=true;
}

// Resolve from the actor list which survived the visibility and model
// filters. No peeking at the unprojected roster for a closer opponent.
// Frame objects are transient. Keep only the heading, glance and partner id.
export function stageFacing(){
  let scope;
  const previous=new Map(),sides=new Map(),live=new Map();
  function remember(p,now){
    let state=previous.get(p.id);
    if(!state){state={};previous.set(p.id,state);}
    state.angle=p.angle;state.look=p.gait?.look;state.partner=p.partnerId;state.time=now;
    state.walk=p.travel?.visualClock?.walk;
    state.walkTime=state.walk?.time;
  }
  function opponents(a,b){
    return !!a&&!!b&&a!==b&&sides.get(a.id)!==sides.get(b.id);
  }
  function clearFrame(){
    sides.clear();live.clear();
  }
  function orient(items,s,duel,now){
    const key=sessionKey(s);
    if(scope!==key){previous.clear();scope=key;}
    // Build fresh membership without allocating pairs, filtered arrays or
    // new heading records for every visible model on every animation frame.
    for(const actor of s.actors)if(present(actor))sides.set(actor.id,actor.side);
    for(const item of items)if(sides.has(item.id))live.set(item.id,item);
    for(const id of previous.keys())if(!live.has(id))previous.delete(id);
    const active=live.get(s.fight.active_actor_id);
    let a=active,b;
    // Lock an observed action before consulting the next UI selection.
    for(const p of live.values()){
      if(!p.cue?.rowId||p.cue.source!==active?.id)continue;
      b=live.get(p.cue.target);
      if(opponents(a,b)){
        guardResponse(a,b,s,now);
        break;
      }
    }
    if(!opponents(a,b))b=live.get(s.focus);
    if(!opponents(a,b)||s.planning)a=b=null;
    for(const p of items){
      if(duel?.solo&&p.id===duel.victim&&active&&active.id===duel.source){
        guardResponse(active,p,s,now);
      }
      if(duel?.solo&&p.id===duel.source){
        p.partnerId=duel.victim;
        p.angle=duel.bearing+Math.PI;
        if(p.data)p.data.angle=p.angle;
        remember(p,now);
        continue;
      }
      if(duel?.row&&(duel.a.id===p.id||duel.b.id===p.id)){
        p.partnerId=p.id===duel.a.id?duel.b.id:duel.a.id;
        remember(p,now);
        continue;
      }
      if(!live.has(p.id)||duel?.kind==='rise'&&duel.b.id===p.id)continue;
      const last=previous.get(p.id);
      const step=p.travel&&routePose(p,now);
      // The board itself is clipped by discovery. A glance rendered by
      // the close-up camera must not reveal a rival outside that clip.
      const visible=step&&s.cameraVisible;
      let partner=p===a?b:p===b?a:null;
      if(partner&&visible&&!visible(partner))partner=null;
      if(!partner){
        const prior=live.get(last?.partner);
        if(opponents(p,prior)&&(!visible||visible(prior)))partner=prior;
        let best=partner?distance(p,partner):Infinity;
        for(const candidate of live.values()){
          if(!opponents(p,candidate))continue;
          const d=distance(p,candidate);
          // Keep the previous choice for equal-range hexes and tiny
          // changes during walking or hover animation.
          if(d+Math.max(1e-5,p.r*.025)<best&&(!visible||visible(candidate))){
            partner=candidate;best=d;
          }
        }
      }
      p.partnerId=partner?.id;
      if(step||!p.cue||p.cue.rowId&&partner&&p.cue.source===a?.id){
        const goal=step?step.heading:partner?facing(p,partner):last?.angle??0;
        // The lens and board see the same capped step after a busy frame.
        // Never rotate a whole wall-clock gap while the feet were paused.
        const walk=step&&p.travel.visualClock?.walk;
        const dt=walk?Math.max(0,walk.time-(last?.walk===walk?last.walkTime:0)):
          last?Math.max(0,now-last.time):0;
        const max=dt*(walk ? .009 : step ? .022 : .013);
        const delta=last?turnDelta(last.angle,goal):0;
        // An actual weapon or cast has to meet its anchor, even after
        // a missed visual frame. Ease idle turns around the shorter arc.
        p.angle=last&&Math.abs(delta)>max&&(step||!p.cue&&!p.target)?
          last.angle+Math.sign(delta)*max:goal;
        if(step){
          p.gait=step.gait;
          if(partner){
            // Avoid snapping the head across its full range when a rival
            // passes behind the walker or another threat becomes closer.
            const look=Math.max(-.42,Math.min(.42,turnDelta(p.angle,facing(p,partner))));
            const rate=last?.look==null?1:1-Math.exp(-dt/65);
            p.gait.look=look*rate+(last?.look??0)*(1-rate);
          }
          if(p.data)p.data={...p.data,angle:p.angle,gait:p.gait};
        }else if(p.data)p.data.angle=p.angle;
      }
      remember(p,now);
    }
    return items;
  }
  function frame(items,s,duel,now){
    try{return orient(items,s,duel,now);}
    finally{clearFrame();}
  }
  frame.reset=()=>{scope=undefined;previous.clear();};
  return frame;
}
