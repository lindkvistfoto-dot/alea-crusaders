import {doorLeaves} from './door-geometry.js';
import {intersectsObjectStep} from './room-objects.js';

const isOpening=a=>a?.source_data?.magic_binding?.code==='spell_oppna';
const pos=(g,c)=>[g.offsetX+g.xPitch*(c.q+c.r/2),g.offsetY+g.rowPitch*c.r];
export function touchable(rows,footprint){
 return rows.filter(o=>!o.opened&&!o.unlocked&&footprint.some(c=>{
  const q=c.q-o.q,r=c.r-o.r;
  return Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r))<=1;
 }));
}
export function doorBetween(rows,a,b){
 return rows.some(o=>o.kind==='door'&&(!o.opened||o.door_swing!=null)&&doorLeaves(o).some(leaf=>intersectsObjectStep(leaf,leaf,a,b)));
}

// The embedded player sends an object ID, never a roll, EG or an object patch.
// Both the GM and the database validate the target again at resolution.
export function installOpening(context,rpc,reloadTerrain){
 let rows=[],error=false,pick,seen,seq=0,visuals,loading,last,readyAction;
 const options=actor=>actor&&!actor.state?.jordvag?.inside?touchable(rows,combatFootprintCells(actor)):[];
 function selected(actor,action){
  const choices=options(actor);
  if(pick&&pick.action===action?.id)return choices.find(o=>o.id===pick.id);
  return choices.length===1?choices[0]:null;
 }
 function choose(actor,action,id){
  if(!isOpening(action)||action.status!=='planned'||!options(actor).some(o=>o.id===id))return false;
  pick={action:action.id,id};return true;
 }
 function select(id){
  const actor=combatActiveActor();
  if(!actor||(!context.gm&&!globalThis.aleaPlayerTurns?.can(actor)))return;
  if(choose(actor,combatChosenAction(actor),id))renderCombat();
 }
 async function refresh(){
  const mine=++seq;
  try{
   const next=await rpc('read_open_spell_objects',{p_fight:context.id});
   if(!Array.isArray(next))throw Error('Kartobjekten saknas.');
   if(seq!==mine)return false;
   rows=next;error=false;return true;
  }catch(e){
   if(mine===seq){rows=[];error=true;}
   console.warn('Kunde inte läsa lås på kartan.',e);return false;
  }
 }
 function chooser(actor,action){
  const items=options(actor),chosen=selected(actor,action);
  const info=error?'Kunde inte läsa kartans lås.':!items.length?'Inget synligt lås inom beröringsavstånd.':'Välj ett lås på kartan eller här.';
  return '<div class="combat-spell-choice"><b>Öppna · beröring</b><small>'+info+'</small>'+
   items.map(o=>'<button type="button" class="combat-weapon-choice-btn'+(o===chosen?' active':'')+
    '" aria-pressed="'+(o===chosen)+'" onclick="aleaOpenSpell.select(\''+o.id+'\')">'+
    escAttr(o.name)+' · '+o.q+', '+o.r+(o.sealed?' · Förseglad':' · Låst')+'</button>').join('')+
   '<button type="button" class="smallbtn" onclick="aleaOpenSpell.reload()">Uppdatera lås</button></div>';
 }
 function sync(body,fight,actions,g){
  if(fight.id!==context.id||!g)return;
  const root=body.querySelector('.combat-map-svg');if(!root)return;
  const user=combatActiveActor(),action=user&&combatChosenAction(user);
  const aiming=isOpening(action)&&action.status==='planned'&&action.source_data.casting_spell&&
    fight.round_number>=action.source_data.ready_round;
  if(aiming&&readyAction!==action.id){
   readyAction=action.id;
   if(seen)void reload();
  }
  const effects=[];
  const initial=!seen;
  seen??=new Set();
  let changed=false;
  for(const a of actions){
   if(a.status!=='resolved'||!isOpening(a)||!a.result?.opening||seen.has(a.id))continue;
   seen.add(a.id);
   if(initial)continue;
   const {id,outcome}=a.result.opening;
   if(outcome!=='hold'&&outcome!=='miss')changed=true;
   if(a.result.cast_round===fight.round_number){
    const row=rows.find(o=>o.id===id);
    if(row&&['hold','break','plain'].includes(outcome)){
     if(outcome!=='hold'){row.opened=true;row.sealed=false;}
     const caster=combatants.find(c=>c.id===a.combatant_id);
     if(caster&&context.motion!==0&&!document.hidden)effects.push({id,outcome,from:pos(g,caster)});
    }
   }
  }
  if(changed)void refreshDoors();
  if(!rows.length&&!visuals)return;
  const layer=document.createElementNS(root.namespaceURI,'g');
  layer.setAttribute('data-open-layer','');layer.setAttribute('pointer-events','none');
  const before=root.querySelector('.combat-token-group');
  if(before?.parentNode===root)root.insertBefore(layer,before);else root.append(layer);
  const choices=aiming?options(user):[];
  if(!visuals&&loading&&last)effects.unshift(...last.effects);
  last={layer,rows,choices,selected:aiming?selected(user,action):null,select,g,effects};
  if(visuals)return visuals.sync(last);
  if(!loading)loading=import('../combat/open-pixi.js').then(fx=>{
   visuals=fx;fx.sync(last);
  }).catch(e=>{loading=null;console.warn('Öppna · kartbilden kunde inte visas.',e)});
 }
 async function reload(){await refresh();if(context.active&&activeCombat?.id===context.id)renderCombat()}
 async function refreshDoors(){
  await Promise.all([reloadTerrain(),refresh()]);
  if(context.active&&activeCombat?.id===context.id)renderCombat();
 }
 async function verify(actor,action){
  const id=selected(actor,action)?.id;
  if(id&&await refresh())return options(actor).find(o=>o.id===id);
 }
 function obscures(a,b,g){
  return rows.length&&g&&doorBetween(rows,pos(g,a),pos(g,b));
 }
 return {sync,select,choose,selected,chooser,refresh,refreshDoors,verify,reload,obscures,roomOpenings:()=>error?[]:rows};
}
