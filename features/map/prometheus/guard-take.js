import {impactOf} from './strike-reaction.js';
import {failedParryItem,guard,matchesParry,shortSword} from './events.js';
import {modelOf} from './magic-events.js';
import {groundVisual} from './layer.js';

const speed=.00165;
export function guardTarget(s,a,b,name,mode,fallen=false){
  if(mode!=='melee'||!shortSword(name)||!guard(a)||a.status!=='active'||
     a.id!==s.fight.active_actor_id||!b||a.id===b.id)return;
  const model=modelOf(b,s.fight.round_number);
  if(model==='fire'&&!(fallen?s.visibleFallenFire?.(b.id)===true:s.visibleFire?.(b.id)))return;
  return model;
}

function outcome(r){
  if(r.hit_resolved!==true||r.awaiting_parry!==false)return;
  if(r.success===false&&['fail','fumble'].includes(r.outcome)&&!r.parry)return 'miss';
  if(r.success!==true)return;
  if(r.parry_decision==='parried')return r.parry?.success===true&&!r.damage?'parry':undefined;
  if(r.parry_decision==='failed'&&r.parry?.success!==false)return;
  if(r.parry?.success)return;
  const d=r.damage;
  if(d?.defeated===false&&d.net_damage>=0)return 'hit';
  if(d?.defeated===true&&d.kp_after===0&&Number.isFinite(d.kp_before)&&d.kp_before>0&&
     Number.isFinite(d.net_damage)&&d.net_damage>=d.kp_before&&!d.spell_damage)return 'hit';
}

// A lethal attack replaces the live token immediately. A short-lived
// presentation copy may finish the interception only if both participants
// were drawn together on this turn, at these cells. Never resurrect a rig
// on a cold view, a hidden target, an expired summon or a replay.
function targetModel(s,a,b,r){
  const fallen=r.damage?.defeated===true&&r.success===true;
  if(fallen){
    if(b?.status!=='dead'||b.current_kp!==0)return;
    b={...b,status:'active',current_kp:r.damage.kp_before};
  }
  return guardTarget(s,a,b,r.weapon_name,r.attack_mode,fallen);
}
function confirmedAttack(s,take){
  return s.actions.find(r=>r.id===take.row.id&&r.action_type==='attack'&&r.status==='resolved'&&r.player_visible===true&&
    r.combat_id===s.fight.id&&r.round_number===s.fight.round_number&&r.combatant_id===take.source&&
    r.target_combatant_id===take.victim&&r.result?.resolution_id===take.resolution);
}

// Use the very same strike clock on both rigs. Evalin braces at u=.36,
// the fire defence and recoil peak at .90s and .78s in their source clips.
// These per-frame poses never alter a combatant, its gear or the spell clock.
function defend(b,take){
  if(!b.data)return;
  b.data={...b.data,angle:b.angle};
  if(take.kind==='miss')return;
  const block=take.kind==='parry',armor=b.defense==='armor';
  const dt=(take.t-take.beat)/speed;
  const failed=b.attemptedParry;
  if(b.model==='lyra'){
    // Keep breathing and cloak motion on the original clock. This overlay
    // moves the staff and its entire hand chain in both combat and MAX.
    b.data.staffDefence={dt,block,failed,armor};
  }else if(b.model==='evalin'){
    b.data.attemptedParry=failed;b.data.armoredHit=armor;
    const u=.36+dt/970;
    b.data.clip=u>=0&&u<1?(block?'block':'hit'):0;
    b.data.u=b.data.clip?u:0;
  }else if(b.model==='fire'){
    b.data.attemptedParry=failed;b.data.armoredHit=armor;
    const t=block ? .90+dt*3/1480 : .78+dt*2.5/1240;
    b.data.clip=t>=0&&t<(block?3:2.5)?(block?4:5):0;
    b.data.t=b.data.clip?t:(b.data.time??0)%5;
  }
}

