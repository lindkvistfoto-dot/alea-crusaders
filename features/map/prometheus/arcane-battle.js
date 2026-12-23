import {rangeLabel} from './arcane-menu.js';

export function availableTool(host,selector){
  const button=host.querySelector(selector);
  return button&&!button.matches(':disabled')&&!button.closest('[inert],[hidden],[aria-disabled="true"]')&&
    button.getClientRects().length?button:null;
}

// These are entry points into the turn panel. A second press on attack,
// movement or magic can commit a roll or a move: never proxy that second press.
export function turnChoices(host,{own,planning,planned}){
  if(!own)return [];
  const items=[];
  function proxy(id,label,selector,icon=id){
    const button=availableTool(host,selector);
    if(!button)return;
    const art=button.querySelector('img')?.src;
    items.push({id,label,art,icon,run:()=>button.click()});
  }
  if(planning)proxy('cancel','Avbryt','.combat-movement-panel .combat-action-cancel');
  else{
    const panel='.combat-turn-actions .combat-row-';
    proxy('move','Flytta',panel+'move');
    if(!planned){
      proxy('attack','Anfall',panel+'attack');
      proxy('magic','Magi',panel+'magic');
      proxy('other','Annat',panel+'action');
    }
  }
  return items;
}

export function battleChoices({host,context,map,id,hit,point,ui,focus,center,e}){
  if(!context.active||!context.presented||!map.isConnected||!activeCombat||
    activeCombat.id!==context.id||document.documentElement.classList.contains('adventure-encounter-report'))return;
  const g=combatRuntimeGeometry();
  if(!g)return;
  const actor=combatActiveActor();
  const active=actor&&combatIndicatorActorVisible(actor,context.gm)?actor:null;
  const control=active&&!combatMovementCommitting&&!window.aleaPlayerTurns?.deciding&&
    !window.aleaCombatFeedback?.locked&&(context.gm&&combatCanManage()||window.aleaPlayerTurns?.can(active));
  const planning=combatMovementPlanningActor();
  const action=active&&combatChosenAction(active);
  const planned=action?.status==='planned'||Boolean(active&&window.aleaPlayerTurns?.draftFor?.(active));
  const key=[context.id,activeCombat.round_number,active?.id,action?.id,action?.status,planning?.id];
  const pos=c=>[g.offsetX+(Number(c.q)+c.r/2)*g.xPitch,g.offsetY+c.r*g.rowPitch];
  const items=[];
  let title,subtitle,target,parent;
  if(id){
    const row=combatants.find(a=>a.id===id);
    const token=map.querySelector('.combat-token-group[data-token-id="'+CSS.escape(id)+'"]');
    if(!token||!combatIndicatorActorVisible(row,context.gm))return;
    key.push(id);title=row.name_snapshot;target=row;parent=token.parentNode;
    subtitle=active===row?'På tur':'Hex '+row.q+', '+row.r;
    items.push(...turnChoices(host,{own:active===row&&control,planning,planned}));
    if(control&&row!==active&&!planning&&!planned&&!action&&
       availableTool(host,'.combat-turn-actions .combat-row-attack')&&combatCanUseActionMenu(active)&&
       combatAttackWeaponOptions(active).some(weapon=>combatAttackTargetInfo(active,row,weapon))){
      const round=activeCombat.round_number;
      items.push({id:'attack',label:'Anfall',run:async()=>{
        // Only enter the unplanned attack. Picking the target is local.
        await window.combatAttackButton(null,active.id);
        if(context.active&&context.presented&&activeCombat?.id===context.id&&activeCombat.round_number===round&&
           combatActiveActor()?.id===active.id&&combatActionDefinition(combatChosenAction(combatActiveActor()))?.type==='attack'&&
           combatSelectedTargetId!==id&&combatCurrentAttackTargets().has(id))selectCombatTarget(id);
      }});
    }
    if(combatRowIsSelectingTarget()){
      if(control&&combatCurrentAttackTargets().has(id)){
        const magic=action?.source_data?.casting_spell;
        items.push({id:'target',label:combatSelectedTargetId===id?'Avmarkera':magic?'Rikta magi':'Välj mål',run:()=>selectCombatTarget(id)});
      }
    }else if(!planning){
      items.push({id:'inspect',label:'Inspektera',run:()=>combatantRowClick(null,id)});
    }
    const gear=active===row&&control&&host.querySelector('.combat-turn-panel .combat-turn-stats');
    if(gear&&gear.getClientRects().length){
      items.push({id:'gear',label:'Utrustning',run:()=>{
        gear.scrollIntoView({block:'nearest'});
        gear.animate?.([{outline:'2px solid #f5cc84'},{outline:'2px solid transparent'}],{duration:1400});
      }});
    }
    items.push({id:'zoom',label:'Närbild',run:()=>focus('KeyC',id)});
    items.push({id:'focus',label:'Centrera',run:()=>center(...pos(row))});
  }else{
    const cell=hit?.cell;
    if(!cell?.isConnected||cell.ownerSVGElement!==map||!point)return;
    const q=Number(cell.dataset.q),r=Number(cell.dataset.r);
    if(!Number.isInteger(q)||!Number.isInteger(r))return;
    parent=cell.parentNode;target={q,r};
    const obj=!e.altKey&&context.menuObject?.([point.x,point.y]);
    key.push(q,r,obj?.id);
    title=obj?.title||'Hex '+q+', '+r;subtitle=obj?.subtitle||'Strid';
    if(obj&&context.gm&&combatCanManage())items.push(...obj.items);
    if(control&&planning&&hit.reachable&&combatCanPlanMovement(active)){
      items.push({id:'move',label:'Flytta hit',run:()=>{
        combatMovementLastClick=null;combatSetMovementPreview(q,r);
      }});
      subtitle='Kostnad '+cell.dataset.moveCost;
    }
    if(control&&cell.getAttribute('onclick')?.startsWith('combatSetMagicAreaCenter('))
      items.push({id:'magic',label:'Rikta magi',run:()=>cell.onclick(e)});
    if(control&&action?.source_data?.magic_binding?.code==='spell_oppna'){
      const lock=window.aleaOpenSpell?.roomOpenings().find(o=>o.q===q&&o.r===r&&(!obj||obj.id===o.id));
      const button=lock&&Array.from(host.querySelectorAll('.combat-spell-choice button:enabled'))
        .find(b=>b.getAttribute('onclick')==="aleaOpenSpell.select('"+lock.id+"')"&&!b.closest('[inert]'));
      if(button)items.push({id:'magic',label:'Välj lås',run:()=>button.click()});
    }
    items.push({id:'pin',label:'Markera',run:()=>ui.mark('selected',parent,cell.getAttribute('points'))});
    items.push({id:'focus',label:'Centrera',run:()=>center(...pos(target))});
  }
  const distance=rangeLabel(active,target);
  if(distance&&active!==target)items.push({id:'measure',label:distance,run:()=>ui.measure(parent,pos(active),pos(target),e,distance)});
  return {key:key.join('/'),title,subtitle,items};
}
