// The map owns a figure, the campaign owns its source. Preparations stay in
// this SL tab until the existing start RPC snapshots the encounter actors.
const preparations=new Map();
const fields=['character_id','npc_character_id','npc_id','monster_id'];
export const sourceField=row=>fields.find(k=>row?.[k]);
export const sourceKey=row=>sourceField(row)+':'+row[sourceField(row)];
export const editable=row=>['monster_id','npc_id'].includes(sourceField(row));
export const category=row=>row.monster_id?'monster':row.character_id?'character':'npc';
export function rosterKey(v){
  const user=typeof supabaseSession!=='undefined'&&supabaseSession?.user?.id;
  if(!user||!v?.campaign||!v.map?.id||!v.session)return null;
  return JSON.stringify([user,v.campaign,v.map.id,v.session]);
}
export function preparation(v){
  const key=rosterKey(v);
  if(!key)return;
  if(!preparations.has(key))preparations.set(key,{profiles:new Map(),reserves:[]});
  return preparations.get(key);
}
const key=row=>JSON.stringify([row.id,sourceKey(row)]);
export function profileOf(plan,row){
  if(plan&&row?.id&&editable(row))return plan.profiles.get(key(row));
}
export function setProfile(plan,row,patch){
  if(!plan||!row?.id||!editable(row))return;
  if(!patch){plan.profiles.delete(key(row));return;}
  const {name_snapshot,current_kp,max_kp,current_psy,max_psy,movement_max,state}=patch;
  const {attributes,smi,sty,sto,attack_profile}=state;
  plan.profiles.set(key(row),structuredClone({name_snapshot,current_kp,max_kp,current_psy,max_psy,
    movement_max,state:{attributes,smi,sty,sto,attack_profile}}));
}
export function encounterProfile(v,row,base){
  const patch=profileOf(preparations.get(rosterKey(v)),row);
  if(!patch)return base;
  const {state,...values}=structuredClone(patch);
  return {...base,...values,...state};
}
export function addReserve(plan,source,hidden=true){
  const field=sourceField(source);
  if(!plan||!field)return;
  const row={id:crypto.randomUUID(),[field]:source[field],name:source.name,
    race:source.race,gender:source.gender,player_visible:!hidden,reserve:true};
  plan.reserves.push(row);
  setProfile(plan,row,profileOf(plan,source));
  return row;
}
export function removeReserve(plan,row){
  const index=plan.reserves.indexOf(row);
  if(index<0)return false;
  plan.reserves.splice(index,1);
  setProfile(plan,row,null);
  return true;
}
export function placeReserve(plan,row,id){
  if(!id||!plan.reserves.includes(row))return false;
  const patch=profileOf(plan,row);
  if(patch)setProfile(plan,{...row,id},patch);
  return removeReserve(plan,row);
}
