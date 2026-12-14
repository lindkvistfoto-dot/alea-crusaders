// One RLS-filtered read after an ordinary GM attack. Never used to serve
// a player projection, or to confirm that a write succeeded.
export async function readAttackBoard(read,context,fight){
  if(!context.gm||!context.active||!context.separateBattle||context.id!==fight?.id||
     fight.status!=='active'||!Number.isSafeInteger(fight.round_number)||fight.round_number<1)return null;
  const round=fight.round_number;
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
    '&select=*,'+select.join(',')+'&actors.order=sort_order.asc,name_snapshot.asc'+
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
     row.session_id!==fight.session_id||row.status!=='active'||row.round_number!==round)return null;
  const snapshot={fight:{...row}};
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
  if(!snapshot.actors.some(a=>a.id===row.active_actor_id))return null;
  return snapshot;
}

export function attackRefresh({context,current,owner,simple,read,load}){
  const scope=new URLSearchParams(context.scope);
  const matches=fight=>fight?.id===context.id&&fight?.status==='active'&&
    fight.settings?.origin==='adventure'&&fight.settings.position_scope==='battle'&&
    ['campaign_id','session_id','map_id'].every(k=>fight[k]&&scope.get(k)==='eq.'+fight[k]);
  const available=()=>context.active&&context.presented&&context.gm&&context.separateBattle;
  // After the ordinary writes, read one fresh board. An attack can still
  // be awaiting a reaction. Never treat a pre-parry row as its resolution.
  return async function afterAttack({fight,owner:user,action},result,preserveSelectedTarget){
    const fallback=()=>load(null,{preserveSelectedTarget});
    const here=()=>context.active&&context.presented&&context.gm&&user&&owner()===user&&current()===fight;
    if(!here())return;
    const actor=fight.active_actor_id,round=fight.round_number;
    if(!available()||!result?.resolution_id||!matches(fight)||!simple()||fight.phase!=='movement'||
       action.combatant_id!==actor||action.round_number!==round)return fallback();
    let board;
    try{board=await read(fight);}catch{board=null;}
    if(!here())return;
    const saved=board?.actions.find(a=>a.id===action.id);
    if(!available()||!simple()||!board||!matches(board.fight)||board.fight.phase!=='movement'||
       board.fight.active_actor_id!==actor||board.fight.round_number!==round||
       board.fight.active_responder_id!=null||saved?.status!=='resolved'||
       saved.action_type!=='attack'||saved.combatant_id!==actor||saved.round_number!==round||
       !board.actors.some(a=>a.id===saved.target_combatant_id)||
       (result.parry_action_id&&!board.actions.some(a=>a.id===result.parry_action_id&&
         a.action_type==='parry'&&a.status==='resolved'&&a.round_number===round&&
         a.combatant_id===saved.target_combatant_id&&a.result?.reaction_to_action_id===action.id))||
       saved.result?.resolution_id!==result.resolution_id||
       saved.result.parry_decision!==result.parry_decision||
       saved.result.parry_action_id!==result.parry_action_id||
       saved.result.hit_resolved!==result.hit_resolved)return fallback();
    return load(fight.id,{preserveSelectedTarget,attackBoard:board});
  };
}
