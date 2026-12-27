import {bystridVillage} from './gaia-layout.js';
import {areaPoints,onSegment,validPolygon,polygonsOverlap} from '../polygon-edit-geometry.js';
import {doorAngle,doorEnds,doorStyle} from '../door-geometry.js';
import {contains,segments} from '../kartakademin-geometry.js';
import {wallStrip} from '../kartakademin-surfaces.js';

// The only output is drawable map-space geometry. In particular, never
// publish object IDs, names, lock grades, collision masks or image URLs.
const list=value=>Array.isArray(value)?value:[];
const number=value=>value==null||value===''?NaN:Number(value);
const rad=Math.PI/180;
const onMap=(row,map)=>row?.map_id==null||row.map_id===map.id;
const allowed=row=>row?.player_visible!==false&&row?.visible_to_players!==false&&
  (!row?.secret_door||row.player_visible===true);

function region(points){
  const edges=segments(points);
  return {edges,points,inside:p=>edges.some(([a,b])=>onSegment(p,a,b))||contains(points,p)};
}
function access(map,areas,limited){
  const edges=[],include=[],exclude=[];
  const w=number(map.width),h=number(map.height);
  if(!(w>0&&h>0&&Number.isFinite(w+h)))return;
  const frame=region([[0,0],[w,0],[w,h],[0,h]]);
  edges.push(...frame.edges);
  if(limited)for(const area of list(areas)){
    if(!area||!onMap(area,map))continue;
    const points=areaPoints(area);
    const data=area.shape_data;
    if(!validPolygon(points)||
       area.shape_type==='rect'&&!(data.width>0&&data.height>0))return;
    const shape=region(points);
    // Matches the object editor. An unknown island overrides a larger
    // explored polygon, even when both contain the centre of a prop.
    (area.status==='explored'&&allowed(area)?include:exclude).push(shape);
    edges.push(...shape.edges);
  }
  if(limited&&!include.length)return;
  const inside=p=>frame.inside(p)&&(!limited||
    include.some(s=>s.inside(p))&&!exclude.some(s=>s.inside(p)));
  const covered=points=>points.every(inside)&&!exclude.some(s=>polygonsOverlap(s.points,points));
  return {edges,inside,covered};
}

function rectangle(x,y,w,d,angle){
  const c=Math.cos(angle)/2,s=Math.sin(angle)/2;
  return [[-w,-d],[w,-d],[w,d],[-w,d]].map(([u,v])=>[x+c*u-s*v,y+s*u+c*v]);
}

const props=new Map([
  ['table','table'],['bord','table'],['chair','chair'],['stol','chair'],
  ['chest','chest'],['kista','chest'],['barrel','barrel'],['tunna','barrel'],
  ['box','crate'],['crate','crate'],['låda','crate'],['column','column'],
  ['pillar','column'],['pelare','column'],['bed','bed'],['säng','bed']
]);

function objectsFor(room,mask,source,rows){
  const {config,map,separate,gm,objects}=source;
  const ppm=number(config?.pixelsPerMeter)||number(map.pixels_per_meter);
  const cuts=[];
  for(const row of rows){
    if(!row||!onMap(row,map)||!gm&&!allowed(row))continue;
    const def=separate?row:row.definition||objects.definition?.(row.object_definition_id);
    if(!def)continue;
    const scale=number(row.scale_factor??1)*ppm;
    const width=separate?number(row.width):number(def.width_m)*scale;
    const depth=separate?number(row.depth):number(def.depth_m)*scale;
    const x=number(row.x),y=number(row.y),rotation=number(row.rotation??0),angle=rotation*rad;
    if(!(width>0&&depth>0&&Number.isFinite(x+y+width+depth+angle))||
       width>Math.hypot(map.width,map.height)||depth>Math.hypot(map.width,map.height)||
       !mask.inside([x,y]))continue;
    const type=String(separate?row.kind:row.opening_kind??row.opening?.kind??def.object_type).toLowerCase();
    const style=doorStyle(def);
    if(type==='door'||row.door_swing!=null||style){
      // A floor hatch should keep its authorised flat artwork.
      if(style==='hatch')continue;
      const [a,b]=doorEnds({x,y,rotation},width);
      const swing=doorAngle(row)*rad;
      if(!mask.inside(a)||!mask.inside(b)||!Number.isFinite(swing)||Math.abs(swing)>Math.PI||
         !gm&&!separate&&!mask.covered(rectangle(x,y,width,depth,angle)))continue;
      const material=style?.startsWith('iron')?'iron':style?.startsWith('stone')?'stone':'wood';
      room.doors.push({a,b,material,open:swing!==0,swing,double:!!style?.endsWith('-double')});
      const passage=separate?number(row.passage_depth):number(row.passage_depth_m)*ppm;
      const band=Math.max(depth,Number.isFinite(passage)?passage:0);
      cuts.push(region(rectangle(x,y,width,band,angle)));
    }else{
      const kind=props.get(type);
      if(!kind||!mask.covered(rectangle(x,y,width,depth,angle)))continue;
      room.props.push({x,y,kind,angle,width,depth});
    }
  }
  return cuts;
}

