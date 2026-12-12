// The same private server channel carries turn handoffs and recorded dice.
// A plain turn marker or a dice cue is never enough to release controls.
export function roundTrial(id,duel){
  try{return Boolean(duel&&id&&window.sessionStorage.getItem('alea:kandra-round')===id);}
  catch{return false;}
}

// A committed one-die round can arrive on two transports. The private
// copy is useful only to the same click, actor, board and owned version.
// Neither a timeout nor a late response ever submits another command.
export function soloReceipts(){
  let accept;
  return {
    receive(change,fight,actors){accept?.(change,fight,actors);},
    clear(){accept=null;},
    async first(rpc,args,turn){
      let listener;
      const pushed=new Promise(resolve=>{
        listener=(change,fight,actors)=>{
          if(!change||change.request!==args.request_id||change.fight!==args.f||
             change.previous!==args.actor||change.active!==args.actor||change.before!==args.version||
             turn?.active!==args.actor||turn.version!==args.version||turn.busy!==false||
             !turn.owned?.includes(args.actor)||turn.summons?.length!==0||turn.round+1!==change.round||
             change.board===turn.board||!roundResult(change,fight,actors,args.version))return;
          resolve({id:args.request_id,repeated:false,change,
            turn:{...turn,round:change.round,board:change.board,version:change.version}});
        };
        accept=listener;
      });
      try{return await Promise.race([rpc('kandra_end_turn',args),pushed]);}
      finally{if(accept===listener)accept=null;}
    }
  };
}

export function roundResult(change,fight,actors,version){
  const solo=change?.previous===change?.active;
  if(!change||!fight||change.fight!==fight.id||fight.status!=='active'||fight.phase!=='movement'||
     fight.active_responder_id||fight.active_actor_id!==change.previous||
     fight.round_number+1!==change.round||
     !version||change.before!==version||!change.version||change.version===version||!change.board||
     !Array.isArray(change.dice)||change.dice.length!==(solo?1:2))return;
  const rows=actors.filter(a=>a.visible_to_players===true&&a.status==='active'&&!a.state?.in_reserve);
  if(rows.length!==change.dice.length)return;
  if(solo){
    // The test hero can keep the turn only across a committed round. Do
    // not require any information about hidden actors in the player view.
    const visible=actors.filter(a=>a.visible_to_players===true);
    if(!change.active||rows[0].side!=='heroes'||rows[0].current_kp<=0||visible.length!==2||
       !visible.some(a=>a.status==='dead'&&a.side==='enemies'&&a.source_type==='monster')||
       ![change.before,change.version,change.board].every(s=>typeof s==='string'&&/^[0-9a-f]{32}$/.test(s)))return;
  }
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

// Only the private server receipt for the exact prior turn can enable the
// guard's version-checked end button. The public marker cannot do this.
export function guardHandoff(change,prior,fight,actors){
  const valid=value=>typeof value==='string'&&/^[0-9a-f]{32}$/.test(value);
  if(!change||!prior||prior.busy||(prior.fight&&prior.fight!==fight?.id)||!fight||fight.status!=='active'||fight.phase!=='movement'||
     fight.active_responder_id||fight.id!==change.fight||change.dice!==null||
     !Number.isSafeInteger(change.round)||change.round!==fight.round_number||change.round!==prior.round||
     change.previous!==prior.active||change.previous!==fight.active_actor_id||change.active===change.previous||
     !valid(change.before)||change.before!==prior.version||!valid(change.version)||!valid(change.board)||
     change.version===prior.version||change.board===prior.board)return false;
  const order=fight.initiative?.order;
  if(fight.initiative?.status!=='resolved'||!Array.isArray(order)||order.length!==2||
     order[0]!==change.previous||order[1]!==change.active)return false;
  const visible=actors.filter(a=>a.visible_to_players===true&&!a.state?.in_reserve&&a.status==='active'&&a.current_kp>0);
  return visible.length===2&&order.every((id,i)=>visible.some(a=>a.id===id&&a.source_type===(i?'monster':'character')&&
    a.side===(i?'enemies':'heroes')&&a.state?.smi===(i?5:18)&&!a.flying));
}

// A private receipt can overtake a board request, never a board already
// being installed. Invalidate the old read before it can restore a turn.
export function roundBoardReads(revision){
  let pending;
  return {
    waiting:()=>Boolean(pending),
    async read(load){
      const token={},before=revision();
      pending=token;
      try{
        const board=await load();
        // Keep the normal handling of closed encounters and lost access.
        if(!board?.fight||before===revision())return board;
      }catch(error){
        if(before===revision()||error.status===401||error.status===403)throw error;
      }finally{
        if(pending===token)pending=null;
      }
      throw new DOMException('Nyare tur bekräftad','AbortError');
    }
  };
}
