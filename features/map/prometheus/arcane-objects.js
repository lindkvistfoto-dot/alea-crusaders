import {doorLeaves,doorAngle,doorStyle} from '../door-geometry.js';
import {containsObjectPoint,openingKind} from '../room-objects.js';
import {areaPoints} from '../polygon-edit-geometry.js';
import {contains} from '../kartakademin-geometry.js';

// The artwork has pointer-events:none. Test the actual rotated leaves rather
// than treating the empty passage of a swung door as a clickable object.
export function objectAt(point,{rows,definition,size,manager,areas,mapId}){
  if(!point||!Number.isFinite(point[0]+point[1]))return;
  if(!manager){
    const visible=areas.filter(a=>!a.map_id||a.map_id===mapId).filter(a=>contains(areaPoints(a),point));
    if(!visible.length||visible.some(a=>a.status!=='explored'||a.player_visible===false||a.visible_to_players===false))return;
  }
  for(let i=rows.length-1;i>=0;i--){
    const row=rows[i];
    if(!manager&&(row.player_visible===false||row.secret_door))continue;
    const def=definition(row.object_definition_id);
    if(!def)continue;
    const box=size(row,def);
    if(!box?.width||!box.depth)continue;
    const door=row.door_swing!=null||row.opening?.kind==='door'||row.opening_kind==='door'||openingKind(def)==='door';
    const leaves=door?doorLeaves({...row,width:box.width,door_style:doorStyle(def)}):[{...row,width:box.width}];
    if(!leaves.some(leaf=>containsObjectPoint(leaf,{width:leaf.width,depth:door?Math.max(box.depth,leaf.width*.19):box.depth},point)))continue;
    const opened=door&&!!doorAngle(row),grade=row.opening?.grade;
    const locked=manager&&grade!=null&&grade>=0;
    const subtitle=!door?'Föremål':opened?'Öppen':locked?(grade>0?'Förseglad':'Låst'):'Stängd';
    return {id:row.id,title:def.name||'Objekt',subtitle,change:manager&&door&&!locked?(opened?'closed':-1):undefined};
  }
}
