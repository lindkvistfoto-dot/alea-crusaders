// A signal only moves the badge. Controls still use the server's active actor.
// Associate confirmation with the actual filtered read, never the polling timer.
export function playerTurnPreview(recheck){
  let pending=null,timer;
  const confirmations=new WeakMap();
  function clear(){
    clearTimeout(timer);
    pending=null;
  }
  return {
    clear,
    show(event){
      clear();
      const cue={event};
      pending=cue;
      timer=setTimeout(()=>{if(pending===cue)recheck();},1500);
    },
    async read(request){
      const cue=pending;
      const rows=await request();
      if(cue&&pending===cue&&rows?.[0])confirmations.set(rows[0],cue);
      return rows;
    },
    rendered(fight,round,roster){
      if(!pending)return;
      const {event}=pending;
      if(!roster.has(event.actor)||round>event.data||fight?.status!=='active'||
         confirmations.get(fight)===pending||
         (fight.active_actor_id===event.actor&&round===event.data)){
        clear();
        return;
      }
      return event;
    }
  };
}
