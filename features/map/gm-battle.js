// On a separate DEV board, moving a combatant does not update exploration
// figures. Keep the existing server command as the sole writer.
export function gmBattle({environment,context,trial,current,owner,simple,read,load,travel}){
  if(environment!=='development'||trial||!context.gm||!context.separateBattle)return null;
  const scope=new URLSearchParams(context.scope);
  const matches=fight=>fight?.id===context.id&&fight?.status==='active'&&
    fight.settings?.origin==='adventure'&&fight.settings.position_scope==='battle'&&
    ['campaign_id','session_id','map_id'].every(k=>fight[k]&&scope.get(k)==='eq.'+fight[k]);
  const available=()=>context.active&&context.presented&&context.gm&&context.separateBattle;
  const confirmed=new WeakMap();
  return {
    get keepOrigin(){return simple()&&matches(current());},
    // Capture the board before sending. Only play a complete confirmed path.
    // Interrupted paths and special movement retain the usual replay.
    prepare(args){
      const fight=current(),user=owner(),round=fight?.round_number;
      const valid=()=>user&&available()&&owner()===user&&current()===fight&&matches(fight)&&simple()&&
        fight.phase==='movement'&&fight.round_number===round&&fight.active_actor_id===args.p_combatant_id;
      if(!valid()||!Array.isArray(args.p_path)||!args.p_path.length)return null;
      const cells=[[args.p_from_q,args.p_from_r],...args.p_path.map(c=>[c.q,c.r])];
      if(!cells.every(pair=>pair.every(Number.isSafeInteger)))return null;
      const [q,r]=cells.at(-1);
      return result=>{
        if(!valid()||!result||result.id!==args.p_combatant_id||result.interrupted||
           result.q!==q||result.r!==r)return false;
        if(confirmed.has(result))return true;
        // A missing token, reduced motion or failed animation does not
        // invalidate the committed write.
        let played=false;
        try{played=travel.move(result.id,cells);}
        catch{travel.clear();}
        confirmed.set(result,{user,fight,played});
        return true;
      };
    },
    played:result=>confirmed.get(result)?.played===true,
    // Read after any full-move action and hex triggers have been saved.
    // A discarded frame may not install data or advance undo checkpoints.
    async reload(id,{actor,move}){
      const fight=current(),user=owner(),receipt=confirmed.get(move);
      if(!user||!available()||id!==context.id||fight?.id!==id||
         receipt&&(receipt.user!==user||receipt.fight!==fight))return;
      if(!matches(fight)||!simple()||move&&!receipt)return load(id);
      let board;
      try{board=await read(fight);}catch{board=null;}
      if(!available()||owner()!==user||current()!==fight)return;
      if(!board||!matches(board.fight)||board.fight.active_actor_id!==actor||
         board.fight.phase!=='movement'||board.fight.active_responder_id!=null||
         move&&!board.actors.some(a=>a.id===move.id&&a.q===move.q&&a.r===move.r&&
           Number(a.movement_remaining)===Number(move.movement_remaining)))return load(id);
      return load(id,{gmStepBoard:board});
    }
  };
}
