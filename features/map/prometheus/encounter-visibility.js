// A separate prepared board has no exploration SVG. Use its authorized roster
// and its own map only. Never infer visibility from missing discovery data.
export function cameraAccess(context,fight,actors,p){
  if(context.gm)return true;
  if(context.separateBattle){
    const map=context.map;
    if(!context.active||!map?.id||map.player_visible!==true||map.fully_revealed!==true||
       !fight?.id||fight.id!==context.id||fight.map_id!==map.id||!p?.id)return false;
    return actors.some(a=>a.id===p.id&&a.visible_to_players===true&&
      !a.state?.in_reserve&&['active','dead'].includes(a.status));
  }
  const clip=p.visual?.ownerSVGElement?.querySelector('#encounter-discovery');
  if(!clip)return false;
  for(const area of clip.children)if(area.isPointInFill?.({x:p.x,y:p.y}))return true;
  return false;
}

// The active light is removed as soon as KP reaches zero. The guard may
// still be finishing a cut against a previously submitted, authorised rig.
// This is an extra roster check, never a grant to load a dead summon.
// guardTakes also requires a prior visible, lit rig on this turn and
// current discovery of both participants. The light stays extinguished.
export function fallenFireVisible(fight,actors,id){
  if(!id||fight?.status!=='active')return false;
  const c=actors.find(a=>a.id===id),state=c?.state;
  return c?.status==='dead'&&c.current_kp===0&&c.visible_to_players===true&&
    c.combat_id===fight.id&&c.source_type==='npc'&&!!state?.summoning_action_id&&
    state.summon_template_key==='eldsalamander_frammanad'&&
    !state.in_reserve&&!state.summon_expired&&!state.summon_dismissed&&
    (!state.summon_last_round||fight.round_number<=state.summon_last_round);
}
