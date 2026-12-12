// Short-lived DEV trial only. Each browser opts in to the same fight.
// PostgreSQL separately verifies the trial, the test identity and every step.
export function stepTrial(id){
  try{
    return window.ALEA_SUPABASE_CONFIG?.name==='development'&&
      window.sessionStorage.getItem('alea:kandra-step')===id;
  }catch{return false;}
}

// The preview already chose one destination. Rebuilding every reachable
// path on click would delay even sending it. SQL still checks each rule.
export function adjacentPlan(actor,plan){
  const dx=plan.q-actor.q,dy=plan.r-actor.r;
  if(plan.overflight||plan.startQ!==actor.q||plan.startR!==actor.r||
      Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dx+dy))!==1)return null;
  return {cost:plan.cost,path:[{q:plan.q,r:plan.r}]};
}

export async function submitStep(rpc,f,actor,version,command){
  if(command.path?.length!==1||command.overflight||command.path[0][0]!==command.q||
     command.path[0][1]!==command.r)throw Error('DEV-provet gäller ett steg på marken.');
  const request_id=crypto.randomUUID();
  const result=await rpc('kandra_step',{f,actor:actor.id,request_id,version,
    origin_q:actor.q,origin_r:actor.r,destination_q:command.q,destination_r:command.r,
    expected_cost:command.cost});
  if(result?.id!==request_id)throw Error('Kvittot saknas. Kontrollera kartan.');
}

// The GM is only a viewer of this movement. An authorised push can start
// travel; the subsequent read repairs a missed push, including on reconnect.
export function gmStepViewer({travel,available,load,changed,geometry}){
  let pending,reading=false,revision=0;
  function schedule(){
    if(!pending)pending=setTimeout(()=>{
      pending=null;
      void check();
    },275);
  }
  async function check(){
    if(pending||reading||!available())return;
    reading=true;
    try{if(await changed()&&available())await load();}
    catch{ /* next regular GM tick reconciles again */ }
    finally{reading=false;}
  }
  return {
    render(rows){
      travel.render(rows.map(r=>({id:r.id,cell:[r.q,r.r],
        token:document.querySelector('[data-token-id="'+CSS.escape(r.id)+'"]')})),geometry());
    },
    cue(e){
      if(e.kind!=='move'||!Number.isSafeInteger(e.revision)||e.revision<=revision||!available())return;
      revision=e.revision;
      travel.move(e.actor,e.data);
      schedule();
    },
    check,
    stop(){clearTimeout(pending);pending=null;travel.clear();}
  };
}
