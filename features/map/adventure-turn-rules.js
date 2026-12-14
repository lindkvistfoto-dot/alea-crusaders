// The embedded GM document owns the existing rules, dice and undo history.
// Only these decisions cross the boundary. Never dispatch a supplied function,
// REST path, character patch, roll, cost, result or fragment of markup.
function requireChoice(value){
  if(!value)throw Error('Handlingen är inte längre möjlig.');
}
function checkHands(actor,requested){
  const character=chars.find(c=>String(c._dbId)===actor.source_id);
  requireChoice(character && requested);
  const hands={};
  for(const slot of ['leftHand','rightHand']){
    const ref=requested[slot];
    if(ref===null){hands[slot]=null;continue;}
    requireChoice(['weapon','shield'].includes(ref?.kind)&&typeof ref.itemId==='string');
    const item=character[ref.kind==='weapon'?'weapons':'shields']?.find(x=>x.equipId===ref.itemId);
    requireChoice(item);
    const base={kind:ref.kind,itemId:item.equipId,hands:1};
    if(ref.kind==='shield'){hands[slot]=base;continue;}
    const rule=weaponGripForCharacter(item,character);
    requireChoice(!rule.linked||rule.canUse);
    const n=rule.linked?rule.hands:ref.hands;
    requireChoice([1,2].includes(n)&&['leftHand','rightHand'].includes(ref.primaryHand)&&(n===2||ref.primaryHand===slot));
    hands[slot]={...base,hands:n,primaryHand:ref.primaryHand,glMultiplier:rule.linked?rule.glMultiplier:1,ruleStatus:rule.linked?rule.status:'legacy'};
  }
  const {leftHand:l,rightHand:r}=hands;
  if(l?.hands===2||r?.hands===2)requireChoice(JSON.stringify(l)===JSON.stringify(r));
  else requireChoice(!l||!r||l.kind!==r.kind||l.itemId!==r.itemId);
  return {character,hands};
}

