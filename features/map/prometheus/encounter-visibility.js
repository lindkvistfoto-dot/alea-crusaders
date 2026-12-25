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