// Guard -> companion is neither an Astrid duel nor an outgoing companion
// clip. Keep one public resolution per strike, never infer a hit from KP.
export function guardTakes(clock){
  let epoch,current,submitted,turn;
  const seen=new Set(),pending=[],lit=new Map();
  function reset(){epoch=current=submitted=turn=null;seen.clear();lit.clear();pending.length=0;}
  function observe(s){
    const key=JSON.stringify([s.fight.id,s.viewer,s.fight.round_number]);
    const seed=epoch!==key;
    if(seed){reset();epoch=key;}
    for(const row of s.actions||[]){
      const r=row.result;
      if(row.combat_id!==s.fight.id||row.round_number!==s.fight.round_number||
        row.action_type!=='attack'||row.status!=='resolved'||!row.id||!r?.resolution_id||
        !r.hit_resolved||r.awaiting_parry!==false||seen.has(r.resolution_id))continue;
      seen.add(r.resolution_id);
      if(seed||row.player_visible!==true||!s.enabled||!s.motion||s.planning)continue;
      const a=s.actors.find(p=>p.id===row.combatant_id),b=s.actors.find(p=>p.id===row.target_combatant_id);
      const model=targetModel(s,a,b,r),kind=outcome(r);
      if(!model||!kind)continue;
      let fallen,summon;
      if(b.status==='dead'){
        const shown=(c,key)=>submitted?.find(p=>p.id===c.id&&p.model===key&&p.shown&&
          p.column===c.q&&p.row===c.r&&!p.moving&&!p.fallingCompanion);
        const prior=shown(b,model);
        if(turn!==a.id||!shown(a,'guard')||!prior?.data||prior.cue||
           prior.data.clip!==(model==='lyra'?'idle':0))continue;
        if(model==='fire'){
          summon=b.state?.summoning_action_id;
          if(!summon||lit.get(b.id)?.summon!==summon)continue;
        }
        fallen={id:b.id,model,scale:prior.scale,data:{...prior.data},fallingCompanion:true};
      }
      pending.push({row,kind,model,victim:b.id,beat:1.30,source:a.id,viewer:s.viewer,fallen,summon,
        cells:[a.q,a.r,b.q,b.r],resolution:r.resolution_id});
    }
  }
  function companion(s,map,now){
    const take=current||pending[0];
    if(!take?.fallen)return;
    take.waitingAt=undefined;
    if(!s.enabled||!s.motion||s.planning||s.viewer!==take.viewer)return;
    // Hand back to the standard defeated token while still in recoil.
    take.expires??=now+4000;
    if(now>=take.expires||take.t>=take.beat+.48)return;
    const row=confirmedAttack(s,take),r=row?.result;
    const a=s.actors.find(p=>p.id===take.source),b=s.actors.find(p=>p.id===take.victim);
    if(!r?.damage?.defeated||outcome(r)!=='hit'||targetModel(s,a,b,r)!==take.model||
       (take.summon&&take.summon!==b.state?.summoning_action_id)||clock?.allows?.(row)===false||
       [a.q,a.r,b.q,b.r].some((v,i)=>v!==take.cells[i]))return;
    const from=groundVisual(map,a.id),visual=groundVisual(map,b.id,false,true);
    const visible=(id,node)=>node?.isConnected&&(!s.cameraVisible||
      s.cameraVisible({id,visual:node,x:+node.dataset.x,y:+node.dataset.y}));
    if(!visible(a.id,from)||!visible(b.id,visual))return;
    if(!matchesParry(row,s.actions)){
      // A split read may deliver the reaction later. Never put the rig
      // back on screen until both public rows agree. A revoked or wrong
      // reaction, or one lost after playback starts, cancels the take.
      if(take.t===undefined&&!s.actions.some(p=>p.id===r.parry_action_id))take.waitingAt=now;
      return;
    }
    return {...take.fallen,visual,data:{...take.fallen.data}};
  }
  function frame(s,items,now,busy,lensOnly=false){
    if(lensOnly&&current?.t==null)return;
    if(!s.enabled||s.planning||!s.motion){current=null;pending.length=0;return;}
    current??=pending.shift();
    if(!current)return;
    const take=current;
    if(take.fallen&&take.waitingAt===now)return;
    const confirmed=confirmedAttack(s,take);
    // A public miss may still carry hit fields from a previous roll. Keep
    // those out of the KP gate, contact clock and lens without editing the log.
    const result=confirmed?.result;
    const row=take.kind==='miss'&&(result?.damage||result?.hit_location)?
      {...confirmed,result:{...result,damage:undefined,hit_location:undefined}}:confirmed;
    const a=items.find(p=>p.id===take.source),b=items.find(p=>p.id===take.victim);
    const source=s.actors.find(p=>p.id===take.source),victim=s.actors.find(p=>p.id===take.victim);
    if(!row||s.viewer!==take.viewer||outcome(row.result)!==take.kind||
      targetModel(s,source,victim,row.result)!==take.model||!!take.fallen!==!!b?.fallingCompanion||
      a?.model!=='guard'||b?.model!==take.model||
      s.cameraVisible&&(!s.cameraVisible(a)||!s.cameraVisible(b))||
      [a.column,a.row,b.column,b.row].some((v,i)=>v!==take.cells[i])){
      current=null;return;
    }
    // The companion observer can publish a hit/block for this very strike.
    // Waiting for that reaction to end delayed the guard's swing by up to
    // 1.48s. A move, a cast or a different resolution still owns its pose.
    const reaction=b.cue&&b.cue.rowId===row.id&&b.cue.resolution===take.resolution&&
      b.cue.source===take.source&&b.cue.target===take.victim&&
      (b.model==='evalin'&&['hit','block'].includes(b.cue.clip)||b.model==='fire'&&[4,5].includes(b.cue.clip));
    if(reaction){
      b.cue=null;
      if(b.data)b.data=b.model==='evalin'?{...b.data,clip:0,u:0}:{...b.data,clip:0,t:(b.data.time??0)%5};
    }
    const r=row.result,response=r.parry_action_id&&s.actions.find(p=>p.id===r.parry_action_id);
    if((r.parry_action_id&&!response)||(Number.isFinite(r.damage?.kp_after)&&victim.current_kp!==r.damage.kp_after)){
      take.until??=now+4000;
      if(take.t!==undefined||now>=take.until)current=null;
      return;
    }
    if((response&&!matchesParry(row,s.actions))||(take.until!=null&&now>=take.until)){current=null;return;}
    take.until=undefined;
    if(busy||a.moving||b.moving||b.cue){take.last=now;return;}
    take.row=row;
    if(take.t===undefined){
      if(clock?.allows?.(row)===false){current=null;return;}
      take.contact=clock?.begin?.(s,row);
    }
    const elapsed=Math.max(0,Math.min(50,now-(take.last??now)));
    take.last=now;
    const next=(take.t||0)+elapsed*speed;
    // A lens-only pulse can approach contact. Only a submitted map pose
    // releases that contact, even after several missed submissions.
    const crossing=(take.t??0)<take.beat&&next>=take.beat;
    const held=take.t===take.beat&&!!take.contact;
    if(held&&now-take.arrived>1200){current=null;return;}
    if(crossing&&!lensOnly)take.arrived=now;
    take.t=crossing?(lensOnly?take.beat-.001:take.beat):held?take.beat:next;
    if(take.t>=3.14){current=null;return;}
    const angle=Math.atan2(b.x-a.x,b.y-a.y);
    Object.assign(a,{incoming:true,t:take.t,angle,kind:take.kind,beat:take.beat,active:true});
    // Meet the raised spear at its shaft. A missed guard leaves the
    // shorter defender's torso open a little further down the arc.
    if(b.model==='evalin')a.lowCut=take.kind==='parry'?.26:.36;
    Object.assign(b,{attemptedParry:take.kind==='hit'&&!!failedParryItem(r),target:true,t:take.t,angle:angle+Math.PI,kind:take.kind,beat:take.beat,
      hitZone:take.kind==='hit'?row.result.hit_location?.key:undefined,
      defense:take.kind==='hit'&&!row.result.damage.net_damage?'armor':null});
    if(take.kind==='hit')b.impact=impactOf(row);
    defend(b,take);
    const lean=Math.sin(Math.PI*Math.min(1,take.t/2.6))*.17*a.r;
    a.dx=lean*Math.sin(angle);a.dy=lean*Math.cos(angle);
    return take;
  }
  function painted(take,ready,s){
    submitted=ready;
    if(turn!==s?.fight.active_actor_id)lit.clear();
    turn=s?.fight.active_actor_id;
    // The summon loses its light when it dies. Record only a live flame
    // actually submitted while visible. Cache discovery for this stationary
    // token and turn. The current defeated token is checked on every draw.
    if(turn)for(const p of ready){
      if(p.model!=='fire')continue;
      if(!p.shown||p.moving||p.fallingCompanion||!s.visibleFire?.(p.id)){
        lit.delete(p.id);continue;
      }
      const last=lit.get(p.id);
      if(last&&last.visual===p.visual&&last.x===p.x&&last.y===p.y)continue;
      const actor=s.actors.find(c=>c.id===p.id),summon=actor?.state?.summoning_action_id;
      if(summon&&modelOf(actor,s.fight.round_number)==='fire'&&s.cameraVisible?.(p))
        lit.set(p.id,{visual:p.visual,x:p.x,y:p.y,summon});
      else lit.delete(p.id);
    }
    if(!take?.contact||take!==current||take.t<take.beat||
       !ready.some(p=>p.id===take.source&&p.shown)||!ready.some(p=>p.id===take.victim&&p.shown))return;
    clock.contact(take.contact);
    take.contact=null;
  }
  return {observe,frame,painted,companion,reset};
}