export async function playDecision(fight,{actor:id,command:c,visible,owned}){
  const actor=combatants.find(row=>row.id===id);
  requireChoice(combatCanManage()&&activeCombat?.id===fight&&activeCombat.status==='active'&&
    activeCombat.phase==='movement'&&actor&&owned.includes(id)&&visible.includes(id)&&
    (!c.target||visible.includes(c.target)));
  const parry=combatPendingParryOpportunity(),counter=combatPendingAntimagic();
  if(counter){
    requireChoice(c.action===counter.action.id);
    if(c.kind==='declineCounter'){
      requireChoice(counter.options.length&&counter.options.every(o=>owned.includes(o.mage.id)));
      return combatDeclineAntimagic(c.action);
    }
    const option=counter.options.find(o=>o.mage.id===id&&o.target.id===c.target);
    requireChoice(c.kind==='counter'&&option&&Number.isInteger(c.grade)&&c.grade>=1&&c.grade<=option.maxGrade);
    return combatResolveAntimagic(c.action,id,c.target,c.grade);
  }
  if(parry){
    requireChoice(id===parry.defender.id&&c.action===parry.attack.id);
    if(c.kind==='pass')return declineCombatParry(id,c.action);
    requireChoice(c.kind==='parry'&&parry.options.some(o=>o.key===c.key));
    return chooseCombatParry(id,c.action,c.key,c.consent??null);
  }
  requireChoice(combatIsActiveTurn(actor));
  requireChoice(!globalThis.aleaPlayerTurns?.resolvingDefense?.());
  const action=combatChosenAction(actor),data=action?.source_data||{};
  requireChoice((action?.id??null)===c.action);
  if(c.kind==='end'){
    requireChoice(combatCanEndTurn(actor));
    return endCombatTurn(null,id);
  }
  if(c.kind==='move'){
    requireChoice(combatCanPlanMovement(actor)&&Number.isInteger(c.q)&&Number.isInteger(c.r));
    await globalThis.aleaPrepareMovement?.(actor);
    requireChoice((c.overflight??false)===combatFlightCapabilities(actor,true).ignore_terrain);
    const route=combatMovementHexPath(actor,c.q,c.r);
    // Do not silently substitute a different path around a hidden obstruction.
    requireChoice(route&&route.cost===c.cost&&route.cost>0&&route.cost<=combatMovementBudget(actor)&&
      JSON.stringify(route.path.map(h=>[h.q,h.r]))===JSON.stringify(c.path));
    requireChoice(await moveActiveCombatantToHex(c.q,c.r));return;
  }
  requireChoice(combatCanUseActionMenu(actor)&&(!action||!combatPrimaryActionIsSpent(action)));
  if(c.kind==='attack'&&c.draft===true){
    // Validate against the GM's own roster, even if a client supplies a
    // forged key or a previously visible target. Never accept client stats.
    requireChoice(window.aleaTempoFrame&&!action&&c.action===null&&actor.source_type==='character'&&
      !combatShieldReactionUsed(actor)&&!combatDiceBusy&&visible.includes(c.target));
    const target=combatants.find(row=>row.id===c.target);
    const weapons=combatAttackWeaponOptions(actor,'auto');
    requireChoice(target&&target!==actor&&target.visible_to_players===true&&weapons.length===1&&
      combatWeaponCategory(weapons[0])==='melee'&&combatWeaponKey(weapons[0])===c.key&&
      combatAttackTargetInfo(actor,target,weapons[0],'auto')?.mode==='melee');
    const created=await chooseCombatPrimaryAction(id,'attack',{remote:true,confirmDraft:true});
    requireChoice(created?.id&&combatChosenAction(actor)?.id===created.id&&combatCurrentAttackTargets().has(c.target));
    combatSelectedTargetId=c.target;
    await rollCombatAttack(id,c.target);
    const resolved=combatChosenAction(actor);
    requireChoice(resolved?.id===created.id&&resolved.status==='resolved'&&resolved.target_combatant_id===c.target);
    return;
  }
  if(c.kind==='select'){
    requireChoice(!data.casting_spell&&['attack','spell_cast','other','weapon_switch'].includes(c.key));
    requireChoice(c.key!=='weapon_switch'||actor.source_type==='character');
    requireChoice(!combatShieldReactionUsed(actor)||c.key==='attack');
    if(c.key==='other')return recordOther(actor,c.note);
    return chooseCombatPrimaryAction(id,c.key,{remote:true});
  }
  requireChoice(action?.status==='planned');
  if(data.action_key==='weapon_switch'){
    const session={combatId:fight,combatantId:id,actionId:action.id,characterId:actor.source_id,roundNumber:activeCombat.round_number};
    if(c.kind==='cancelEquip')return combatCancelWeaponSwitch(session);
    requireChoice(c.kind==='equip');
    const {character,hands}=checkHands(actor,c.hands);
    requireChoice(await combatCommitWeaponSwitch({...session,newEquipment:hands}));
    Object.assign(character.currentEquipment,hands);
    centralCharacterSnapshots.set(character._dbId,characterSyncFingerprint(character));
    return;
  }
  if(action.action_type==='attack'){
    if(c.kind==='cancelAttack')return combatCancelPlannedAttack(actor,action);
    if(c.kind==='weapon'){
      requireChoice(combatAttackWeaponOptions(actor,'auto').some(w=>combatWeaponKey(w)===c.key));
      return chooseCombatAttackWeapon(id,c.key);
    }
    requireChoice(c.kind==='attack'&&combatCurrentAttackTargets().has(c.target));
    combatSelectedTargetId=c.target;
    return combatAttackButton(null,id);
  }
  requireChoice(data.action_key==='spell_cast'&&!combatShieldReactionUsed(actor));
  const binding=data.magic_binding||{};
  if(c.kind==='grade'&&c.allocation)requireChoice(c.delta===0&&globalThis.aleaGrades?.valid(data,c.allocation));
  else if(['grade','radius'].includes(c.kind))requireChoice([-1,1].includes(c.delta));
  switch(c.kind){
    case 'spell':
      requireChoice(!data.spell_locked&&combatSpellOptions(actor).some(s=>combatSpellKey(s)===c.key));
      return chooseCombatPreparedSpell(id,c.key);
    case 'grade':requireChoice(data.spell_prepared&&!data.item_magic);return stepCombatSpellEffect(id,c.delta,c.allocation);
    case 'attribute':requireChoice(binding.attribute_spell&&COMBAT_ATTRIBUTE_SPELL_ATTRIBUTES.includes(c.key));return combatChooseSpellAttribute(id,c.key);
    // Only the GM may override duration in rounds. Players buy time via grade.
    case 'radius':requireChoice(binding.kind==='area');return combatSetMagicAreaRadius(id,c.delta);
    case 'center':
      requireChoice(binding.kind==='area'&&data.casting_spell&&Number.isInteger(c.q)&&Number.isInteger(c.r));
      return combatSetMagicAreaCenter(id,c.q,c.r,Number(data.area_radius)||0);
    case 'add':case 'remove':
      requireChoice(binding.kind==='damage'&&data.casting_spell&&visible.includes(c.target));
      return c.kind==='add'?combatAddMagicTarget(id,c.target):combatRemoveMagicTarget(id,c.target);
    case 'cancelSpell':requireChoice(data.casting_spell);return combatCancelPreparedSpell(id,c.consent??null);
    case 'prepare':requireChoice(data.spell_prepared&&!data.casting_spell);break;
    case 'cast':
      requireChoice(data.casting_spell&&Number(activeCombat.round_number)>=Number(data.ready_round||1));
      if(binding.code==='spell_oppna'){
        requireChoice(c.action===action.id&&typeof c.object==='string'&&
          globalThis.aleaOpenSpell?.choose(actor,action,c.object));
      }
      if(binding.kind==='area')requireChoice(data.area_center&&(!binding.cube||data.beskyddare_ritual_confirmed));
      if(['damage','status','heal'].includes(binding.kind))requireChoice(combatMagicTargetCandidates(actor,action).has(c.target));
      requireChoice(combatMagicTargetAllocations(action).every(t=>visible.includes(t.target_id)));
      combatSelectedTargetId=c.target||null;
      break;
    default:throw Error('Okänd handling.');
  }
  return combatMagicButton(null,id);
}

