import {guard,shortSword} from './events.js';
import {modelOf} from './magic-events.js';

// Guard -> companion is neither an Astrid duel nor an outgoing companion
// clip. Keep one public resolution per strike, never infer a hit from KP.
export function guardTakes(){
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
      if(seed||!row.player_visible||row.combatant_id!==s.fight.active_actor_id||
        r.attack_mode!=='melee'||!shortSword(r.weapon_name)||!s.motion||s.planning)continue;
      const a=s.actors.find(p=>p.id===row.combatant_id),b=s.actors.find(p=>p.id===row.target_combatant_id);
      if(!guard(a)||a.status!=='active'||!['lyra','evalin'].includes(modelOf(b)))continue;
      const kind=r.success===false&&['fail','fumble'].includes(r.outcome)?'miss':
        r.success===true&&r.parry?.success&&r.parry_decision==='parried'?'parry':
        r.success===true&&!r.parry?.success&&r.damage?.defeated===false&&r.damage.net_damage>=0?'hit':null;
      if(kind)pending.push({row,kind,victim:b.id,beat:1.30,source:a.id,
        cells:[a.q,a.r,b.q,b.r],resolution:r.resolution_id});
    }
  }
  function frame(s,items,now,busy){
    if(!s.enabled||s.planning||!s.motion){current=null;pending.length=0;return;}
    current??=pending.shift();
    if(!current)return;
    const take=current;
    const row=s.actions.find(r=>r.id===take.row.id&&r.status==='resolved'&&r.player_visible===true&&
      r.combat_id===s.fight.id&&r.round_number===s.fight.round_number&&r.combatant_id===take.source&&
      r.target_combatant_id===take.victim&&r.result?.resolution_id===take.resolution);
    const a=items.find(p=>p.id===take.source),b=items.find(p=>p.id===take.victim);
    if(!row||a?.model!=='guard'||!['lyra','evalin'].includes(b?.model)||
      s.cameraVisible&&(!s.cameraVisible(a)||!s.cameraVisible(b))||
      [a.column,a.row,b.column,b.row].some((v,i)=>v!==take.cells[i])){
      current=null;return;
    }
    if(busy||a.moving||b.moving||b.cue){take.last=now;return;}
    const elapsed=Math.max(0,Math.min(50,now-(take.last??now)));
    take.last=now;
    take.t=(take.t||0)+elapsed*.00165;
    if(take.t>=3.14){current=null;return;}
    const angle=Math.atan2(b.x-a.x,b.y-a.y);
    Object.assign(a,{incoming:true,t:take.t,angle,kind:take.kind,beat:take.beat,active:true});
    Object.assign(b,{target:true,t:take.t,angle:angle+Math.PI,kind:take.kind,beat:take.beat,
      hitZone:row.result.hit_location?.key,defense:take.kind==='hit'&&!row.result.damage.net_damage?'armor':null});
    if(b.data)b.data={...b.data,angle:b.angle};
    const lean=Math.sin(Math.PI*Math.min(1,take.t/2.6))*.17*a.r;
    a.dx=lean*Math.sin(angle);a.dy=lean*Math.cos(angle);
    return take;
  }
  return {observe,frame,reset};
}
