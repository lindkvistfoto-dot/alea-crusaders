import {separateCamera} from './camera.js';
import {createSelection} from './selection.js';

// Keep tactical IDs inside the active frame. The parent only gets the
// labels, local selection and camera controls for the currently shown board.
export function connectOlympusBattle(context,host,surface,focus){
  if(!context.gm||window.ALEA_SUPABASE_CONFIG?.name!=='development')return;
  const owner=supabaseSession?.user?.id;
  if(!owner)return;
  let closed=false;
  const live=()=>!closed&&context.olympusActive(owner)&&activeCombat?.id===context.id&&
    activeCombat.status==='active'&&activeCombat.campaign_id===centralCampaignId&&!!surface();
  const active=()=>live()&&!combatMovementDrag;
  const sync=()=>{if(!closed)context.olympusSync();};
  const selection=createSelection({host,surface,active,
    tokenSelector:'.combat-token-group[data-token-id]',onChange:sync});
  const camera=context.camera?null:separateCamera();
  const slotCamera=camera&&{
    read:()=>active()?camera.read():null,
    apply:view=>active()&&camera.apply(view)
  };
  const visible=actor=>combatIndicatorActorVisible(actor,true);
  context.attach({olympusBattle(){
    if(!live())return null;
    const rows=combatants.filter(visible).map(actor=>({
      id:actor.id,name:actor.name_snapshot||'Kombatant',active:actor.id===activeCombat.active_actor_id
    }));
    const actor=rows.find(row=>row.active);
    const turn='SR '+(activeCombat.round_number||1)+(actor?' · '+actor.name:'');
    return {rows,turn,slotCamera,selected:selection.ids(),
      clear(){if(live())selection.clear();},
      focus(id){
        if(!active()||!combatants.some(row=>row.id===id&&visible(row)))return false;
        focus(id);return true;
      }};
  }});
  // renderCombat replaces the shell. Never observe per-frame SVG updates.
  const observer=new MutationObserver(sync);
  observer.observe(host,{childList:true});
  window.addEventListener('pagehide',()=>{
    closed=true;observer.disconnect();selection.destroy();
  },{once:true});
}