// The free action consumes the same primary slot as all other actions.
// Only plain text is copied to the shared log, and only the GM applies effects.
export async function recordOther(actor,note){
  requireChoice(typeof note==='string'&&note.length<=160&&!/[<>\u0000-\u001f]/.test(note)&&
    combatCanManage()&&combatCanUseActionMenu(actor)&&!combatShieldReactionUsed(actor)&&
    !combatChosenAction(actor)?.source_data?.casting_spell);
  await chooseCombatPrimaryAction(actor.id,'other');
  const action=combatChosenAction(combatActiveActor());
  requireChoice(action?.combatant_id===actor.id&&action.status==='planned'&&action.source_data.action_key==='other');
  const message=actor.name_snapshot+' · '+(note.trim()||'Annan handling');
  const saved=await dbJson('combat_actions?id=eq.'+action.id+'&status=eq.planned&select=id',{
    method:'PATCH',headers:{Prefer:'return=representation'},
    body:JSON.stringify({status:'resolved',result:{description:note.trim()},updated_at:new Date().toISOString()})
  });
  requireChoice(saved?.length===1);
  await dbJson('combat_log',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({
    combat_id:activeCombat.id,campaign_id:activeCombat.campaign_id,round_number:activeCombat.round_number,
    phase:activeCombat.phase,actor_id:actor.id,event_type:'other',message,details:{},player_visible:true
  })});
  await loadActiveCombat(activeCombat.id);
}
