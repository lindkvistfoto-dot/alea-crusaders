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

// Only the GM's DEV viewer calls this read. Let PostgREST apply the caller's
// row policies to every relation in one statement. Keep the action and log
// predicates in sync with loadActiveCombat. Fall back on any incomplete page.
export async function readGmStepBoard(read,context,fight){
  if(!context.gm||!context.active||context.id!==fight?.id||fight.status!=='active'||
     !Number.isSafeInteger(fight.round_number)||fight.round_number<1)return null;
  const round=fight.round_number;
  const children={actors:'combatants',hexes:'combat_hexes',objects:'combat_battlefield_objects',
    actions:'combat_actions',log:'combat_log',triggers:'combat_log',indicators:'combat_log',
    effects:'combatant_effects',areas:'combat_area_effects',ammo:'combat_ammunition_spends'};
  const select=Object.entries(children).map(([key,name])=>{
    const fields=key==='indicators'?'id,round_number,phase,actor_id,target_id,event_type,details,player_visible':'*';
    return key+':'+name+'!'+name+'_combat_id_fkey('+fields+')';
  });
  const path='combat_instances?id=eq.'+encodeURIComponent(fight.id)+'&'+context.scope+
    '&select=*,'+select.join(',')+'&actors.order=sort_order.asc,name_snapshot.asc'+
    '&hexes.order=r.asc,q.asc&objects.order=r.asc,q.asc'+
    '&actions.and=(or(round_number.gte.'+Math.max(1,round-1)+',result->>cast_round.eq.'+round+
    ',and(action_type.eq.parry,status.eq.resolved,result->shield_durability->>destroyed.eq.true),and(action_type.eq.spell,status.eq.planned,source_data->>casting_spell.eq.true)))'+
    '&actions.order=round_number.desc,sequence.asc,created_at.asc'+
    '&log.or=(event_type.neq.gm_event_pending,details->>queue_status.eq.pending)&log.order=created_at.desc,id.desc&log.limit=60'+
    '&triggers.event_type=eq.gm_hex_trigger&triggers.order=created_at.desc,id.desc'+
    '&indicators.or=(phase.eq.damage,event_type.in.(turn_end,turn_undo))&indicators.id=gt.0&indicators.order=id.asc'+
    '&effects.order=created_at.asc&areas.order=created_at.asc&ammo.order=created_at.asc';
  const [row]=await read(path);
  if(row?.id!==fight.id||row.campaign_id!==fight.campaign_id||row.map_id!==fight.map_id||
     row.session_id!==fight.session_id||row.status!=='active'||row.round_number!==round)return null;
  const snapshot={fight:{...row}};
  for(const key of Object.keys(children)){
    if(!Array.isArray(row[key])||row[key].length>=60)return null;
    snapshot[key]=row[key];
    delete snapshot.fight[key];
  }
  // Effect resolution needs a fresh registry. Leave it to the full loader.
  if(snapshot.effects.length||snapshot.areas.length||!snapshot.actors.some(a=>a.id===row.active_actor_id))return null;
  return snapshot;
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
