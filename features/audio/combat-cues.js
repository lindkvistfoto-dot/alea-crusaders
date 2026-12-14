// One request for cues from the same browser task, one row per sound.
// A delayed response must not hold up the next roll or a manual cue.
export function combatCues(allowed,write){
  let pending;
  return row=>{
    if(!pending||pending.scope!==row.campaign_id||pending.owner!==row.created_by){
      const batch={scope:row.campaign_id,owner:row.created_by,rows:[]};
      pending=batch;
      batch.done=new Promise(resolve=>setTimeout(resolve,0)).then(async()=>{
        if(pending!==batch)return false;
        pending=null;
        if(!allowed(batch.scope,batch.owner))return false;
        try{
          await write(batch.rows.length===1?batch.rows[0]:batch.rows);
          return true;
        }catch(error){
          console.warn('Kunde inte dela automatiskt stridsljud',error);
          return false;
        }
      });
    }
    pending.rows.push(row);
    return pending.done;
  };
}
