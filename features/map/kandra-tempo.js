// Optional add-on for the same isolated DEV trial. No database state is
// reserved by opening the attack panel or choosing a target.
export function tempoTrial(id,shortRoutes){
  try{return Boolean(shortRoutes&&window.sessionStorage.getItem('alea:kandra-tempo')===id);}
  catch{return false;}
}

// A reaction can consume the last parry option while its original attack
// still awaits resolution. The disappearance of the drawer is not a receipt.
export function defenseInProgress(actions,round){
  return actions.some(a=>a.round_number===round&&a.status!=='cancelled'&&(
    (a.action_type==='parry'&&a.status==='resolving')||
    (a.action_type==='attack'&&a.result?.awaiting_parry===true&&
      a.result.hit_resolved!==true&&!a.result.parry_decision)));
}

export function attackDraft({version,allowed,send}){
  let pending=null;
  function clear(){pending=null;}
  function get(actor){
    if(!pending||pending.combatant_id!==actor?.id)return null;
    if(activeCombat?.id!==pending.combat_id||activeCombat.status!=='active'||
       activeCombat.active_actor_id!==actor.id||activeCombat.round_number!==pending.round_number||
       !pending.version||pending.version!==version()||actor.q!==pending.q||actor.r!==pending.r){
      clear();return null;
    }
    return pending;
  }
  function open(actor){
    if(!actor||!allowed(actor)||actor.source_type!=='character'||combatChosenAction(actor)||
       combatShieldReactionUsed(actor)||!combatCanUseActionMenu(actor)||combatPendingParryOpportunity()||
       combatPendingAntimagic()||combatWeaponSwitchIsOpen())return false;
    const def=COMBAT_PRIMARY_ACTIONS.find(item=>item.key==='attack');
    const weapons=combatAttackWeaponOptions(actor,def.mode);
    // Keep multi-choice, projectiles, and special actions on the full path.
    if(weapons.length!==1||combatWeaponCategory(weapons[0])!=='melee')return false;
    pending={combat_id:activeCombat.id,combatant_id:actor.id,round_number:activeCombat.round_number,
      action_type:'attack',slot_key:'primary',status:'planned',source_data:combatPrimarySource(actor,def),
      result:{},version:version(),q:actor.q,r:actor.r};
    combatMovementPlan=null;combatSelectedTargetId=null;combatCloseRowActionMenu();renderCombat();
    return true;
  }
  function confirm(actor,target){
    const value=get(actor);
    if(!value||!allowed(actor))return false;
    const info=target&&combatCurrentAttackTargets().get(target);
    clear();
    if(info?.mode!=='melee'||combatChosenAction(actor)){
      combatSelectedTargetId=null;renderCombat();
      return false;
    }
    return send(actor.id,{kind:'attack',draft:true,key:value.source_data.weapon_key,target});
  }
  return {open,get,clear,confirm};
}

export async function submitHandoff(rpc,f,actor,version){
  const request_id=crypto.randomUUID();
  const reply=await rpc('kandra_end_turn',{f,actor,request_id,version});
  if(reply?.id!==request_id)throw Error('Turkvittot saknas. Läs in striden igen.');
  // Only an explicit refusal before any write may use the ordinary path.
  if(reply.fallback===true&&!reply.turn&&!reply.change&&reply.repeated==null)return null;
  if(reply.repeated===true)return {repeated:true};
  const t=reply.turn,c=reply.change;
  if(reply.fallback||reply.repeated!==false||!t?.version||!t.board||!Array.isArray(t.owned)||!Array.isArray(t.summons)||
     !t.active||t.busy!==false)throw Error('Kontrollera turen före nästa val.');
  if(t.active===actor||c){
    if(!c||c.fight!==f||c.before!==version||c.version!==t.version||c.board!==t.board||c.round!==t.round||
       c.previous!==actor||c.active!==actor||t.active!==actor||!t.owned.includes(actor)||t.summons.length||
       !Array.isArray(c.dice)||c.dice.length!==1)throw Error('Kontrollera den nya ronden.');
  }
  return reply;
}
