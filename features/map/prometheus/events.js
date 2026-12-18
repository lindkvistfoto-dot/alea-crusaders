import {contact} from './contact.js';
// Feed exclusively from the ordinary post-load board, never dice, previews,
// logs or transport notifications. Always keep the pose in hero-to-guard space.
const named=(s,re)=>typeof s==='string'&&re.test(s.normalize('NFC').trim());
const visible=c=>c?.id&&c.visible_to_players===true&&!c.state?.in_reserve&&
  Number.isInteger(c.q)&&Number.isInteger(c.r);
export const heroine=c=>visible(c)&&['active','dead'].includes(c.status)&&c.side==='heroes'&&
  c.source_type==='character'&&named(c.name_snapshot,/^Astrid Eldhjärta$/iu);
export const astrid=c=>heroine(c)&&c.status==='active';
export const guard=c=>visible(c)&&['active','dead'].includes(c.status)&&c.side==='enemies'&&
  c.source_type==='monster'&&named(c.name_snapshot,/^Skelettvakt(?:[ #–-]+\d+)?$/iu);
export const blade=name=>named(name,/^Dödsbringaren$/iu);

export const shortSword=name=>named(name,/^Kortsvärd$/iu);

// Map combat roles to fixed model slots. In particular a fallen hero may
// be the defender, never an attacker or a candidate for an idle pose.
export function pairFor(actor,target){
  if(actor?.status!=='active')return null;
  if(astrid(actor)&&guard(target))return {a:actor,b:target,incoming:false};
  if(guard(actor)&&heroine(target))return {a:target,b:actor,incoming:true};
  return null;
}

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

// Use separate local hands for the two actors. Normalised NPC equipment
// may have synthetic equipIds even when the source has none.
export function encounterKit(hero,enemy,key,parry,visualHand,weaponKey,incoming=false){
  const eq=hero.currentEquipment||{};
  const hands=[eq.leftHand,eq.rightHand];
  const equipped=hands.find(h=>h?.kind==='weapon')?.itemId;
  const heroKey=String(incoming||!key?equipped||'':key);
  if(!heroKey)return null;
  const sword=hero.weapons?.find(w=>weaponKey(w)===heroKey);
  if(incoming&&!blade(sword?.name))return null;
  if(incoming&&parry){
    if(parry.item_kind==='weapon'&&
      (parry.item_name&&!blade(parry.item_name)||parry.item_key&&parry.item_key!=='weapon:'+heroKey))return null;
    if(parry.item_kind==='shield'&&parry.item_key){
      const id=hands.find(h=>h?.kind==='shield')?.itemId;
      if(id!=null&&parry.item_key!=='shield:'+id)return null;
    }
  }
  const kit=rigLoadout(hero,enemy,heroKey,incoming?null:parry,visualHand);
  if(!kit)return null;
  const [hand]=kit.split('-'),slots=enemy.currentEquipment;
  const held=enemy.weapons?.find(w=>shortSword(w.name)&&(!incoming||weaponKey(w)===key)&&
    (!slots||[slots.leftHand,slots.rightHand].some(s=>s?.kind==='weapon'&&
      String(s.itemId)===weaponKey(w)&&s.hands!==2)));
  if(!held)return incoming?null:kit;
  // A dual-equipped guard keeps the shield even on a blade parry.
  const shield=slots?[slots.leftHand,slots.rightHand].some(s=>s?.kind==='shield'):enemy.shields?.length;
  const other=visualHand(enemy,weaponKey(held));
  return hand+(hand===other?'-same':'')+(shield?'-dual':'-weapon');
}

export function direction(a,b){
  return contact(a,b)?.angle??null;
}

export function outcome(row,target,incoming=false){
  const r=row?.result;
  if(row?.status!=='resolved'||!r?.resolution_id||!(incoming?shortSword:blade)(r.weapon_name)||!r.weapon_key||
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

// Require agreement with the visible reaction when one is referenced.
// Reuse this check while playing, including after an SVG redraw.
export function resolvedPair(row,actors,actions){
  const actor=actors.find(x=>x.id===row.combatant_id),target=actors.find(x=>x.id===row.target_combatant_id);
  const pair=pairFor(actor,target);
  if(!pair)return null;
  const {a,b,incoming}=pair,angle=direction(a,b),r=row.result;
  const kind=outcome(row,target,incoming);
  if(!kind||angle===null)return null;
  if(r.parry_action_id&&!actions.some(p=>p.id===r.parry_action_id&&p.combat_id===row.combat_id&&
    p.round_number===row.round_number&&p.action_type==='parry'&&p.status==='resolved'&&
    p.combatant_id===target.id&&p.target_combatant_id===actor.id&&p.player_visible===true&&
    p.result?.reaction_to_action_id===row.id&&p.result.success===r.parry?.success&&
    p.result.item_kind===r.parry?.item_kind&&
    (!p.result.item_key||!r.parry?.item_key||p.result.item_key===r.parry.item_key)))return null;
  const defense=kind==='parry'?r.parry.item_kind:kind==='hit'&&r.damage.net_damage===0?'armor':null;
  return {...pair,kind,defense,angle,cells:cells(a,b),victim:target.id};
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
      const pairData=resolvedPair(row,actors,actions);
      if(pairData)cue={...pairData,row,viewer};
    }
    return cue;
  };
}
