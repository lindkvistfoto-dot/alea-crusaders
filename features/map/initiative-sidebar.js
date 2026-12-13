// Display state only. The caller supplies the current viewer's visible roster
// on every paint; the snapshot cannot reintroduce a removed or hidden actor.
export function initiativeSidebar(){
  let fightId, published;
  const rank=actor=>actor.visible_to_players===false?Infinity:(actor.state?.initiative_rank??Infinity);
  const fields=actor=>{
    if(actor.visible_to_players===false)return {};
    const {initiative_rank,initiative_total,initiative_roll,smi}=actor.state||{};
    return {initiative_rank,initiative_total,initiative_roll,smi};
  };
  return function project(fight,actors,hold){
    if(fightId!==fight.id){fightId=fight.id;published=null;}
    const round=Number(fight.round_number);
    if(!hold){
      const ordered=[...actors].sort((a,b)=>rank(a)-rank(b));
      const ranked=ordered.some(a=>Number.isFinite(rank(a)));
      if(ranked&&fight.phase!=='initiative'&&fight.status==='active')
        published={round,rows:new Map(ordered.map((actor,index)=>[actor.id,{index,initiative:fields(actor)}]))};
      return {rows:ordered.map(actor=>({actor}))};
    }
    const previous=published?.round===round-1?published.rows:null;
    const entry=actor=>actor.visible_to_players===false?null:previous?.get(actor.id);
    const order=actor=>entry(actor)?.index??Infinity;
    const ordered=[...actors].sort((a,b)=>{
      const ia=order(a),ib=order(b);
      return (ia===ib?0:ia-ib)||Number(a.visible_to_players===false)-Number(b.visible_to_players===false)||
        String(a.name_snapshot||'').localeCompare(String(b.name_snapshot||''),'sv')||String(a.id).localeCompare(String(b.id));
    });
    return {label:previous?'Föregående runda':'Slår initiativ …',
      rows:ordered.map(actor=>({actor,initiative:entry(actor)?.initiative||{}}))};
  };
}
