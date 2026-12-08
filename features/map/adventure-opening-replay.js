// Display only roll rows and actors the current viewer was allowed to load.
export function recordedOpening(fight,actors,logs,gm,now=Date.now()){
  if(fight?.status!=='active'||!(Number(fight.round_number)>=1))return null;
  const visible=new Map(actors.filter(a=>gm||a.visible_to_players===true).map(a=>[String(a.id),a]));
  const results=new Map();
  for(const log of logs){
    if(log.event_type!=='initiative'||Number(log.round_number)!==Number(fight.round_number)||
       (log.combat_id&&log.combat_id!==fight.id)||(!gm&&log.player_visible!==true))continue;
    const age=now-Date.parse(log.created_at);
    if(!Number.isFinite(age)||age < -10000||age > 60000)continue;
    const id=String(log.actor_id),actor=visible.get(id);
    const {rank,die,smi,total}=log.details||{};
    if(!actor||!Number.isInteger(rank)||rank<1||!Number.isInteger(die)||die<1||die>10||
       !Number.isFinite(smi)||total!==smi+die)continue;
    results.set(id,{combatant_id:id,name:actor.name_snapshot||'Kombatant',rank,die,smi,total});
  }
  return results.size?[...results.values()].sort((a,b)=>a.rank-b.rank):null;
}
