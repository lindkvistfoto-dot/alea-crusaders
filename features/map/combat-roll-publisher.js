// share_adventure_roll accepts the settled faces and their outcome in one
// revision. Keep rolling, confirmation dice and independent rolls separate.
const skillOutcomes=new Set(['success','fail','perfect','special','fumble']);
const locations=new Set(['head','chest','abdomen','left_arm','right_arm','left_leg','right_leg']);

export function combatRollPublisher(context,send,combine=false,timing=null,sendMany=null){
  let sending=Promise.resolve(),pending=null;
  // Collect one browser task, including its awaited local rule steps.
  // Never run two writes against the same revision stream in parallel.
  let buffer=[];
  function flush(){
    const items=buffer;pending=null;
    buffer=[];
    sending=sending.then(async()=>{
      while(items.length){
        const group=items.splice(0,8);
        if(!context.active)continue;
        const start=performance.now();
        try{
          const request=group.length===1?send(group[0].body):sendMany(group.map(i=>i.body));
          for(const item of group)item.dispatched?.(true);
          await request;
          if(context.active)timing?.(start-group[0].queued,performance.now()-start);
        }catch(error){
          // Do not retry an uncertain commit or generate new dice.
          for(const item of group)item.dispatched?.(false);
          console.warn('Slagserien kunde inte delas',error);
        }
      }
    });
  }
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
    if(combine&&sendMany){
      if(!buffer.length)setTimeout(flush,0);
      buffer.push({body,queued,dispatched});
      return;
    }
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
