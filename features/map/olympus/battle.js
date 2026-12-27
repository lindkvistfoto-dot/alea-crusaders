import {separateCamera} from './camera.js';
import {createSelection} from './selection.js';

// Keep tactical IDs inside the active frame. The parent only gets the
// fields used by the SL controls for the currently shown board.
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
      id:actor.id,name:actor.name_snapshot||'Kombatant',active:actor.id===activeCombat.active_actor_id,
      q:actor.q,r:actor.r,source_type:actor.source_type,player_visible:actor.visible_to_players,
      current_kp:actor.current_kp,max_kp:actor.max_kp,current_psy:actor.current_psy,max_psy:actor.max_psy
    }));
    const g=typeof combatRuntimeGeometry==='function'?combatRuntimeGeometry():null;
    const grid=g?{width:g.xPitch,pitch:g.rowPitch,offsetX:g.offsetX,offsetY:g.offsetY,
      canvasWidth:g.width,canvasHeight:g.height}:null;
    const manageable=id=>active()&&combatCanManage()&&combatants.find(row=>row.id===id&&visible(row));
    const actor=rows.find(row=>row.active);
    const turn='SR '+(activeCombat.round_number||1)+(actor?' · '+actor.name:'');
    return {rows,grid,turn,slotCamera,selected:selection.ids(),
      portrait(id){
        const row=manageable(id);
        if(!row||typeof combatRowPortraitUrl!=='function')return '';
        return combatRowPortraitUrl(row,{allowCombatIcon:false})||'';
      },
      art(id){
        const row=manageable(id);
        if(!row)return '';
        return window.aleaCombatPaperDollMap?.renderAdventureToken?.(row,100)||'';
      },
      edit(id){
        const row=manageable(id);
        // The normal card click would resolve a pending attack in target mode.
        if(!row||!combatNpcEditAllowed(row)||combatRowIsSelectingTarget())return false;
        combatantRowClick(null,id);return true;
      },
      async visibility(id){
        if(!manageable(id))return false;
        await combatToggleCombatantVisibility(id);
        return true;
      },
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
