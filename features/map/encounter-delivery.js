// A row revision is a hint, never a board. Start the caller's ordinary
// filtered read alongside sync for a known state change. Offer it exactly
// once, in the same tick as the corresponding ordered response.
export function boardDelivery(view,read){
  let pending=null,offered=null,reading=false;
  function reset(){pending=offered=null;}
  return {
    reset,
    begin(state,moveRevision=null){
      reset();
      if(reading)return;
      // Private movement often arrives before postgres_changes. A move
      // revision is not a state counter. Match the exact durable event.
      if(Number.isSafeInteger(state)&&state>0)moveRevision=null;
      else if(!Number.isSafeInteger(moveRevision)||moveRevision<1)return;
      const before=view();
      if(!before)return;
      // The sync may fail or the viewer may leave before this settles.
      // Retain a failure only for the normal board error handler.
      const promise=read(before.params).then(value=>({value}),error=>({error}))
        .finally(()=>{reading=false;});
      reading=true;
      pending={state,moveRevision,key:before.key,promise};
    },
    use(batch,render){
      const request=pending;
      reset();
      if(!request||!batch.turns||request.key!==view()?.key)return false;
      if(request.moveRevision==null){
        if(request.state!==batch.state)return false;
      }else if(batch.revision!==request.moveRevision||
        !batch.events?.some(e=>e.kind==='move'&&e.revision===request.moveRevision))return false;
      offered=request;
      try{
        render();
        return offered===null;
      }finally{offered=null;}
    },
    take(){
      const request=offered;
      offered=null;
      if(!request)return null;
      return request.promise.then(result=>{
        if('error' in result)throw result.error;
        return result.value;
      });
    }
  };
}

// A successful, full, filtered read also checks art and closure. An active
// fight does not need a second board just because an idle timer elapsed.
export function artDue(lastCheck,now){return now-lastCheck>25000;}

// A decision, reconnect or other foreground read can overtake a scheduled
// background refresh. Only the exact rendered projection may discharge it.
export function refreshCoverage(){
  let epoch=0;
  const reads=new WeakMap();
  return {
    request(){epoch++;},
    begin(){return epoch;},
    loaded(fight,ticket){if(fight)reads.set(fight,ticket);},
    rendered(fight){
      if(!fight||!reads.has(fight))return false;
      const ticket=reads.get(fight);
      reads.delete(fight);
      return ticket===epoch;
    }
  };
}
