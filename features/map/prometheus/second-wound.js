// Anatomical names, before the rig applies its equipment-specific mirroring.
const zones={
  head:'Huvud',chest:'Bröstkorg',abdomen:'Mage',right_arm:'Höger arm',
  left_arm:'Vänster arm',right_leg:'Höger ben',left_leg:'Vänster ben'
};
const points=value=>Number.isFinite(value)&&value>=0?value:undefined;
const visible=c=>c?.status==='active'&&c.visible_to_players===true&&!c.state?.in_reserve;

// Only the two already visible principals can supply a shot. The board owns
// the contact and recovery clocks, including the shorter guardResponse clips.
export function woundShot(s,[a,b],cue){
  if(!b?.target||b.kind!=='hit'||b.defense==='armor'||!a||
     !Number.isFinite(b.beat)||!Number.isFinite(b.t))return null;
  const start=b.beat+.40;
  if(!(b.beat>0&&b.t>=start&&b.t<3.14))return null;

  // Astrid's duel is a board cue. Lyra, Evalin and the elemental instead
  // carry a reference to the same public action on the attacking pose.
  let id,resolution;
  if(cue){
    if(cue.kind!=='hit'||cue.victim!==b.id)return null;
    id=cue.row?.id;resolution=cue.row?.result?.resolution_id;
  }else{
    const ref=a.cue;
    if(!ref||b.model!=='guard'||ref.source!==a.id||ref.target!==b.id||ref.clip===42)return null;
    id=ref.rowId;resolution=ref.resolution;
  }
  const shot=confirmedWound(s,a,b,id,resolution,b.hitZone);
  if(shot)shot.progress=(b.t-start)/(3.14-start);
  return shot;
}

// Revalidate the same resolution against the current public board even
// after its presentation pose has returned to idle. Never replay a log.
export function confirmedWound(s,a,b,id,resolution,key){
  if(!id||!resolution||!a?.shown||!b?.shown||a.id===b.id||
     !['astrid','guard','lyra','evalin'].includes(b.model)||typeof key!=='string'||!Object.hasOwn(zones,key)||
     s.fight?.status!=='active'||a.id!==s.fight.active_actor_id)return null;
  const row=s.actions?.find(r=>r.id===id);
  if(!row||row.status!=='resolved'||row.player_visible!==true||row.action_type!=='attack'||
     row.combat_id!==s.fight.id||row.round_number!==s.fight.round_number||
     row.combatant_id!==a.id||row.target_combatant_id!==b.id)return null;
  const r=row.result,d=r?.damage,location=r?.hit_location;
  if(r?.resolution_id!==resolution||r.attack_mode!=='melee'||r.success!==true||
     r.awaiting_parry!==false||r.hit_resolved!==true||r.outcome==='fumble'||r.outcome==='fail'||
     r.parry_decision==='parried'||r.parry?.success||location?.key!==key||
     d?.defeated!==false||d.spell_damage||!(points(d.net_damage)>0&&points(d.kp_after)>0)||
     points(d.kp_before)-d.net_damage!==d.kp_after)return null;
  const target=s.actors?.find(c=>c.id===b.id);
  if(!visible(target)||target.current_kp!==d.kp_after||!visible(s.actors.find(c=>c.id===a.id)))return null;
  // Copy only the disclosed damage breakdown. Never expose a combatant's KP.
  return {id,resolution,key,label:zones[key],
    roll:Number.isInteger(location.roll)&&location.roll>0?location.roll:undefined,
    damage:{gross_damage:points(d.gross_damage),armor_absorption:points(d.armor_absorption),
      effect_protection:points(d.effect_protection),net_damage:d.net_damage}};
}
