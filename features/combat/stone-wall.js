// Coordinates and damage are stored in the encounter, never in the map template.
const axes=[[1,0],[0,1],[-1,1]];
export const stoneCode='area_stenvagg';
export const strength=45;
export const isWall=data=>data?.magic_binding?.code===stoneCode;
export const isSection=row=>row?.parameters?.shape==='stenvagg';
export function cells(data){
 const center=data.area_center,axis=axes[data.wall_axis??0],eg=Number(data.effect_grade);
 if(!axis||!Number.isInteger(center?.q)||!Number.isInteger(center.r)||!Number.isInteger(eg)||eg<1||eg>99)return [];
 const result=[];
 for(let i=-eg;i<=eg;i++)result.push({q:center.q+i*axis[0],r:center.r+i*axis[1],offset:i});
 return result;
}
// Use the original spell FV even for a planned cast carrying the old wall_s.
export function metrics(data){
 const raw=data.spell_fv;
 const fv=typeof raw==='string'&&/^\d+$/.test(raw.trim())?Number(raw):raw;
 if(!Number.isSafeInteger(fv)||fv<1)return null;
 return {fv,range:Math.floor(fv/2)*(1+(data.range_eg??0)),seconds:fv*15*(1+(data.duration_eg??0))};
}
export function plan(data,board,occupied,distance,geometry){
 const path=cells(data);
 const failed=reason=>({path,reason});
 if(!path.length)return failed('Välj en mitthex.');
 const terrain=new Map(board.map(c=>[c.key,c]));
 const limit=metrics(data);
 if(!limit)return failed('Stenvägg saknar giltigt FV. Välj besvärjelsen igen.');
 for(const h of path){
  const key=h.q+','+h.r,c=terrain.get(key);
  if(!c||c.x<0||c.y<0||c.x>=geometry.width||c.y>=geometry.height)return failed('Hela muren måste rymmas på kartan.');
  if(distance(h)>limit.range)return failed('En del av muren hamnar utanför räckvidden.');
  if(c.movement_mode==='blocked'||c.object||occupied.has(key))return failed('Muren behöver fria hexar på mark eller stengolv.');
 }
 return {path,reason:''};
}
export function sections(data,area){
 const {area_center,wall_axis=0,effect_grade}=data;
 const limit=metrics(data);
 if(!limit)throw Error('Stenvägg saknar giltigt FV.');
 return cells(data).map(({q,r,offset})=>({
  ...area,center_q:q,center_r:r,radius:0,
  parameters:{...area.parameters,shape:'stenvagg',origin:area_center,axis:wall_axis,eg:Number(effect_grade),
   offset,hp:strength,seconds:limit.seconds}
 }));
}
export function groups(rows){
 const groups=new Map();
 for(const row of rows.filter(isSection)){
  const id=row.parameters.source_action_id;
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(row);
 }
 for(const rows of groups.values())rows.sort((a,b)=>a.parameters.offset-b.parameters.offset);
 return groups;
}
export function damage(row,amount){
 if(!isSection(row)||!Number.isSafeInteger(amount)||amount<=0)throw Error('Ange ett positivt heltal.');
 const hp=Math.max(0,row.parameters.hp-amount);
 return {parameters:{...row.parameters,hp},status:hp?'active':'removed'};
}

// Don't pull the Pixi renderer into an encounter without walls. Keep the
// placeholder within the SVG discovery clip even while the module loads.
let fx,loading,latest,previous;
function sync(body,encounter,rows,geometry){
 const live=rows.filter(isSection),animate=previous===encounter;
 previous=encounter;
 if(!fx&&!loading&&!live.length)return;
 const root=body.querySelector('[data-stone-layer]');
 latest={root,encounter,live,geometry,animate};
 if(fx)return fx.sync(latest);
 if(!loading)loading=import('./stone-wall-pixi.js').then(module=>{
  fx=module;fx.sync(latest);
 }).catch(error=>{loading=null;console.warn('Stenvägg visas med kartans hexmarkeringar',error);});
}
globalThis.aleaStoneWall={isWall,isSection,cells,metrics,sections,plan,groups,damage,sync};
