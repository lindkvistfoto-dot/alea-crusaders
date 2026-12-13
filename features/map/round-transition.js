// The GM retains the ordinary SMI calculation and dice. Never retry a write
// after a timeout, a partial response, or a stale round.
export function createRoundTransition(context,rpc){
  let missing=false;
  async function save(round,actor,initiative=null,roster=null){
    if(!context.active||!context.gm)throw Error('Striden är inte längre aktiv.');
    const reply=await rpc('dev_round_transition',{p_fight:context.id,p_round:round,p_actor:actor,
      p_initiative:initiative,p_roster:roster});
    const order=initiative?.order??[];
    if(reply?.id!==context.id||reply.round!==(initiative?round:round+1)||
       reply.phase!==(initiative?'movement':'initiative')||reply.actor!==(order[0]??null)||
       !Array.isArray(reply.order)||reply.order.length!==order.length||
       order.some((id,i)=>reply.order[i]!==id))
      throw Error('Rondbytet saknar giltigt kvitto. Läs om striden.');
    return true;
  }
  return {
    async begin(fight,actor){
      if(missing||!fight?.updated_at||fight.active_responder_id!=null)return false;
      if(fight.id!==context.id||fight.phase!=='movement'||fight.active_actor_id!==actor)
        throw Error('Turen har ändrats.');
      try{return await save(fight.round_number,actor)}
      catch(error){
        if(error.status!==404||!/^Could not find the function public\.dev_round_transition\(/.test(error.message))throw error;
        missing=true;
        return false;
      }
    },
    finish(round,rows,initiative){
      return save(round,null,initiative,Object.fromEntries(rows.map(row=>[row.id,row.updated_at])));
    }
  };
}
