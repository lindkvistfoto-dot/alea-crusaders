import {validRoll} from './kandra-roll.js';

export function duelTrial(id,rolls){
  try{return Boolean(rolls&&id&&window.sessionStorage.getItem('alea:kandra-duel')===id);}
  catch{return false;}
}

// A private server receipt can advance a matching, already visible pair.
// A dice cue cannot. Never infer ownership, add actors or expose a new cell.
export function projectDecision(change,{fight,actors,actions,gm,version,owned}){
  if(!change||!validRoll(change.cue)||change.fight!==fight?.id||fight.status!=='active'||
     fight.phase!=='movement'||fight.round_number!==change.round||fight.active_actor_id!==change.active||
     !change.version||!change.board||!change.before||change.version===change.before||
     change.actor===change.target||change.result?.roll!==change.cue.faces[0][1]||
     change.result.outcome!==change.cue.outcome||!change.source||!Number.isInteger(change.sequence))return;
  const {actor,target,reaction,cue,result}=change;
  const visible=id=>actors.find(a=>a.id===id&&a.visible_to_players===true&&!a.state?.in_reserve&&a.status==='active');
  const unit=visible(actor),other=visible(target);
  if(!unit||!other||unit.q!==change.q||unit.r!==change.r||other.q!==change.x||other.r!==change.y)return;
  const guard=change.next==='resume',parry=cue.kind==='parry';
  if(!gm&&(!guard||version!==change.before||!owned?.includes(target)))return;
  if(unit.source_type!==(guard?'monster':'character')||other.source_type!==(guard?'character':'monster')||
     change.active!==(parry?target:actor)||guard&&!parry)return;
  const current=actions.filter(a=>a.round_number===change.round&&a.status!=='cancelled');
  if(actions.some(a=>a.id===cue.trialRoll)||current.length!==(parry?1:0))return;
  let updated=actions;
  if(parry){
    const attack=current[0];
    if(!reaction||attack.id!==reaction||attack.combatant_id!==target||attack.target_combatant_id!==actor||
       attack.action_type!=='attack'||attack.status!=='resolved'||!attack.result?.awaiting_parry||
       attack.result.hit_resolved||attack.result.parry_decision||result.reaction_to_action_id!==reaction||
       change.next!==(guard?'resume':'end'))return;
    updated=actions.map(a=>a!==attack?a:{...a,result:{...a.result,awaiting_parry:false,hit_resolved:true,
      parry_action_id:cue.trialRoll,parry_decision:result.success?'parried':'failed',parry:result}});
  }else if(reaction||result.resolution_id!==cue.trialRoll||
    change.next!==(result.awaiting_parry?'defend':'observe'))return;
  const loss=parry&&!result.success;
  if(loss&&(!Number.isSafeInteger(change.lossId)||!cue.bodyFace||!cue.damageFace||!Number.isInteger(unit.current_kp)))return;
  const row={id:cue.trialRoll,combat_id:fight.id,campaign_id:fight.campaign_id,combatant_id:actor,
    target_combatant_id:target,round_number:change.round,action_type:parry?'parry':'attack',
    phase:parry?'reaction':'movement',status:'resolved',slot_key:'primary',player_visible:true,
    sequence:change.sequence,source_data:change.source,result};
  const hp=loss?Math.max(0,unit.current_kp-cue.damageFace):unit.current_kp;
  return {actions:[row,...updated],unit,hp,loss:loss?unit.current_kp-hp:0};
}

export async function guardRoll(rpc,f,opportunity,version){
  const actor=opportunity.defender.id,opponent=opportunity.attacker.id,reaction=opportunity.attack.id;
  const request_id=crypto.randomUUID();
  const reply=await rpc('kandra_decide',{f,actor,opponent,reaction,request_id,version,
    choice:'guard',item:'weapon:npc-weapon-0'});
  const c=reply?.change;
  if(reply?.id!==request_id||reply.repeated!==false||c?.actor!==actor||c.target!==opponent||
     c.fight!==f||c.reaction!==reaction||c.before!==version||c.next!=='resume'||
     c.version!==reply.turn?.version||!validRoll(c.cue))throw Error('Läs in försvaret igen.');
  return c;
}

// A verified duel can change whose turn it is, the order and KP while
// leaving the floor and both footprints unchanged. Reuse the full map's
// token renderer. A changed roster, layout or mode needs the normal draw.
export function repaintDuel(){
  const shell=document.querySelector('#combatBody .combat-shell-live');
  const list=shell?.querySelector('.combat-participant-list');
  const map=shell?.querySelector('.combat-map-svg');
  if(!map||!list||combatantDetailCombatantId||combatMovementPlan||
     combatGmPlacementId||combatAreaPlacementActive||combatHexTriggerPlacement||
     combatActiveEffects.length||combatAreaEffects.length||combatActionMenuId)return false;
  const g=combatRuntimeGeometry(),gm=combatCanManage(),snap=combatIndicatorSnapshot;
  if(!g||snap?.id!==activeCombat.id||snap.round!==activeCombat.round_number||snap.gm!==gm)return false;
  const rows=combatants.filter(a=>combatIndicatorActorVisible(a,gm));
  const pair=rows.filter(a=>a.visible_to_players===true);
  if(pair.length!==2||combatSelectedTargetId&&!pair.some(a=>a.id===combatSelectedTargetId)||
     pair.some(a=>a.status!=='active'||a.flying||a.state?.summoning_action_id)||
     rows.length!==map.querySelectorAll('.combat-token-group').length)return false;
  const changes=[],targets=combatCurrentAttackTargets();
  for(const c of pair){
    const token=map.querySelector('[data-token-id="'+CSS.escape(c.id)+'"]');
    const old=token?.querySelector('[data-icarus]')?.dataset;
    const footprint=combatFootprintCells(c,c.q,c.r);
    const cell={x:g.xPitch*(c.q+c.r/2)+g.offsetX,y:g.rowPitch*c.r+g.offsetY};
    if(!old||old.icarus!=='ground'||footprint.length!==1||Number(old.size)!==g.size||
       Number(old.x)!==cell.x||Number(old.y)!==cell.y||token.classList.contains('movement-planning'))return false;
    const row={c,isPlanning:false,cell,footprint,points:[cell]};
    changes.push([token,combatMapTokenHtml(row,g,gm,snap,window.aleaAdventureTacticalReadability,targets)]);
  }
  const rank=c=>c.visible_to_players===false?Infinity:(c.state?.initiative_rank??Infinity);
  list.innerHTML=rows.sort((a,b)=>rank(a)-rank(b)).map((c,i)=>combatantCard(c,i)).join('');
  for(const [token,markup] of changes)token.outerHTML=markup;
  for(const c of pair)snap.floats.delete(c.id);
  window.aleaLiveBoardRendered?.(combatants);
  return true;
}

// A filtered board can already include the GM's parry when the earlier
// attack response arrives. Never pair that board with the attack version.
export function guardOnBoard(reply,actions){
  if(reply?.cue?.kind!=='melee')return false;
  const attack=actions.find(a=>a.id===reply.cue.trialRoll);
  return Boolean(attack?.result?.parry_decision||attack?.result?.parry_action_id||
    actions.some(a=>a.action_type==='parry'&&a.result?.reaction_to_action_id===reply.cue.trialRoll));
}
