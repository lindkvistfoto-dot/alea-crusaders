// A private push can animate a move, but only the caller's own filtered
// HTTP response can replace a board. No snapshot survives a render attempt.
export function moveSync(rpc,view){
  let enabled=true,motion=null,offer=null,rendering=null;
  return {
    pending:()=>enabled&&motion!==null,
    observe(event,painted,source){
      offer=null;
      motion=painted&&source==='push'&&event.kind==='move'?event:null;
    },
    async read(args){
      offer=null;
      const event=motion;
      motion=null;
      const before=enabled&&event&&Number.isSafeInteger(args.after_revision)&&
        args.after_revision+1===event.revision&&view();
      if(!before)return rpc('encounter_sync',args);
      const {key,params}=before;
      let batch;
      try{
        batch=await rpc('kandra_sync_board',{...args,...params});
      }catch(error){
        // A DEV client may run before installation. Never replay a timeout
        // or a denied request that could already have submitted a receipt.
        if(error.status!==404&&error.status!==405)throw error;
        enabled=false;
        return rpc('encounter_sync',args);
      }
      const move=batch?.events?.[0],board=batch?.snapshot;
      if(board&&batch.revision===event.revision&&batch.events?.length===1&&
         move?.kind==='move'&&move.revision===event.revision&&move.actor===event.actor&&
         board.fight?.id===args.f&&board.fight.campaign_id===params.campaign&&
         board.fight.session_id===params.game&&board.fight.map_id===params.board_map&&
         key===view()?.key)offer={batch,key};
      return batch;
    },
    apply(batch,render){
      const previous=offer;
      offer=null;
      if(!previous||previous.batch!==batch||previous.key!==view()?.key)return false;
      rendering=batch.snapshot;
      try{
        render();
        return rendering===null;
      }finally{rendering=null;}
    },
    take(id){
      if(!rendering||rendering.fight.id!==id)return null;
      const board=rendering;
      rendering=null;
      return board;
    }
  };
}
