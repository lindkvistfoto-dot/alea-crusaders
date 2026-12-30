import {failureFrame,castSpeed,preparedClock,releaseClock,tail} from './fire-cast.js';
import {sigilFrame} from '../casting-sigil.js';

export const present=c=>!!c?.id&&c.visible_to_players===true&&!c.state?.in_reserve&&
  c.status==='active'&&Number.isInteger(c.q)&&Number.isInteger(c.r);

export function modelOf(c,round){
  if(!present(c))return;
  const state=c.state;
  if(c.source_type==='character'&&c.side==='heroes'&&c.current_kp>0&&
     /^Evalin Hugger(?: från Caddo)?$/iu.test(String(c.name_snapshot).normalize('NFC').trim()))return 'evalin';
  if(c.source_type==='npc'&&state?.summon_template_key==='eldsalamander_frammanad'&&
     c.current_kp>0&&!state.summon_expired&&!state.summon_dismissed&&
     !(state.summon_last_round&&round>state.summon_last_round))return 'fire';
  if(c.source_type==='character'&&c.side==='heroes'&&
     /^Lyra Gråväv$/iu.test(String(c.name_snapshot).normalize('NFC').trim()))return 'lyra';
}

export function element(name){
  const s=String(name||'').toLocaleLowerCase('sv-SE');
  if(/eld|salamander|flam|brand|hetta/.test(s))return 'fire';
  if(/vatten|undin|frost|isväg|köld/.test(s))return 'water';
  if(/jord|gnom|sten|klippa/.test(s))return 'earth';
  return 'air';
}
// Only called for the visible preparation matched to the board token. A
// combat spell_key can be an item id or a rule UUID, so prefer the snapshot
// name. The old unsuffixed Expert summon is fire in combatElementalSummonDefinition.
export function firePreparation(row){
  const data=row?.source_data;
  if(row?.action_type!=='spell'||row.slot_key!=='primary'||data?.action_key!=='spell_cast'||
     data.casting_spell!==true||data.magic_casting?.quick===true)return;
  return fireKind(data);
}
function fireKind(data){
  const name=String(data.spell_name||'').normalize('NFC').trim().replace(/\s*\(f\)$/iu,'');
  if(/^eld$/iu.test(name)||!name&&data.spell_key==='eld')return 'orb';
  if(/^eldväg$/iu.test(name)||!name&&data.spell_key==='eldvag')return 'wall';
  if(/^frammana\/skicka bort elementar(?:\s*[-–—]\s*eld)?$/iu.test(name)||
     /^(?:framkalla|frammana) eldelementar$/iu.test(name)||
     !name&&data.spell_key==='frammana-skicka-bort-elementar-eld')return 'spirit';
}
// A real failure belongs to the roll. Blocks, interruptions and
// unfinished antimagic have their own presentation.
export function fireResult(row){
  const r=row?.result,d=row?.source_data;
  if(row?.action_type!=='spell'||row.slot_key!=='primary'||row.status!=='resolved'||
     row.player_visible!==true||d?.action_key!=='spell_cast'||!r||r.interrupted||
     r.awaiting_antimagic||r.blocked_by_beskyddare||r.reflected)return;
  const kind=fireKind({...d,spell_name:d.spell_name||r.spell_name});
  if(!kind)return;
  if(r.success===true&&r.outcome==='perfect')return {kind,outcome:'perfect'};
  if(r.success===false&&(!r.outcome||r.outcome==='fail'||r.outcome==='fumble'))
    return {kind,outcome:r.outcome||'fail'};
}
// A final blow can arrive on the same board as the ordinary defeated marker.
export const attackTarget=(b,r)=>present(b)||b?.status==='dead'&&b.current_kp===0&&
  r?.damage?.defeated===true&&r.damage.kp_after===0&&present({...b,status:'active'});
