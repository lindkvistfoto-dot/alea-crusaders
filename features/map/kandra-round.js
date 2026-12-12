// The same private server channel carries turn handoffs and recorded dice.
// A plain turn marker or a dice cue is never enough to release controls.
export function roundTrial(id,duel){
  try{return Boolean(duel&&id&&window.sessionStorage.getItem('alea:kandra-round')===id);}
  catch{return false;}
}

export function roundResult(change,fight,actors,version){
  if(!change||!fight||change.fight!==fight.id||fight.status!=='active'||fight.phase!=='movement'||
     fight.active_responder_id||fight.active_actor_id!==change.previous||
     fight.round_number+1!==change.round||change.previous===change.active||
     !version||change.before!==version||!change.version||change.version===version||!change.board||
     !Array.isArray(change.dice)||change.dice.length!==2)return;
  const rows=actors.filter(a=>a.visible_to_players===true&&a.status==='active'&&!a.state?.in_reserve);
  if(rows.length!==2)return;
  const results=[];
  for(const [index,d] of change.dice.entries()){
    const id=index?change.previous:change.active;
    const a=rows.find(unit=>unit.id===id);
    if(!a||a.source_type!==(index?'monster':'character')||d?.combatant_id!==id||
       !Number.isInteger(d.die)||d.die<1||d.die>10||d.rank!==index+1||
       d.smi!==a.state?.smi||d.smi!==(index?5:18)||d.total!==d.die+d.smi)return;
    results.push({combatant_id:id,name:a.name_snapshot,smi:d.smi,die:d.die,total:d.total,rank:d.rank});
  }
  return {formula:'SMI+1T10',status:'resolved',order:results.map(r=>r.combatant_id),results};
}

export async function nextRound(rpc,f,actor,version){
  const request_id=crypto.randomUUID();
  const reply=await rpc('kandra_end_turn',{f,actor,version,request_id});
  if(reply?.id!==request_id)throw Error('Fel kvitto för rondbytet.');
  if(reply.fallback===true&&reply.repeated==null&&!reply.change&&!reply.turn)return null;
  const c=reply.change;
  if(reply.repeated!==false||c?.fight!==f||c.previous!==actor||c.before!==version||
     !reply.turn||c.version!==reply.turn.version||c.board!==reply.turn.board||
     c.active!==reply.turn.active||c.round!==reply.turn.round||reply.turn.busy!==false)
    throw Error('Kontrollera den nya ronden.');
  return c;
}
