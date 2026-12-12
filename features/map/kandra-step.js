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
export const revisionSelect='signal:adventure_live_signals!adventure_live_signals_encounter_id_fkey(state_revision)';
export function boardChanged(current,revision,fresh){
  const next=fresh?.signal?.state_revision;
  return !current||!Number.isSafeInteger(next)||next!==revision||fresh.updated_at!==current.updated_at;
}

export async function readGmStepBoard(read,context,fight,boundary=null,revision=false){
  if(!context.gm||!context.active||context.id!==fight?.id||fight.status!=='active'||
     !Number.isSafeInteger(fight.round_number)||fight.round_number<1)return null;
  // Round recovery and completed GM writes can ask for one specific
  // transition. The result still requires a matching, complete snapshot.
  if(boundary!==null&&boundary!=='initiative'&&boundary!=='completed'&&boundary!=='resolved')return null;
  const starting=boundary==='initiative';
  const round=fight.round_number+(starting||boundary==='resolved'?1:0);
  const expectedStatus=boundary==='completed'?'completed':'active';
  // Match combatReadIndicatorRows. A full indicator page needs its
  // paginated reader, even if the visible log only has 60 entries.
  const indicatorPage=500;
  const children={actors:'combatants',hexes:'combat_hexes',objects:'combat_battlefield_objects',
    actions:'combat_actions',log:'combat_log',triggers:'combat_log',indicators:'combat_log',
    effects:'combatant_effects',areas:'combat_area_effects',ammo:'combat_ammunition_spends'};
  const select=Object.entries(children).map(([key,name])=>{
    const fields=key==='indicators'?'id,round_number,phase,actor_id,target_id,event_type,details,player_visible':'*';
    return key+':'+name+'!'+name+'_combat_id_fkey('+fields+')';
  });
  const path='combat_instances?id=eq.'+encodeURIComponent(fight.id)+'&'+context.scope+
    '&select=*,'+select.join(',')+(revision?','+revisionSelect:'')+'&actors.order=sort_order.asc,name_snapshot.asc'+
    '&hexes.order=r.asc,q.asc&objects.order=r.asc,q.asc'+
    '&actions.and=(or(round_number.gte.'+Math.max(1,round-1)+',result->>cast_round.eq.'+round+
    ',and(action_type.eq.parry,status.eq.resolved,result->shield_durability->>destroyed.eq.true),and(action_type.eq.spell,status.eq.planned,source_data->>casting_spell.eq.true)))'+
    '&actions.order=round_number.desc,sequence.asc,created_at.asc'+
    '&log.or=(event_type.neq.gm_event_pending,details->>queue_status.eq.pending)&log.order=created_at.desc,id.desc&log.limit=60'+
    '&triggers.event_type=eq.gm_hex_trigger&triggers.order=created_at.desc,id.desc'+
    '&indicators.or=(phase.eq.damage,event_type.in.(turn_end,turn_undo))&indicators.id=gt.0&indicators.order=id.asc&indicators.limit='+indicatorPage+
    '&effects.order=created_at.asc&areas.order=created_at.asc&ammo.order=created_at.asc';
  const [row]=await read(path);
  if(row?.id!==fight.id||row.campaign_id!==fight.campaign_id||row.map_id!==fight.map_id||
     row.session_id!==fight.session_id||row.status!==expectedStatus||row.round_number!==round)return null;
  if(starting&&(row.phase!=='initiative'||row.initiative?.status!=='pending'||
     row.active_actor_id!==null||row.active_responder_id!==null))return null;
  if(boundary==='resolved'&&(row.phase!=='movement'||row.initiative?.status!=='resolved'||
     row.active_actor_id!==row.initiative.order?.[0]||row.active_responder_id!=null||
     row.settings?.turn_undo_current?.actor_id!==row.active_actor_id||
     row.settings.turn_undo_current.round_number!==round))return null;
  const snapshot={fight:{...row}};
  if(revision){
    snapshot.revision=row.signal?.state_revision;
    delete snapshot.fight.signal;
  }
  for(const key of Object.keys(children)){
    // The full loader also requests exactly the 60 newest log entries.
    // Indicators (including older damage and undo) are fetched separately.
    // A full log window is complete, unlike a capped roster or action list.
    const limit=key==='indicators'?indicatorPage:60;
    if(!Array.isArray(row[key])||(key==='log'?row[key].length>60:row[key].length>=limit))return null;
    snapshot[key]=row[key];
    delete snapshot.fight[key];
  }
  // Effect resolution needs a fresh registry. Leave it to the full loader.
  if(snapshot.effects.length||snapshot.areas.length||!snapshot.actors.length)return null;
  if(!starting&&!snapshot.actors.some(a=>a.id===row.active_actor_id))return null;
  return snapshot;
}

