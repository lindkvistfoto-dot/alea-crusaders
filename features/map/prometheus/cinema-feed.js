// Share only the pending operation with the director. No dice faces,
// provisional result, health, or hit location may start a filmed outcome.
const visible=(c,held=false)=>c?.visible_to_players===true&&!c.state?.in_reserve&&
  (c.status==='active'||held&&c.status==='dead'&&c.current_kp===0);

export function cinemaFeed(){
  let list,count,turn,round,battle,index,roll,last,early;
  let lead=-1,other=-1;
  // The encounter view is read on every board pulse. Find the active slot
  // once per snapshot, then observe its status (also updated in place).
  function slot(fight,actions){
    if(!fight?.active_actor_id||fight.status!=='active'||!actions)return;
    if(list!==actions||count!==actions.length||turn!==fight.active_actor_id||
       round!==fight.round_number||battle!==fight.id){
      list=actions;count=list.length;turn=fight.active_actor_id;
      round=fight.round_number;battle=fight.id;
      index=list.findLastIndex(a=>a.combat_id===battle&&a.combatant_id===turn&&a.round_number===round&&
        a.slot_key==='primary'&&a.action_type==='attack'&&a.status!=='cancelled');
    }
    const attack=list[index];
    if(!attack?.id||attack.player_visible!==true||attack.action_type!=='attack'||
       attack.combat_id!==battle||attack.combatant_id!==turn||attack.round_number!==round)return;
    if(attack.status==='planned')return attack;
    const r=attack.result;
    if(attack.status==='resolved'&&r?.awaiting_parry===true&&r.hit_resolved===false&&
       r.success===true&&!r.parry_decision&&attack.target_combatant_id)return attack;
  }
  // Both local and received public rolls use this director.
  // Its own lifetime bounds a lost or cancelled remote roll.
  function shared(event,fight,actions){
    const prior=roll;
    roll=early=null;
    if(!event||!fight)return;
    const row=slot(fight,actions);
    if(!row){
      // A filtered public roll can beat the planned action to the viewer.
      // Keep only the directing hint, never a face, outcome or damage value.
      if(fight.status==='active'&&event.target&&event.actor&&
         ['attack','body','shield','parry','durability'].includes(event.data.kind))
        early={fight:fight.id,round:fight.round_number,turn:fight.active_actor_id,
          event:{actor:event.actor,target:event.target,data:{kind:event.data.kind,stage:event.data.stage}},until:performance.now()+2500};
      return;
    }
    const {kind}=event.data;
    const defence=kind==='parry'||kind==='shield'||kind==='durability';
    const actor=defence?event.target:event.actor,target=defence?event.actor:event.target;
    if(actor!==turn||!target||target===turn||row.target_combatant_id&&row.target_combatant_id!==target)return;
    let phase;
    if(defence)phase='defence';
    else if(kind==='attack')phase='attack';
    else if(kind==='body')phase='damage';
    // Shield durability also rolls gross damage, without a body roll.
    else if(kind==='damage'&&prior?.id===row.id&&prior.target===target)phase=prior.phase;
    if(phase)roll={id:row.id,phase,target,fight:battle,round,turn,
      until:performance.now()+(event.data.stage==='result'?3000:12000)};
  }
  function read(s,operation){
    if(!s.enabled||!s.motion||s.planning)return null;
    if(early&&(early.fight!==s.fight.id||early.round!==s.fight.round_number||
       early.turn!==s.fight.active_actor_id||performance.now()>early.until))early=null;
    const row=slot(s.fight,s.actions);
    if(!row)return null;
    if(early)shared(early.event,s.fight,s.actions);
    const id=row.id,actor=row.combatant_id,waiting=row.status==='resolved';
    const local=operation?.id===id?operation:null;
    if(roll&&(roll.fight!==battle||roll.round!==round||roll.turn!==turn||
       roll.id!==id||performance.now()>=roll.until))roll=null;
    const live=roll;
    // An attacker can still be waiting for a receipt as the opponent's
    // defence starts. A stale roll must never rewind a confirmed parry offer.
    const beat=live&&(live.phase==='damage'||local?.phase==='attack')?live:local||live;
    let target=row.target_combatant_id||beat?.target||s.focus||null;
    if(target===actor)target=null;
    let phase=waiting?'parry':target?'target':'select';
    if(beat&&beat.target===target&&(!waiting||beat.phase!=='attack'))phase=beat.phase;
    if(s.actors[lead]?.id!==actor)lead=s.actors.findIndex(c=>c.id===actor);
    if(target&&s.actors[other]?.id!==target)other=s.actors.findIndex(c=>c.id===target);
    // The damage write can precede its attack receipt. The board alone
    // decides whether a visible model is still on stage during this gap.
    if(!visible(s.actors[lead])||target&&!visible(s.actors[other],phase==='damage'))return null;
    if(last?.id!==id||last.phase!==phase||last.target!==target||last.actor!==actor)
      last={phase,actor,target,id};
    return last;
  }
  return {shared,read};
}