// Split a wall exactly at room boundaries and jambs, including collinear
// cuts. Sampling only the original ends would bridge hidden rooms.
function splitWall(room,a,b,material,mask,cuts){
  const dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy;
  if(!(length2>0&&Number.isFinite(length2)))return;
  const times=[0,1],add=t=>{if(t>0&&t<1)times.push(t);};
  function edge([p,q]){
    const x=p[0]-a[0],y=p[1]-a[1],u=q[0]-p[0],v=q[1]-p[1],det=dx*v-dy*u;
    if(Math.abs(det)<1e-8){
      if(Math.abs(x*dy-y*dx)<1e-8){
        add((x*dx+y*dy)/length2);add(((x+u)*dx+(y+v)*dy)/length2);
      }
    }else{
      const s=(x*dy-y*dx)/det;
      if(s>=0&&s<=1)add((x*v-y*u)/det);
    }
  }
  mask.edges.forEach(edge);
  for(const cut of cuts)cut.edges.forEach(edge);
  times.sort((t,u)=>t-u);
  const at=t=>[a[0]+t*dx,a[1]+t*dy];
  for(let i=1;i<times.length;i++){
    const t=times[i-1],u=times[i];
    if((u-t)*Math.sqrt(length2)<.01)continue;
    const mid=at((t+u)/2);
    if(mask.inside(mid)&&!cuts.some(c=>c.inside(mid)))room.walls.push({a:at(t),b:at(u),material});
  }
}

// The encounter has already filtered by round and effect binding. A broken
// section leaves a real gap. Its neighbours must not recreate it from EG.
function stoneWalls(room,source,mask){
  const {sections,grid,map,gm}=source;
  if(!grid||!Array.isArray(sections)||!sections.length)return;
  const {xPitch,rowPitch,offsetX,offsetY}=grid;
  if(!(xPitch>0&&rowPitch>0&&[xPitch,rowPitch,offsetX,offsetY].every(Number.isFinite)))return;
  const built=new Set();
  for(const row of sections){
    const p=row?.parameters,q=row?.center_q,r=row?.center_r;
    if(p?.shape!=='stenvagg'||row.status!=='active'||!(p.hp>0)||
       ![0,1,2].includes(p.axis)||!Number.isInteger(q)||!Number.isInteger(r)||
       !onMap(row,map)||!gm&&!allowed(row))continue;
    const x=offsetX+xPitch*(q+r/2),y=offsetY+rowPitch*r,key=q+','+r+','+p.axis;
    if(built.has(key)||!mask.inside([x,y]))continue;
    const dx=[.5,.25,-.25][p.axis]*xPitch,dy=p.axis?rowPitch/2:0;
    const before=room.walls.length;
    splitWall(room,[x-dx,y-dy],[x+dx,y+dy],'stone',mask,[]);
    if(room.walls.length>before)built.add(key);
  }
  room.stoneSections=built.size;
}

// Keep the viewer's mask local to the reader. Never attach map data to a
// drawable snapshot. Reuse its exact region test for moving pick targets.
const origins=new WeakMap();
export const roomContains=(room,x,y)=>origins.get(room)?.([x,y])===true;

function build(source,rows){
  const {gm,map,config,areas,separate}=source;
  const room={walls:[],doors:[],props:[],stoneSections:0};
  const mask=access(map,areas,!gm&&!separate);
  if(!mask)return room;
  origins.set(room,mask.inside);
  const village=bystridVillage(source,mask);
  if(village)room.village=village;
  if(source.lamps?.length)room.lamps=source.lamps.filter(l=>mask.inside([l.x,l.y]));
  const cuts=objectsFor(room,mask,source,rows);
  // Only painted wall faces are architecture. The player's academy RPC
  // explicitly supplies visibleFaces. A raw blocker may be a secret.
  const surfaces=gm?config?.geometry:config?.visibleFaces;
  for(const shape of list(surfaces)){
    if(!shape||!onMap(shape,map)||!gm&&!allowed(shape)||gm&&shape.light!==true||
       !Array.isArray(shape.points)||!Array.isArray(shape.face)||!wallStrip(shape))continue;
    splitWall(room,shape.points[0],shape.points[1],shape.material==='wood'?'wood':'stone',mask,cuts);
  }
  stoneWalls(room,source,mask);
  return room;
}

// One reader per viewer/board. The game replaces config and object snapshots
// on refresh. Opening results and discovery flags can also change in place.
export function createRoomSource(){
  let previous=[],room;
  return function read(source={}){
    const {map,config,areas,objects,openings,grid,sections}=source;
    const gm=source.gm===true,separate=source.separate===true;
    // A standalone battle has no exploration mask. Its own map must be
    // released in full under exactly the same gate as separateEncounterBoard.
    const released=!separate||map?.player_visible===true&&map?.fully_revealed===true;
    if(source.active===false||!map||!gm&&(!allowed(map)||!released)){
      previous=[];room=undefined;return;
    }
    const authorized=gm||objects?.player===true;
    const rows=list(separate?openings:authorized?objects?.rows:null);
    const surfaces=list(gm?config?.geometry:config?.visibleFaces);
    const keys=[gm,separate,source.battle,config?.freeSight,source.gaia?.width,source.gaia?.height,map.fully_revealed,map.player_visible,
      source.lamps,map.id,map.width,map.height,map.pixels_per_meter,config,
      config?.pixelsPerMeter,objects?.definition,rows.length,surfaces.length];
    for(const shape of surfaces)keys.push(shape,shape?.map_id,allowed(shape));
    if(!gm&&!separate)for(const a of list(areas))keys.push(a?.map_id,a?.shape_data,a?.status,allowed(a));
    for(const o of rows)keys.push(o,o?.map_id,o?.x,o?.y,o?.rotation,o?.scale_factor,
      o?.opened,o?.opening?.grade,o?.door_swing,allowed(o));
    if(Array.isArray(sections)&&sections.length){
      keys.push(grid?.xPitch,grid?.rowPitch,grid?.offsetX,grid?.offsetY);
      for(const row of sections)keys.push(row,row?.status,row?.parameters?.hp,allowed(row));
    }
    if(keys.length===previous.length&&keys.every((v,i)=>previous[i]===v))return room;
    room=build({...source,gm,separate},rows);
    previous=keys;
    return room;
  };
}
