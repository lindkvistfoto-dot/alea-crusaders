// A missing migration can precede a DEV rollout. Only a schema-cache
// rejection is known to have run no SQL. Never retry a transport error.
export function createMeleeDecision(context,rpc,current){
  let unavailable=false;
  return async(action,actor,target,result,message,damage=null,erf=null)=>{
    const fight=current();
    if(!context.active||fight?.id!==context.id||action.combat_id!==context.id||
       actor.id!==fight.active_actor_id||action.round_number!==fight.round_number||
       action.combatant_id!==actor.id||fight.status!=='active'||fight.phase!=='movement')
      throw Error('Turen har ändrats. Läs om striden.');
    if(unavailable)return null;
    let row;
    try{
      row=await rpc('dev_melee_decision',{p_fight:context.id,p_round:action.round_number,
        p_action:action.id,p_actor:actor.id,p_target:target.id,p_result:result,
        p_message:message,p_damage_message:damage,p_erf:erf});
    }catch(error){
      if(error.status!==404||!/^Could not find the function public\.dev_melee_decision\(/.test(error.message))throw error;
      unavailable=true;
      return null;
    }
    if(!result.resolution_id||row?.id!==target.id||row.result?.resolution_id!==result.resolution_id||
       row.result.hit_resolved!==result.hit_resolved||row.result.awaiting_parry!==result.awaiting_parry||
       row.result.parry_decision!==result.parry_decision||
       (result.damage&&(row.current_kp!==result.damage.kp_after||row.status!==(result.damage.defeated?'dead':'active'))))
      throw Error('Kvittot saknas. Läs om striden innan du fortsätter.');
    return row;
  };
}
