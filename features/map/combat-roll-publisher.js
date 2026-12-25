// share_adventure_roll accepts the settled faces and their outcome in one
// revision. Keep rolling, confirmation dice and independent rolls separate.
const skillOutcomes=new Set(['success','fail','perfect','special','fumble']);
const locations=new Set(['head','chest','abdomen','left_arm','right_arm','left_leg','right_leg']);

export function combatRollPublisher(context,send,combine=false,timing=null){
  let sending=Promise.resolve(),pending=null;
  return (description,stage,rolls=[],outcome=null,sourceRolls=null,dispatched=null)=>{
    const {roller,target,kind,confirmation=false}=description;
    if(!roller?.id||!context.active||roller.visible_to_players===false||target?.visible_to_players===false){dispatched?.(false);return;}
    const body={p_encounter:context.id,p_actor:roller.id,p_target:target?.id||null,
      p_kind:kind==='attack'&&['melee','ranged'].includes(description.attackMode)?description.attackMode:kind,
      p_stage:stage,p_faces:rolls.map(r=>[r.sides,r.value]),p_confirmation:confirmation,p_outcome:outcome};
    const last=pending;
    pending=null;
    // Match the exact dice array, never just a pair of similar rolls. A late
    // outcome, or a stale runtime with no reference, uses the original RPC.
    if(stage==='outcome'&&last&&last.rolls===sourceRolls&&last.body.p_actor===body.p_actor&&
       last.body.p_target===body.p_target&&last.body.p_kind===body.p_kind&&
       (kind==='body'?locations:skillOutcomes).has(outcome)){
      last.body.p_outcome=outcome;
      return;
    }
    const candidate=combine&&stage==='result'&&rolls.length&&
      ['attack','parry','shield','magic','antimagic','body'].includes(kind);
    if(candidate)pending={body,rolls};
    const queued=timing?performance.now():0;
    sending=sending.then(async()=>{
      // Allow the caller awaiting combatRollDice to resolve the T20. No
      // timer or wait for the next animation, write, or confirmation roll.
      if(candidate)await Promise.resolve();
      if(pending?.body===body)pending=null;
      if(combine&&!context.active){dispatched?.(false);return;}
      const start=timing?performance.now():0;
      const request=send(body);
      dispatched?.(true);
      if(!timing)return request;
      await request;
      if(context.active)timing(start-queued,performance.now()-start);
    }).catch(error=>{dispatched?.(false);console.warn('Slaget kunde inte delas',error);});
  };
}
