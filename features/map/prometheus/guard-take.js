import {guard,shortSword} from './events.js';
import {modelOf} from './magic-events.js';

const speed=.00165;
export function guardTarget(s,a,b,name,mode){
  if(mode!=='melee'||!shortSword(name)||!guard(a)||a.status!=='active'||
     a.id!==s.fight.active_actor_id||!b||a.id===b.id)return;
  const model=modelOf(b,s.fight.round_number);
  if(model==='fire'&&!s.visibleFire?.(b.id))return;
  return model;
}

function outcome(r){
  if(r.hit_resolved!==true||r.awaiting_parry!==false)return;
  if(r.success===false&&['fail','fumble'].includes(r.outcome)&&!r.parry)return 'miss';
  if(r.success!==true)return;
  if(r.parry_decision==='parried')return r.parry?.success===true&&!r.damage?'parry':undefined;
  if(!r.parry?.success&&r.damage?.defeated===false&&r.damage.net_damage>=0)return 'hit';
}

// A reaction reference can arrive before the corresponding public row.
// Validate the pairing again after redraw, including failed parries.
function agrees(row,response){
  const parry=row.result.parry,r=response?.result;
  return response?.combat_id===row.combat_id&&response.round_number===row.round_number&&
    response.player_visible===true&&response.action_type==='parry'&&response.status==='resolved'&&
    response.combatant_id===row.target_combatant_id&&response.target_combatant_id===row.combatant_id&&
    r?.reaction_to_action_id===row.id&&typeof parry?.success==='boolean'&&r.success===parry.success&&
    r.item_kind===parry.item_kind&&(!r.item_key||!parry.item_key||r.item_key===parry.item_key);
}

// Use the very same strike clock on both rigs. Evalin braces at u=.36,
// the fire defence and recoil peak at .90s and .78s in their source clips.
// These per-frame poses never alter a combatant, its gear or the spell clock.
function defend(b,take){
  if(!b.data)return;
  b.data={...b.data,angle:b.angle};
  if(take.kind==='miss')return;
  const block=take.kind==='parry'||b.defense==='armor';
  const dt=(take.t-take.beat)/speed;
  if(b.model==='evalin'){
    const u=.36+dt/970;
    b.data.clip=u>=0&&u<1?(block?'block':'hit'):0;
    b.data.u=b.data.clip?u:0;
  }else if(b.model==='fire'){
    const t=block ? .90+dt*3/1480 : .78+dt*2.5/1240;
    b.data.clip=t>=0&&t<(block?3:2.5)?(block?4:5):0;
    b.data.t=b.data.clip?t:(b.data.time??0)%5;
  }
}

// Guard -> companion is neither an Astrid duel nor an outgoing companion
// clip. Keep one public resolution per strike, never infer a hit from KP.
export function guardTakes(clock){
  let epoch,current;
  const seen=new Set(),pending=[];
  function reset(){epoch=current=null;seen.clear();pending.length=0;}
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
      const model=guardTarget(s,a,b,r.weapon_name,r.attack_mode),kind=outcome(r);
      if(model&&kind)pending.push({row,kind,model,victim:b.id,beat:1.30,source:a.id,viewer:s.viewer,
        cells:[a.q,a.r,b.q,b.r],resolution:r.resolution_id});
    }
  }
  function frame(s,items,now,busy,lensOnly=false){
    if(lensOnly&&current?.t==null)return;
    if(!s.enabled||s.planning||!s.motion){current=null;pending.length=0;return;}
    current??=pending.shift();
    if(!current)return;
    const take=current;
    const confirmed=s.actions.find(r=>r.id===take.row.id&&r.action_type==='attack'&&r.status==='resolved'&&r.player_visible===true&&
      r.combat_id===s.fight.id&&r.round_number===s.fight.round_number&&r.combatant_id===take.source&&
      r.target_combatant_id===take.victim&&r.result?.resolution_id===take.resolution);
    // A public miss may still carry hit fields from a previous roll. Keep
    // those out of the KP gate, contact clock and lens without editing the log.
    const result=confirmed?.result;
    const row=take.kind==='miss'&&(result?.damage||result?.hit_location)?
      {...confirmed,result:{...result,damage:undefined,hit_location:undefined}}:confirmed;
    const a=items.find(p=>p.id===take.source),b=items.find(p=>p.id===take.victim);
    const source=s.actors.find(p=>p.id===take.source),victim=s.actors.find(p=>p.id===take.victim);
    if(!row||s.viewer!==take.viewer||outcome(row.result)!==take.kind||
      guardTarget(s,source,victim,row.result.weapon_name,row.result.attack_mode)!==take.model||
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
    if((response&&!agrees(row,response))||(take.until!=null&&now>=take.until)){current=null;return;}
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
    Object.assign(b,{target:true,t:take.t,angle:angle+Math.PI,kind:take.kind,beat:take.beat,
      hitZone:take.kind==='hit'?row.result.hit_location?.key:undefined,
      defense:take.kind==='hit'&&!row.result.damage.net_damage?'armor':null});
    defend(b,take);
    const lean=Math.sin(Math.PI*Math.min(1,take.t/2.6))*.17*a.r;
    a.dx=lean*Math.sin(angle);a.dy=lean*Math.cos(angle);
    return take;
  }
  function painted(take,ready){
    if(!take?.contact||take!==current||take.t<take.beat||
       !ready.some(p=>p.id===take.source&&p.shown)||!ready.some(p=>p.id===take.victim&&p.shown))return;
    clock.contact(take.contact);
    take.contact=null;
  }
  return {observe,frame,painted,reset};
}
