import {triangle,geometry,claw} from './grave-space.js';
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
export const grave=c=>visible(c)&&['active','dead'].includes(c.status)&&c.side==='enemies'&&
  c.source_type==='monster'&&!!triangle(c);
export const foe=c=>guard(c)||grave(c);
export const blade=name=>named(name,/^Dödsbringaren$/iu);

export const shortSword=name=>named(name,/^Kortsvärd$/iu);

// Map combat roles to fixed model slots. In particular a fallen hero may
// be the defender, never an attacker or a candidate for an idle pose.
export function pairFor(actor,target){
  if(actor?.status!=='active')return null;
  if(astrid(actor)&&foe(target))return {a:actor,b:target,incoming:false};
  if(foe(actor)&&heroine(target))return {a:target,b:actor,incoming:true};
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

// Reuse Astrid's actual hand and parry item. The 36.2 Gravgast attacks
// naturally. A shield or a different equipped weapon needs another rig.
export function graveKit(hero,key,parry,visualHand,weaponKey,incoming=false){
  if(!incoming&&parry)return null;
  const eq=hero.currentEquipment||{};
  const hands=[eq.leftHand,eq.rightHand];
  const id=String(hands.find(x=>x?.kind==='weapon')?.itemId??'');
  if(!id||!incoming&&key&&key!==id)return null;
  if(!hero.weapons?.some(w=>weaponKey(w)===id&&blade(w.name)))return null;
  const shield=hands.find(x=>x?.kind==='shield');
  if(!shield)return null;
  if(parry){
    if(parry.item_kind==='weapon'&&parry.item_name&&!blade(parry.item_name))return null;
    const expected=parry.item_kind==='weapon'?'weapon:'+id:'shield:'+shield.itemId;
    if(parry.item_key&&parry.item_key!==expected)return null;
  }
  return visualHand(hero,id)+'-grave';
}

// One cast can include a whole line of guards. Share the hero's equipment
// only within that synchronous cast, never between frames or commands.
export function kitsForActor(actor,profile,footprint,visualHand,weaponKey){
  const single=footprint(actor).length===1;
  let hero;
  return (target,key,weapon,parry,incoming)=>{
    const ghost=target&&grave(target);
    if(ghost&&actor.id===target.id)return 'solo-grave';
    if(!single||target&&!ghost&&footprint(target).length!==1)return null;
    hero??=profile(actor);
    if(!target)return graveKit(hero,null,null,visualHand,weaponKey);
    const id=key||weaponKey(weapon);
    if(ghost)return graveKit(hero,id,parry,visualHand,weaponKey,incoming);
    return encounterKit(hero,profile(target),id,parry,visualHand,weaponKey,incoming);
  };
}

export function direction(a,b){
  const near=contact(a,b);
  if(!near)return null;
  return grave(b)?geometry(a,b).angle:near.angle;
}

export function outcome(row,target,incoming=false,monster=false){
  const r=row?.result;
  if(row?.status!=='resolved'||!r?.resolution_id||!(incoming?(monster?claw:shortSword):blade)(r.weapon_name)||!r.weapon_key||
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

// An attempted block is a movement on the way to a hit or a fall.
// It never replaces the actual outcome or the armour response.
export function failedParryItem(r){
  if(r.success===true&&r.parry_decision==='failed'&&r.parry?.success===false&&
     (r.parry.item_kind==='shield'||r.parry.item_kind==='weapon'))return r.parry.item_kind;
}

export function matchesParry(row,actions){
  const r=row.result;
  return !r.parry_action_id||typeof r.parry?.success==='boolean'&&actions.some(p=>
    p.id===r.parry_action_id&&p.combat_id===row.combat_id&&p.round_number===row.round_number&&
    p.action_type==='parry'&&p.status==='resolved'&&p.player_visible===true&&
    p.combatant_id===row.target_combatant_id&&p.target_combatant_id===row.combatant_id&&
    p.result?.reaction_to_action_id===row.id&&p.result.success===r.parry.success&&
    p.result.item_kind===r.parry.item_kind&&
    (!p.result.item_key||!r.parry.item_key||p.result.item_key===r.parry.item_key));
}

// Require agreement with the visible reaction when one is referenced.
// Reuse this check while playing, including after an SVG redraw.
export function resolvedPair(row,actors,actions){
  const actor=actors.find(x=>x.id===row.combatant_id),target=actors.find(x=>x.id===row.target_combatant_id);
  const pair=pairFor(actor,target);
  if(!pair)return null;
  const {a,b,incoming}=pair,angle=direction(a,b),r=row.result;
  const kind=outcome(row,target,incoming,grave(b));
  if(!kind||angle===null)return null;
  if(!matchesParry(row,actions))return null;
  const defense=kind==='parry'?r.parry.item_kind:kind==='hit'&&r.damage.net_damage===0?'armor':null;
  // A Gravgast uses its claws, never the guard's defensive equipment.
  const cue={...pair,kind,defense,angle,cells:cells(a,b),victim:target.id};
  const item=(incoming||guard(b))&&failedParryItem(r);
  if(item){cue.attemptedParry=true;cue.parryItem=item;}
  return cue;
}

export const cells=(a,b)=>[a.id,a.q,a.r,b.id,b.q,b.r].join('/')+
  (grave(b)?'/grave/'+(b.state?.footprint?.facing??b.footprint?.facing??0):'');
export const weak=b=>b.current_kp>0&&b.max_kp>0&&3*b.current_kp<=b.max_kp;
export const solo=b=>({a:b,b,cells:cells(b,b),angle:geometry(b,b).angle});

// Only a newly confirmed placement or reveal can trigger the emergence.
// Reopening a view, changing viewer or changing quality seeds a new baseline.
export function arrivals(){
  let session,visibleIds;
  return s=>{
    const key=JSON.stringify([s.fight.campaign_id,s.fight.id,s.viewer]);
    const actors=s.actors.filter(b=>grave(b)&&b.status==='active');
    const fresh=session===key?actors.filter(b=>!visibleIds.has(b.id)):[];
    session=key;visibleIds=new Set(actors.map(b=>b.id));
    if(fresh.length!==1||!s.enabled||!s.motion)return null;
    return {...solo(fresh[0]),kind:'rise',viewer:s.viewer,fight:s.fight.id,round:s.fight.round_number};
  };
}
const stamp=(fight,viewer)=>[viewer,fight.campaign_id,fight.id,fight.round_number].join('/');

// A round is a small, bounded stream. Late deliveries cannot replay the same
// resolution. A pending decision may finish against exactly the same pair.
export function observer(){
  let epoch,seen,pending,waiting;
  return ({fight,actors,actions,viewer})=>{
    const key=stamp(fight,viewer),initial=epoch!==key;
    if(initial){epoch=key;seen=new Set();pending=new Map();waiting=new Map();}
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
      // The reaction and the final KP can arrive in separate board reads.
      // Retry only this visible pair, during this turn. Never re-run a command.
      const prior=waiting.get(r.resolution_id);
      const consume=()=>{seen.add(r.resolution_id);waiting.delete(r.resolution_id);};
      if(initial||row.player_visible!==true||row.combatant_id!==fight.active_actor_id||
         pending.has(row.id)&&pending.get(row.id)!==pair||
         prior&&(prior.pair!==pair||prior.id!==row.id||performance.now()>prior.until)){
        consume();continue;
      }
      const pairData=resolvedPair(row,actors,actions);
      if(!pairData&&r.hit_resolved===true&&r.awaiting_parry===false&&
         [row.combatant_id,row.target_combatant_id].every(id=>actors.some(a=>a.id===id&&visible(a)))&&
         (r.parry_action_id&&!actions.some(a=>a.id===r.parry_action_id)||
          Number.isFinite(r.damage?.kp_after)&&actors.find(a=>a.id===row.target_combatant_id)?.current_kp!==r.damage.kp_after)){
        if(!prior)waiting.set(r.resolution_id,{pair,id:row.id,until:performance.now()+4000});
        continue;
      }
      consume();
      if(pairData)cue={...pairData,row,viewer};
    }
    return cue;
  };
}
