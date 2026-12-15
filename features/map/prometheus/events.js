// Feed exclusively from the ordinary post-load board, never dice, previews,
// logs or transport notifications. The single model has a fixed handedness.
const named=(s,re)=>typeof s==='string'&&re.test(s.normalize('NFC').trim());
const visible=c=>c?.id&&c.visible_to_players===true&&!c.state?.in_reserve&&
  Number.isInteger(c.q)&&Number.isInteger(c.r);
export const astrid=c=>visible(c)&&c.status==='active'&&c.side==='heroes'&&
  c.source_type==='character'&&named(c.name_snapshot,/^Astrid Eldhjärta$/iu);
export const guard=c=>visible(c)&&['active','dead'].includes(c.status)&&c.side==='enemies'&&
  c.source_type==='monster'&&named(c.name_snapshot,/^Skelettvakt(?:[ #–-]+\d+)?$/iu);
export const blade=name=>named(name,/^Dödsbringaren$/iu);

// The stored Astrid loadout in DEV is left-handed. Bind in local space once,
// then rotate for any bearing. Never infer the hand from screen direction.
export function rigLoadout(hero,enemy,key,parry,visualHand){
  const eq=hero.currentEquipment||{};
  const side=visualHand(hero,key);
  const own=eq[side+'Hand'],other=eq[side==='left'?'rightHand':'leftHand'];
  if(!own||own.kind!=='weapon'||String(own.itemId)!==key||other?.kind!=='shield')return null;
  const slots=[enemy.currentEquipment?.leftHand,enemy.currentEquipment?.rightHand];
  const shield=slots.some(slot=>slot?.kind==='shield')||
    (!enemy.currentEquipment&&enemy.shields?.length>0);
  const prop=parry?.item_kind||(shield?'shield':'weapon');
  const active=enemy.weapons?.some(w=>named(w.name,/^Kortsvärd$/iu)&&
    (!enemy.currentEquipment||slots.some(slot=>slot?.kind==='weapon'&&
      [w.equipId,w.id,w.weapon_id].some(id=>id&&String(id)===String(slot.itemId)))));
  if(prop==='shield')return shield?side+(active?'-dual':'-shield'):null;
  if(prop!=='weapon')return null;
  if(!active||parry?.item_name&&!named(parry.item_name,/^Kortsvärd$/iu))return null;
  return side+'-weapon';
}

export function direction(a,b){
  const q=b.q-a.q,r=b.r-a.r;
  if(Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r))!==1)return null;
  return Math.atan2(-r*Math.sqrt(3)/2,q+r/2)-Math.PI/2;
}

export function outcome(row,target){
  const r=row?.result;
  if(row?.status!=='resolved'||!r?.resolution_id||!blade(r.weapon_name)||!r.weapon_key||
     r.attack_mode!=='melee'||r.awaiting_parry!==false||r.hit_resolved!==true)return null;
  const alive=target?.status==='active'&&target.current_kp>0;
  if(r.success===false)return alive&&r.outcome==='fail'&&!r.damage&&!r.parry&&
    !r.parry_decision&&!r.parry_action_id?'miss':null;
  if(r.success!==true||!['success','special','perfect'].includes(r.outcome))return null;
  if(r.parry_decision==='parried')return alive&&r.parry?.success===true&&
    ['shield','weapon'].includes(r.parry.item_kind)&&!r.damage?'parry':null;
  if(r.parry_decision==='failed'){
    if(r.parry?.success!==false)return null;
  }else if(!['declined','unavailable'].includes(r.parry_decision)||r.parry||r.parry_action_id)return null;
  const d=r.damage;
  if(!d||![d.net_damage,d.kp_before,d.kp_after].every(Number.isFinite)||
     d.spell_damage||d.net_damage<0||d.kp_before<=0||
     Math.max(0,d.kp_before-d.net_damage)!==d.kp_after||target?.current_kp!==d.kp_after)return null;
  if(d.defeated===true&&target.status==='dead'&&d.kp_after===0)return 'down';
  return d.defeated===false&&alive?'hit':null;
}

export const cells=(a,b)=>[a.id,a.q,a.r,b.id,b.q,b.r].join('/');
const stamp=(fight,viewer)=>[viewer,fight.campaign_id,fight.id,fight.round_number].join('/');

// A round is a small, bounded stream. Late deliveries cannot replay the same
// resolution. A pending decision may finish against exactly the same pair.
export function observer(){
  let epoch,seen,pending;
  return ({fight,actors,actions,viewer})=>{
    const key=stamp(fight,viewer),initial=epoch!==key;
    if(initial){epoch=key;seen=new Set();pending=new Map();}
    let cue=null;
    for(const row of actions){
      if(row?.combat_id!==fight.id||row.round_number!==fight.round_number||
         row.action_type!=='attack'||!row.id||row.status!=='resolved')continue;
      const r=row.result;
      if(!r?.resolution_id||seen.has(r.resolution_id))continue;
      const pair=[row.combatant_id,row.target_combatant_id,r.resolution_id,r.weapon_key].join('/');
      if(r.awaiting_parry===true&&r.hit_resolved===false){
        if(!pending.has(row.id))pending.set(row.id,pair);
        continue;
      }
      seen.add(r.resolution_id);
      if(initial||row.player_visible!==true||row.combatant_id!==fight.active_actor_id||
         pending.has(row.id)&&pending.get(row.id)!==pair)continue;
      const a=actors.find(x=>x.id===row.combatant_id),b=actors.find(x=>x.id===row.target_combatant_id);
      if(!astrid(a)||!guard(b)||direction(a,b)===null)continue;
      const kind=outcome(row,b);
      if(!kind)continue;
      if(r.parry_action_id&&!actions.some(p=>p.id===r.parry_action_id&&p.combat_id===fight.id&&
        p.round_number===fight.round_number&&p.action_type==='parry'&&p.status==='resolved'&&
        p.combatant_id===b.id&&p.target_combatant_id===a.id&&p.player_visible===true&&
        p.result?.reaction_to_action_id===row.id&&p.result.success===r.parry?.success&&
        p.result.item_kind===r.parry?.item_kind))continue;
      cue={kind,a,b,row,viewer,angle:direction(a,b),cells:cells(a,b)};
    }
    return cue;
  };
}