export function bearing(a,b,ruling){
  if(!attackTarget(b,ruling)||a.id===b.id)return 0;
  const r=b.r-a.r;
  return Math.atan2((b.q-a.q+r/2)*Math.sqrt(3),1.5*r);
}
function current(row,fight,ranged){
  if(!row?.id||row.combat_id!==fight.id||row.status!=='resolved')return false;
  const r=row.result;
  if(row.action_type==='spell')return row.slot_key==='primary'&&!r?.awaiting_antimagic&&
    row.source_data?.action_key==='spell_cast'&&typeof r?.success==='boolean'&&
    (r.cast_round??row.round_number)===fight.round_number;
  return row.action_type==='attack'&&row.round_number===fight.round_number&&r?.resolution_id&&
    (r.attack_mode==='melee'||ranged&&r.attack_mode==='ranged')&&r.awaiting_parry===false&&r.hit_resolved===true;
}
function reaction(row,a,b){
  const r=row.result;
  if(!present(a)||a.id!==row.combatant_id)return;
  if(row.action_type==='spell'&&modelOf(a)==='lyra'){
    const clip=element(row.source_data.spell_name||r.spell_name);
    return {actor:a,clip,angle:bearing(a,b),success:r.success&&!r.blocked_by_beskyddare};
  }
  if(row.action_type!=='attack'||!attackTarget(b,r)||r.outcome==='fumble')return;
  if(modelOf(a)==='fire')return {actor:a,clip:3,angle:bearing(a,b,r)};
  if(modelOf(b)==='fire'&&r.success===true){
    const parried=r.parry_decision==='parried'&&r.parry?.success===true;
    const d=r.damage;
    if(parried||d&&d.kp_after===b.current_kp&&d.net_damage>=0)
      return {actor:b,clip:parried||!d.net_damage?4:5,angle:bearing(b,a)};
  }
  if(modelOf(a)==='lyra'&&/stav/iu.test(r.weapon_name))return {actor:a,clip:'strike',angle:bearing(a,b,r)};
}
export const sessionKey=s=>JSON.stringify([s.fight.campaign_id,s.fight.id,s.viewer]);
// Only confirmed transitions may start a clip. Previously resolved rolls,
// including those received while hidden, are consumed without playback.
export function magicObserver(select=reaction,ranged=false){
  let scope,seen;
  return s=>{
    const key=sessionKey(s)+'/'+s.fight.round_number,initial=key!==scope;
    if(initial){scope=key;seen=new Set();}
    const fresh=[],batch=new Set();
    let ambiguous=false;
    for(const row of s.actions){
      if(!current(row,s.fight,ranged))continue;
      const key=row.action_type==='attack'?'attack/'+row.result.resolution_id:'spell/'+row.id;
      if(batch.has(key))ambiguous=true;
      if(seen.has(key))continue;
      batch.add(key);seen.add(key);
      if(initial||row.player_visible!==true||!s.enabled||!s.motion||row.combatant_id!==s.fight.active_actor_id)continue;
      const a=s.actors.find(x=>x.id===row.combatant_id),b=s.actors.find(x=>x.id===row.target_combatant_id);
      const event=select(row,a,b,s);
      if(event)fresh.push({...event,id:row.id,row});
    }
    return !ambiguous&&fresh.length===1?fresh[0]:null;
  };
}

export function castingDetail(level,hexLevel,count){
  const tier=Math.min(count>2?Math.max(0,level-1):level,hexLevel==='0'?0:hexLevel==='1'?1:2);
  return {width:[160,304,512][tier],fps:Math.min([10,16,24][tier],36/count)};
}
export function mageFrame(now,phase,cast,cue){
  if(cue){
    const t=(now-cue.start)*.001;
    if(cue.clip==='strike'&&t<1.46)return {clip:'strike',t:t*2.52/1.46,charge:0};
    if(cue.clip!=='strike'){
      const u=(cue.prepared?preparedClock:0)+t*castSpeed;
      const since=(u-releaseClock)/castSpeed;
      if(cue.fire&&!cue.success&&since>=-.31&&since<tail){
        const frame=failureFrame(cue.fire.kind,since,cue.fire.outcome==='fumble');
        const hold=cue.prepared?Math.max(0,Math.min(1,1-t/.21)):0;
        frame.t=Math.min(frame.t,u)-.26*hold;
        frame.gaze=.94*hold;
        return frame;
      }
      // A failed spell relaxes from the gathered pose. No release flash.
      const clock=cue.success?u:u<2.58?u:2.58-(u-2.58)*1.32;
      if(u<=4.76&&clock>=0){
        const hold=cue.prepared?Math.min(1,Math.max(0,1-t/.21)):0;
        return {clip:cue.clip,t:Math.max(0,clock-.26*hold),gaze:.94*hold,charge:(cue.fire?.outcome==='perfect'?1.48:1)*Math.exp(-((clock-2.88)**2)/.39)};
      }
    }
  }
  if(cast){
    const age=Math.max(0,now-cast.start)*.001;
    const {pulse,ready}=sigilFrame(age,cast.ready==null?null:(now-cast.ready)*.001,false);
    const form=Math.min(1,age/.52);
    // Keep a breathing hold below the release key. Only the projectile or
    // resolved action may drive the hand through the actual throw.
    const hold=1.96+.19*pulse+.08*ready+.037*Math.sin(1.7*age);
    const lift=Math.min(1,Math.max(0,(age-.38)/1.12));
    const frame={clip:cast.clip,t:Math.min(hold,age*1.6),
      gaze:lift*lift*(3-2*lift)*(.74+.12*pulse+.15*ready),
      charge:form*(.16+.48*pulse+.25*ready),rim:form*(.26+.49*pulse+.22*ready)};
    // Keep the rig and the fire on the same uninterrupted sigil clock.
    if(cast.kind)frame.preparation={kind:cast.kind,age};
    return frame;
  }
  // Seamless slow ping-pong through the original breathing track.
  return {clip:'idle',t:2.5-2.5*Math.cos(now*.00051+phase),charge:0};
}

// Use the existing placement/departure and movement clocks. The token owns
// world travel, so the glide animation contributes only the body motion.
export function flameFrame(now,phase,cue){
  const time=now/1000+phase;
  if(!cue||now>=cue.end)return {time,t:time%5,clip:0};
  const u=Math.max(0,(now-cue.start)/(cue.end-cue.start));
  return {time,t:[5,4,4,3,3,2.5,3,3][cue.clip]*u,clip:cue.clip};
}
