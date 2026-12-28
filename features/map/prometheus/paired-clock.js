// One animation timestamp, two independent submissions. If the board is
// busy, the lens can sample current authorised poses, but it may not expose
// a new model, unconfirmed equipment, a stale token or a hidden actor.
// Refreshes already validate room, map size and placement in rebind().
export function lensFrame(items,submitted){
  if(!submitted)return [];
  const visible=[];
  for(const item of items){
    const old=submitted.find(p=>p.id===item.id);
    if(!old?.shown||old.visual!==item.visual||old.model!==item.model||
       old.owner!==item.owner||old.kit!==item.kit||old.airId!==item.airId||
       old.data?.armed!==item.data?.armed||old.data?.mirror!==item.data?.mirror||
       old.scale!==item.scale||old.column!==item.column||old.row!==item.row)continue;
    visible.push({...item,shown:true,terrainY:old.terrainY,marker:old.marker});
  }
  return visible;
}