// The GM is only a viewer of this movement. An authorised push can start
// travel; the subsequent read repairs a missed push, including on reconnect.
export function gmStepViewer({travel,available,load,changed,geometry,deciding=()=>false}){
  let pending,reading=false,revision=0,applying=null,handoff=false;
  function schedule(){
    if(!pending)pending=setTimeout(()=>{
      pending=null;
      void check();
    },275);
  }
  async function check(recoverRound=false){
    if(pending||reading||!available()||deciding())return;
    reading=true;
    try{
      const immediate=handoff;
      handoff=false;
      if((immediate||recoverRound||await changed())&&available()&&!deciding()){
        applying=Promise.resolve(recoverRound&&!immediate?load('resolved'):load());
        await applying;
      }
    }
    catch{ /* next regular GM tick reconciles again */ }
    finally{reading=false;applying=null;if(handoff)void check();}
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
    recoverRound:()=>check(true),
    // A follow-up decision must not replace the board in the middle of
    // applying a previous movement. A queued check is safe to skip.
    waitForRender(){return applying?.catch(()=>{});},
    handoff(){
      if(!available()||deciding())return;
      clearTimeout(pending);pending=null;handoff=true;
      void check();
    },
    stop(){handoff=false;clearTimeout(pending);pending=null;travel.clear();}
  };
}

// Opt in separately so the one-step fixture is still usable without routes.sql.
export function routeTrial(id){
  try{return stepTrial(id)&&window.sessionStorage.getItem('alea:kandra-route')===id;}
  catch{return false;}
}

export function previewRoute(actor,plan){
  if(plan.overflight||plan.startQ!==actor.q||plan.startR!==actor.r)return null;
  const path=plan.shortPath;
  if(!Array.isArray(path)||path.length<1||path.length>2||plan.q===actor.q&&plan.r===actor.r)return null;
  let from=actor;
  for(const next of path){
    if(!Number.isSafeInteger(next?.q)||!Number.isSafeInteger(next?.r))return null;
    const dx=next.q-from.q,dy=next.r-from.r;
    if(Math.max(Math.abs(dx),Math.abs(dy),Math.abs(dx+dy))!==1)return null;
    from=next;
  }
  return from.q===plan.q&&from.r===plan.r?{cost:plan.cost,path}:null;
}

export async function nearbyEdges(rpc,f,actor){
  const result=await rpc('kandra_nearby',{f,actor:actor.id});
  if(result?.actor!==actor.id||result.q!==actor.q||result.r!==actor.r||!Array.isArray(result.edges))
    throw Error('Startpositionen har ändrats. Välj förflyttning igen.');
  return result.edges;
}

export async function submitRoute(rpc,f,actor,version,command){
  const request_id=crypto.randomUUID();
  const via=command.path.length===2?command.path[0]:[null,null];
  const result=await rpc('kandra_route',{f,actor:actor.id,request_id,version,
    origin_q:actor.q,origin_r:actor.r,destination_q:command.q,destination_r:command.r,
    expected_cost:command.cost,via_q:via[0],via_r:via[1]});
  if(result?.id!==request_id)throw Error('Kvittot saknas. Kontrollera kartan.');
  return result;
}

// Never reuse an earlier receipt or release controls on a different turn.
export function matchesRoute(result,actor,command,round){
  const t=result?.turn;
  return result?.repeated===false&&result.actor===actor.id&&
    result.q===command.q&&result.r===command.r&&Number.isFinite(result.remaining)&&
    result.remaining===Number(actor.movement_remaining)-command.cost&&result.remaining>=0&&
    Number.isSafeInteger(result.revision)&&result.revision>0&&
    t?.round===round&&t.active===actor.id&&t.busy===false&&
    Array.isArray(t.owned)&&t.owned.includes(actor.id)&&Array.isArray(t.summons)&&
    typeof t.board==='string'&&t.board.length>0&&typeof t.version==='string'&&t.version.length>0;
}

// A single, disposable geometry read. Never predict cost, occupancy or the
// outcome. Limit speculative reads even if a re-render replaces the button.
export function nearbyPreview(read,now=()=>performance.now()){
  let entry;
  function get(actor,version){
    const key=JSON.stringify([actor.id,actor.q,actor.r,version]);
    if(!entry||entry.key!==key||now()-entry.at>4000){
      const current={key,at:now()};
      entry=current;
      current.rows=read(actor);
      current.rows.catch(()=>{if(entry===current)entry=null;});
    }
    return entry.rows;
  }
  return {
    prepare(actor,version){get(actor,version);},
    take(actor,version){
      const result=get(actor,version);
      entry=null;
      return result;
    },
    clear(){entry=null;}
  };
}
