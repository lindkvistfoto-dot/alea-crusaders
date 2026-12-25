import {nextRound,roundResult,guardHandoff,roundReceipts} from './kandra-round.js';
import {guardRoll,projectDecision,repaintDuel,guardOnBoard} from './kandra-duel.js';
import {submitRoll} from './kandra-roll.js';
import {attackDraft,defenseInProgress,submitHandoff} from './kandra-tempo.js';
import {adjacentPlan,submitStep,previewRoute,submitRoute,matchesRoute} from './kandra-step.js';
import {directChannel} from './adventure-direct.js';
import {playDecision,recordOther} from './adventure-turn-rules.js';

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Selection, panning, targeting and previews stay in this document. Only
// explicit decisions leave the browser. Ordinary SL commands keep their handlers.
function playerHandlers(send,serverStep=false,shortRoutes=false,draft=null){
  const selected=()=>combatants.find(a=>a.id===combatSelectedTargetId)?.id||null;
  const current=id=>combatChosenAction(combatants.find(a=>a.id===id));
  // Ask the owner before sending anything. The GM verifies the same pending
  // action and slot, so a delayed answer cannot cancel a different spell.
  async function interrupt(id,command){
    const interrupted=()=>{
      if(command.kind==='parry'&&!combatPendingParryOpportunity()?.options.some(o=>o.key===command.key&&o.slot==='primary'))return null;
      return current(id);
    };
    const action=interrupted(),consent=combatBreakKey(action);
    if(consent&&!await combatConfirmBreak(action,command.kind))return;
    if(combatBreakKey(interrupted())!==consent)return;
    return send(id,{...command,consent});
  }
  const select=(id,key)=>send(id,{kind:'select',key,note:key==='other'?document.getElementById('turnOtherNote')?.value||'':undefined});
  return {
    chooseCombatPrimaryAction:select,
    endCombatTurn:(_,id)=>send(id,{kind:'end'}),
    async commitCombatMovementPlan(){
      const plan=combatMovementPlan,actor=combatMovementPlanningActor();
      if(!plan||!actor||plan.cost<=0)return;
      const {q,r,cost}=plan,route=shortRoutes?previewRoute(actor,plan):serverStep?adjacentPlan(actor,plan):combatMovementHexPath(actor,q,r);
      if(serverStep&&!route){alert(shortRoutes?'Välj en sammanhängande väg på ett eller två steg.':'DEV-provet gäller ett steg på marken från den sparade positionen.');return;}
      if(!route||route.cost!==cost||plan.overflight!==combatFlightCapabilities(actor,true).ignore_terrain)return;
      const path=route.path.map(h=>[h.q,h.r]);
      const cancel=route.earth>0?globalThis.aleaJordvag?.remember(actor,path):null;
      if(await send(actor.id,{kind:'move',q,r,cost,overflight:plan.overflight,path})){
        if(combatMovementPlan){combatMovementPlan=null;renderCombat();}
      }else cancel?.();
    },
    combatAttackButton(_,id){
      combatMovementPlan=null;
      const actor=combatants.find(row=>row.id===id);
      if(draft?.get(actor))return draft.confirm(actor,selected());
      if(current(id)?.action_type!=='attack')return draft?.open(actor)||select(id,'attack');
      const target=selected();
      return send(id,target&&target!==id?{kind:'attack',target}:{kind:'cancelAttack'});
    },
    rollCombatAttack(id,target){
      const actor=combatants.find(row=>row.id===id);
      if(draft?.get(actor))return draft.confirm(actor,target);
      return send(id,{kind:'attack',target});
    },
    chooseCombatAttackWeapon:(id,key)=>send(id,{kind:'weapon',key}),
    combatMagicButton(_,id){
      combatMovementPlan=null;
      const data=current(id)?.source_data;
      if(data?.action_key!=='spell_cast')return select(id,'spell_cast');
      if(!data.spell_prepared){combatActionMenuId=id;combatActionMenuKind='magic';renderCombat();return;}
      const missing=globalThis.aleaElementals?.duration(current(id))?.error;
      if(missing){alert(missing);return;}
      if(!data.casting_spell)return send(id,{kind:'prepare'});
      if(data.magic_binding?.code==='spell_oppna'){
        const action=current(id),actor=combatants.find(a=>a.id===id);
        const object=globalThis.aleaOpenSpell?.selected(actor,action);
        if(!object)return;
        return send(id,{kind:'cast',action:action.id,object:object.id});
      }
      const targeted=['status','damage','heal'].includes(data.magic_binding?.kind);
      return send(id,{kind:'cast',target:targeted?selected():null});
    },
    chooseCombatPreparedSpell:(id,key)=>send(id,{kind:'spell',key}),
    combatCancelPreparedSpell:id=>interrupt(id,{kind:'cancelSpell'}),
    stepCombatSpellEffect:(id,delta,allocation)=>send(id,{kind:'grade',delta,...(allocation?{allocation}:{})}),
    combatSetMagicAreaRadius:(id,delta)=>send(id,{kind:'radius',delta}),
    combatSetMagicDuration:()=>{}, // GM override only
    combatChooseSpellAttribute:(id,key)=>send(id,{kind:'attribute',key}),
    combatSetMagicAreaCenter:(id,q,r)=>send(id,{kind:'center',q,r}),
    combatAddMagicTarget:(id,target)=>send(id,{kind:'add',target}),
    combatRemoveMagicTarget:(id,target)=>send(id,{kind:'remove',target}),
    chooseCombatParry:(id,action,key)=>interrupt(id,{kind:'parry',action,key}),
    declineCombatParry:(id,action)=>send(id,{kind:'pass',action}),
    combatResolveAntimagic(action,id,target,grade){
      if(id)return send(id,{kind:'counter',action,target,grade});
      return send(combatPendingAntimagic()?.options[0]?.mage.id,{kind:'declineCounter',action});
    },
    combatCommitWeaponSwitch:s=>send(s.combatantId,{kind:'equip',action:s.actionId,
      hands:{leftHand:s.newEquipment.leftHand??null,rightHand:s.newEquipment.rightHand??null}}),
    combatCancelWeaponSwitch:s=>send(s.combatantId,{kind:'cancelEquip',action:s.actionId})
  };
}

export function installPlayerTurns(context,rpc,socket){
  const {id,gm}=context;
  const call=(operation,args={})=>rpc('adventure_player_turn',{fight_id:id,operation,args});
  let state=null,started=false,timer,close,working=false,reading=null,again=false,message='',epoch=0;
  let checkingTurn=0,localBusy=0,loadedBoard=null,wakeDecision=null,receiptEpoch=0;
  let feedback='',lastCommit=null,camera=null;
  const pendingText={attack:'Anfall',parry:'Parering',pass:'Ta smällen',cast:'Magi',
    counter:'Antimagi',declineCounter:'Avstå antimagi'};
  const shortRoutes=Boolean(!gm&&socket.serverStep&&socket.shortRoutes);
  function waitForDecision(ms){
    return new Promise(resolve=>{
      const done=()=>{clearTimeout(timer);wakeDecision=null;resolve();};
      const timer=setTimeout(done,ms);
      wakeDecision=done;
    });
  }
  const enabled=()=>started&&context.active;
  const owns=actor=>Boolean(enabled()&&actor&&actor.side!=='enemies'&&actor.source_type!=='monster'&&state?.owned.includes(actor.id)&&
    activeCombat?.id===id&&Number(activeCombat.round_number)===state.round);
  const tempo=Boolean(socket.tempo&&socket.shortRoutes&&socket.serverStep);
  const serverRolls=Boolean(tempo&&socket.serverRolls);
  const inbox=socket.rounds?roundReceipts(gm):null;
  const pendingFumble=()=>serverRolls&&activeCombat?.id===id&&combatActions.some(a=>a.round_number===activeCombat.round_number&&
    a.action_type==='attack'&&a.status==='resolved'&&a.result?.trial_fumble_pending===true);
  const resolvingDefense=()=>tempo&&activeCombat?.id===id&&(pendingFumble()||defenseInProgress(combatActions,activeCombat.round_number));
  const can=actor=>owns(actor)&&!resolvingDefense()&&actor.id===state.active&&!state.busy&&!working&&!checkingTurn;
  const draft=tempo&&!gm?attackDraft({version:()=>state?.version,allowed:can,send}):null;
  const busy=()=>working||checkingTurn>0||state?.busy;
  function paint(){
    const panel=document.querySelector('.combat-turn-panel');
    if(!panel)return;
    const actor=combatActiveActor(),parry=combatPendingParryOpportunity(),counter=combatPendingAntimagic();
    const reacting=parry?owns(parry.defender):counter?.options.some(o=>owns(o.mage));
    let label=panel.querySelector('[data-turn-status]');
    if(!label){
      label=document.createElement('div');label.dataset.turnStatus='';label.setAttribute('role','status');
      label.style.cssText='padding:5px 10px;text-align:center;color:#f3d48b;font-size:14px;line-height:1.35';
      panel.querySelector('.combat-turn-head')?.after(label);
    }
    const turn=reacting?'Din reaktion':parry||counter?'Inväntar försvar':
      resolvingDefense()?'Försvar avgörs …':
      owns(actor)&&actor.id===state.active?'Din tur · '+actor.name_snapshot:'';
    label.textContent=pendingFumble()?'Fummel · pausa provet för SL:s fummeltabell.':message||(gm?(working?'Genomför spelarens handling …':''):
      !state?'Spelarstyrning saknar kontakt. SL kan fortfarande spela.':
      busy()?feedback||'Väntar på stridsvyn hos SL …':turn);
    label.hidden=!label.textContent;
    if(gm)return;
    const action=document.getElementById('combatActionPanel');
    if(action){
      action.inert=Boolean(busy()||!(parry||counter?reacting:can(actor)));
      for(const b of action.querySelectorAll('[onclick^="combatSetMagicResistance("],[onclick^="combatConfirmBeskyddareRitual("]')){
        b.disabled=true;b.title='Avgörs av SL';
      }
      if(counter){
        const choices=action.querySelectorAll('.combat-antimagic-choice');
        choices.forEach((el,k)=>{el.inert=!owns(counter.options[k]?.mage);});
        const pass=action.querySelector('.combat-take-hit-btn');
        if(pass)pass.disabled=!counter.options.every(o=>owns(o.mage));
      }
    }
    const row=panel.querySelector('.combat-turn-actions');
    if(row)row.inert=Boolean(busy()||parry||counter||!can(actor));
  }
  let pendingAttack=null,lastDecision=null,handed=null,ending=false,priorTurn=null,projectedTurn=null;
  const awaitingTurnBoard=()=>!!projectedTurn&&activeCombat===projectedTurn;
  const applyingBoard=()=>combatPlayerSyncBusy&&!window.aleaRouteProbe&&!socket.waitingForBoard?.();
  function projectTurn(fields){
    // No private event contains the GM's undo snapshot. A fresh board
    // replaces this object and restores the server's actual checkpoint.
    const settings={...activeCombat.settings};
    delete settings.turn_undo_current;delete settings.turn_undo_last;
    activeCombat=projectedTurn={...activeCombat,...fields,settings};
  }
  function showGuard(change){
    if(working||localBusy||ending||combatMovementPlan||combatMovementCommitting||
       combatDiceBusy||combatRoundClosePrompt||combatDefenseChoiceBusy||combatWeaponSwitchIsOpen()||
       resolvingDefense()||combatPendingParryOpportunity()||combatPendingAntimagic()||
       !guardHandoff(change,priorTurn,activeCombat,combatants))return false;
    priorTurn=null;
    handed=change;
    projectTurn({active_actor_id:change.active});
    combatSelectedTargetId=null;combatCloseRowActionMenu();
    message='';
    renderDecision();paint();
    // Only the RPC that rechecks this version under lock may run early.
    // Replace the panel with all actions on the authorised board refresh.
    const left=document.querySelector('#combatBody .combat-shell-live .combat-left-column');
    if(left){
      for(const button of left.querySelectorAll('button:not(.combat-row-end)'))button.disabled=true;
      const end=left.querySelector('.combat-row-end');
      if(end)end.dataset.gmReceipt='';
    }
    return true;
  }
  async function receiveRound(change){
    if(!socket.rounds||!enabled()||!context.presented||document.hidden||!change||
       activeCombat?.id!==id||change?.fight!==id)return;
    if(change.request!=null){
      inbox?.receive(change,activeCombat,combatants);
      return;
    }
    if(gm){
      if(change.round===activeCombat.round_number+1&&change.previous===change.active){
        // A second receipt may arrive before the first full GM read.
        // Advance the verified round but leave GM commands disabled.
        const initiative=roundResult(change,activeCombat,combatants,priorTurn?.version);
        if(initiative&&!working&&!localBusy&&!resolvingDefense()&&!combatMovementPlan&&!combatMovementCommitting){
          installRound(change,initiative);
          renderDecision();paint();
          const left=document.querySelector('#combatBody .combat-shell-live .combat-left-column');
          if(left)for(const button of left.querySelectorAll('button'))button.disabled=true;
        }
        socket.syncRound?.(change.round);
        return;
      }
      if(change.round!==activeCombat.round_number||change.dice!==null||
         (handed&&handed.version===change.version))return;
      if(change.active===activeCombat.active_actor_id)return;
      showGuard(change);
      // A missing or mismatched receipt can only request a fresh GM read.
      socket.syncGuard?.();
      return;
    }
    // Same-actor rounds must match the player's pending request above.
    if(change.previous===change.active||change.round<activeCombat.round_number)return;
    if(change.version===state?.version&&activeCombat.round_number===change.round)return;
    // A pending network snapshot is fenced by receiptEpoch. An already
    // applying board still needs to finish before the turn can advance.
    if(applyingBoard()){
      const generation=epoch;
      try{await waitForBoard(generation);}catch{return;}
      if(generation!==epoch||!enabled()||!context.presented||document.hidden||activeCombat?.id!==id||
         change.round<=activeCombat.round_number)return;
    }
    const initiative=roundResult(change,activeCombat,combatants,state?.version);
    if(!initiative||working||checkingTurn||state.busy||!state.owned.includes(change.active)||
       state.active!==change.previous||combatMovementPlan||combatMovementCommitting||
       applyingBoard()||resolvingDefense()){
      socket.reload();void refresh();return;
    }
    installRound(change,initiative);
    renderDecision(true);paint();socket.warm?.();
  }
  function installRound(change,initiative){
    const fields={round_number:change.round,active_actor_id:change.active,initiative};
    if(gm){
      priorTurn=change;handed=null;
      projectTurn(fields);
    }else{
      receiptEpoch++;
      state={...state,active:change.active,round:change.round,board:change.board,version:change.version};
      loadedBoard=state.board+'/'+state.summons.join(',');
      activeCombat={...activeCombat,...fields};
    }
    for(const result of initiative.results){
      const a=combatants.find(row=>row.id===result.combatant_id);
      a.sort_order=result.rank-1;
      a.movement_remaining=a.movement_max;
      a.state={...a.state,initiative_rank:result.rank,initiative_total:result.total,initiative_roll:result.die};
    }
    if(initiative.results.length===1){
      const fallen=combatants.find(a=>a.visible_to_players===true&&a.status==='dead');
      if(fallen?.state){
        const clean={...fallen.state};
        for(const key of ['initiative_rank','initiative_roll','initiative_total'])delete clean[key];
        fallen.state=clean;
      }
    }
    if(combatIndicatorSnapshot?.id===id){
      combatIndicatorSnapshot.round=change.round;
      combatIndicatorSnapshot.finished.clear();
      combatIndicatorSnapshot.floats.clear();
    }
    lastDecision=null;draft?.clear();combatSelectedTargetId=null;combatCloseRowActionMenu();
    message='';
    socket.revealInitiative(change.round,initiative.results);
    // The durable reader still fetches the changed log and art on its signal.
  }
  async function endRound(actor,original,args){
    if(ending||localBusy!==1||working||!combatCanEndTurn(actor))return;
    const generation=epoch,round=activeCombat.round_number;
    const current=()=>enabled()&&epoch===generation&&activeCombat?.id===id;
    ending=true;
    const button=args[0]?.currentTarget;
    if(button?.matches?.('.combat-row-end')){
      button.disabled=true;
      button.setAttribute('aria-busy','true');
    }
    try{
      const projected=awaitingTurnBoard();
      const cached=handed?.round===round&&handed.active===actor.id&&handed.previous===activeCombat.initiative?.order?.[0];
      const version=cached?handed.version:(await call('state')).version;
      handed=null;
      if(!current()||!context.presented||!version||activeCombat.round_number!==round||combatActiveActor()?.id!==actor.id)return;
      const change=await nextRound((_,args)=>inbox.first(rpc,args),id,actor.id,version);
      if(!current()||activeCombat.round_number!==round||combatActiveActor()?.id!==actor.id)return;
      // Only a definitive refusal before any write may use the old path.
      if(!change){
        await socket.waitForRender?.();
        if(projected&&current())await loadActiveCombat(id);
        if(current()&&activeCombat.round_number===round&&combatActiveActor()?.id===actor.id&&
           (!projected||activeCombat.settings?.turn_undo_current?.actor_id===actor.id))return await original(...args);
        return;
      }
      const initiative=roundResult(change,activeCombat,combatants,version);
      priorTurn=initiative?change:null;
      if(initiative)socket.revealInitiative(change.round,initiative.results);
      // The new undo checkpoint belongs only to the GM. Read it under the
      // GM's own policy, independently of the player's private receipt.
      const expected=round+1;
      // A server decision may overtake an older authorised read. Fetch
      // concurrently, but never let two loaders reset the GM roster.
      const [board]=await Promise.all([window.aleaReadRouteBoard(activeCombat,'resolved'),socket.waitForRender?.()]);
      if(!current()||activeCombat.round_number>expected)return;
      await loadActiveCombat(id,{gmStepBoard:board?.fight?.round_number===expected?board:null});
    }catch{
      if(!current())return;
      await socket.waitForRender?.();
      if(!current())return;
      message='Kontrollera rondbytet i loggen. Inget slag skickas om.';
      try{await loadActiveCombat(id,{gmStepBoard:null});}finally{paint();}
    }finally{
      ending=false;
      if(button?.isConnected&&button.getAttribute('aria-busy')==='true'){
        button.removeAttribute('aria-busy');
        button.disabled=!combatCanEndTurn(actor);
      }
    }
  }
  // A committed duel decision without damage changes only the controls.
  // Leave the map and its animations in place until the log reconciles.
  function renderDecision(updateActors=false){
    const left=document.querySelector('#combatBody .combat-shell-live .combat-left-column');
    if(!left||combatMovementPlan||combatActionMenuId||combatPendingAntimagic()||
       activeCombat?.id!==id||activeCombat.status!=='active'||updateActors&&!repaintDuel())return renderCombat();
    left.innerHTML=combatTurnPanelHtml()+'<div id="combatActionPanel">'+combatAttackPanelHtml()+'</div>';
    if(updateActors)void window.aleaRoundGallery?.activate?.(activeCombat,combatActiveActor());
    window.aleaRoundGallery?.apply?.();
    void window.aleaHitFigures?.hydrate?.(left);
  }
  function receiveDecision(change){
    // A very fast GM can answer before the attack HTTP body arrives.
    // Keep only a hint to re-read the turn. No cue grants control.
    if(pendingAttack&&change?.next==='resume'&&change.fight===id&&change.round===pendingAttack.round&&
       change.actor===pendingAttack.target&&change.target===pendingAttack.actor&&change.reaction){
      pendingAttack.guard=change;
      return true;
    }
    return applyDecision(change);
  }
  async function catchUpGuard(reply,generation){
    const guard=pendingAttack?.guard,attack=reply.cue.trialRoll;
    const matches=guard?.reaction===attack&&guard.before===reply.turn.version&&guard.cue?.trialRoll;
    const applied=()=>combatActions.some(a=>a.id===guard.cue.trialRoll&&a.action_type==='parry'&&
      a.status==='resolved'&&a.result?.reaction_to_action_id===attack);
    const serial=++receiptEpoch;
    if(matches){
      // A newer filtered board may have landed during the HTTP request.
      // Otherwise read it concurrently with the independent turn check.
      const [next]=await Promise.all([call('state'),applied()?null:combatPollPlayerView(true)]);
      await waitForBoard(generation);
      if(!enabled()||generation!==epoch||activeCombat?.id!==id)return false;
      if(serial===receiptEpoch&&next?.version&&next.version===guard.version&&next.board===guard.board&&
         next.round===guard.round&&next.active===guard.target&&next.busy===false&&
         activeCombat.round_number===next.round&&activeCombat.active_actor_id===next.active&&
         Array.isArray(next.owned)&&next.owned.includes(next.active)&&Array.isArray(next.summons)&&applied()){
        state=next;
        loadedBoard=state.board+'/'+state.summons.join(',');
        return true;
      }
    }
    await refresh();
    await waitForBoard(generation);
    return false;
  }
  function applyDecision(change,local=false){
    if(!socket.duel||!enabled()||!context.presented||document.hidden||activeCombat?.id!==id||
       working||checkingTurn||(!local&&localBusy)||combatMovementCommitting||combatMovementPlan||
       (!gm&&(state?.busy||applyingBoard())))return false;
    const projected=projectDecision(change,{fight:activeCombat,actors:combatants,actions:combatActions,
      gm,version:state?.version,owned:state?.owned});
    if(!projected)return false;
    const {actions,unit,loss,hp}=projected;
    combatActions=actions;
    if(loss){
      unit.current_kp=hp;
      if(!hp)unit.status='dead';
      const snap=combatIndicatorSnapshot;
      if(snap?.id===id&&!snap.seen.has(change.lossId)){
        snap.seen.add(change.lossId);
        snap.damage.set(unit.id,(snap.damage.get(unit.id)||0)+loss);
        if(!snap.previewed.delete(change.lossId))snap.floats.set(unit.id,[loss]);
      }
    }
    lastDecision=change;
    if(gm&&socket.rounds)priorTurn=change;
    if(!gm){
      receiptEpoch++;
      state={...state,version:change.version,board:change.board};
      loadedBoard=state.board+'/'+state.summons.join(',');
    }
    message='';
    socket.showRoll({kind:'dice',fight:id,actor:change.actor,target:change.target,data:change.cue});
    if(loss&&!socket.rounds)renderCombat();
    else renderDecision(Boolean(loss));
    paint();
    return true;
  }
  async function guard(opportunity){
    const generation=epoch;
    try{
      const cached=lastDecision?.cue.trialRoll===opportunity.attack.id?lastDecision.version:null;
      const version=cached||(await call('state')).version;
      if(!enabled()||generation!==epoch||activeCombat?.id!==id||!version||
          combatPendingParryOpportunity()?.attack.id!==opportunity.attack.id)return;
      const change=await guardRoll(rpc,id,opportunity,version);
      await socket.waitForRender?.();
      if(!enabled()||generation!==epoch||activeCombat?.id!==id)return;
      if(!applyDecision(change,true))await loadActiveCombat(id,{preserveSelectedTarget:true});
      else socket.afterGuard();
    }catch{
      if(!enabled()||generation!==epoch||activeCombat?.id!==id)return;
      await socket.waitForRender?.();
      if(!enabled()||generation!==epoch||activeCombat?.id!==id)return;
      message='Kontrollera försvaret i loggen. Inget slag skickas om.';
      try{await loadActiveCombat(id,{preserveSelectedTarget:true});}finally{paint();}
    }
  }
  async function handle(ticket){
    if(working||localBusy||combatDiceBusy||combatMovementCommitting||combatRoundClosePrompt||
       combatWeaponSwitchIsOpen()||combatDefenseChoiceBusy||!context.presented)return;
    working=true;message='';paint();
    let claimed=false,ok=false;
    const root=document.getElementById('combatBody');
    // Keep parent confirmation dialogs available while serialising local input.
    if(root)root.inert=true;
    try{
      if(socket.waitForRender){
        await socket.waitForRender();
        if(!enabled()||!context.presented)return;
      }
      await loadActiveCombat(id,{preserveSelectedTarget:true});
      if(!enabled()||activeCombat?.id!==id||localBusy)return;
      const decision=await call('claim',{ticket});
      if(decision.ticket!==ticket)return;
      claimed=true;
      if(!enabled()||!context.presented)return;
      combatMovementPlan=null;combatCloseRowActionMenu();
      await playDecision(id,decision);
      ok=true;
    }catch(error){
      console.warn('Spelarens handling kunde inte genomföras',error);
      message='Kontrollera spelarens handling i stridsloggen.';
    }finally{
      if(root)root.inert=false;
      working=false;
      if(claimed){
        try{await call('finish',{ticket,ok});}
        catch{message='Kvittot saknas. Kontrollera stridsloggen innan ni fortsätter.';}
        if(enabled())renderCombat();
      }
      paint();
    }
  }
  async function waitForBoard(generation){
    const until=Date.now()+6500;
    while(generation===epoch&&enabled()&&combatPlayerSyncBusy&&Date.now()<until)await delay(16);
    if(generation!==epoch||!enabled()||combatPlayerSyncBusy)throw Error('Stridsvyn uppdateras fortfarande.');
  }
  async function read(generation,initial=false,supplied){
    const beforeReceipt=receiptEpoch;
    // The test host can outlive a closed encounter. Do not query a turn
    // after its board disappears, or while the GM is saving the report.
    // The initial player read deliberately runs before the first board.
    if((socket.duel||socket.quickFeedback)&&!initial&&!supplied&&(activeCombat?.id!==id||
       (activeCombat.status!=null&&activeCombat.status!=='active')||
       (gm&&typeof combatStopBusy!=='undefined'&&combatStopBusy)))return;
    try{
      if(gm){
        if(!context.presented||working||localBusy)return;
        const {ticket,committed}=await call('watch');
        if(enabled()&&generation===epoch){
          if(ticket)await handle(ticket);
          else if(socket.serverTurns&&committed&&committed!==lastCommit){
            // A private wake-up only asks for a read. Retry missed updates on
            // the ordinary watch interval, without replaying the command.
            if(!localBusy&&!working&&await socket.syncCommitted?.()&&generation===epoch)lastCommit=committed;
          }else await socket.checkStep?.();
        }
        return;
      }
      const next=supplied||await call('state');
      if(beforeReceipt!==receiptEpoch||checkingTurn)return;
      if(!next?.version||!Array.isArray(next.owned)||!Array.isArray(next.summons))throw Error('Stridsdata saknas.');
      if(!enabled()||generation!==epoch)return;
      // A signal can wake a pending decision. Its board still needs to be
      // read before the player can use a newly confirmed action.
      if(supplied&&(shortRoutes||feedback)&&working){
        if(!next.busy&&next.ticket===state?.ticket)wakeDecision?.();
        return;
      }
      const before=state;
      const handoff=shortRoutes&&!initial&&!working&&!next.busy&&next.owned.includes(next.active)&&
        (before?.active!==next.active||before?.round!==next.round);
      state=next;
      const key=next.board+'/'+next.summons.join(',');
      if(initial){loadedBoard=key;return;}
      const changed=loadedBoard!==key&&!next.busy;
      if(changed){
        // Read a complete board once after the GM's last write. Never mark
        // intermediate states seen just because a dice or motion cue arrived.
        message='';
        if(handoff){
          // The GM can still be saving the turn checkpoint after initiative.
          // Recheck the version after the board, never replay a rejected choice.
          checkingTurn++;paint();
          try{
            await combatPollPlayerView(true);
            await waitForBoard(generation);
            const fresh=await call('state');
            if(!enabled()||generation!==epoch||state!==next)return;
            if(!fresh?.version||!Array.isArray(fresh.owned)||!Array.isArray(fresh.summons))throw Error('Stridsdata saknas.');
            state=fresh;
            if(fresh.board!==next.board){
              await combatPollPlayerView(true);
              await waitForBoard(generation);
            }
            receiptEpoch++;
            loadedBoard=fresh.board+'/'+fresh.summons.join(',');
          }finally{if(generation===epoch)checkingTurn--;}
        }else if(supplied){socket.reload();loadedBoard=key;}
        else await combatPollPlayerView(true);
        if(!handoff&&!document.hidden&&activeCombat?.id===id&&!combatPlayerSyncBusy)loadedBoard=key;
      }
      if(handoff)socket.warm?.();
      if(changed||before?.busy!==next.busy||String(before?.owned)!==String(next.owned))renderCombat();
      paint();
    }catch{
      if(generation!==epoch||beforeReceipt!==receiptEpoch)return;
      state=null;
      if(!gm&&!initial&&activeCombat?.id===id){renderCombat();paint();}
    }finally{
      if(generation===epoch&&wakeDecision&&state&&!state.busy)wakeDecision();
    }
  }
  function refresh(initial=false){
    if(!enabled())return;
    if(reading){again=true;return reading;}
    const generation=epoch;
    reading=(async()=>{
      do{again=false;await read(generation,initial);initial=false;}while(again&&enabled()&&epoch===generation);
    })().finally(()=>{if(generation===epoch)reading=null;});
    return reading;
  }
  async function send(actor,command){
    const who=combatants.find(a=>a.id===actor);
    if(!owns(who)||busy())return false;
    const reaction=['parry','pass','counter','declineCounter'].includes(command.kind);
    if(!reaction&&!can(who))return false;
    if(command.kind==='select'&&command.key==='other'&&/[<>]/.test(command.note)){
      message='Skriv handlingen utan vinkelparenteser.';paint();return false;
    }
    if((tempo||socket.serverTurns)&&command.kind==='end'&&!combatCanEndTurn(who))return false;
    draft?.clear();
    const action=combatChosenAction(who)?.id??null;
    const generation=epoch,version=state.version;
    let renderedRoll=false,updateActors=false;
    if(socket.quickFeedback&&Object.hasOwn(pendingText,command.kind))
      feedback=pendingText[command.kind]+' · Inväntar bekräftelse från SL …';
    // Keep the initiating player's shot alive until a receipt or error.
    // Other viewers only see the public dice and board.
    if(command.kind==='attack')camera={id:action,phase:'attack',target:command.target};
    else if(command.kind==='parry'||command.kind==='pass')
      camera={id:command.action,phase:command.kind==='parry'?'defence':'damage',target:actor};
    const direct=socket.serverTurns&&who.source_type==='character'&&
      (['move','end'].includes(command.kind)||(command.kind==='select'&&command.key==='other'));
    if(direct)feedback='Servern kontrollerar handlingen …';
    working=true;message='';paint();
    try{
      if(serverRolls&&who.source_type==='character'&&
         (command.kind==='attack'&&command.draft===true||command.kind==='parry'&&command.consent==null&&command.key?.startsWith('weapon:'))){
        const pending=command.kind==='parry'?combatPendingParryOpportunity():null;
        const opponent=pending?.attacker.id??command.target;
        if(command.kind==='parry'&&(pending?.defender.id!==actor||pending.attack.id!==command.action))return false;
        message='Servern kontrollerar slaget …';paint();
        const view=socket.rollView?.();
        if(socket.rounds&&command.kind==='attack')pendingAttack={actor,target:opponent,round:state.round};
        const reply=await submitRoll(rpc,id,actor,opponent,version,command,view);
        if(!enabled()||epoch!==generation||activeCombat?.id!==id)return false;
        message='';
        if(!reply){await refresh();return false;}
        if(reply.turn.round===activeCombat.round_number&&reply.turn.active===activeCombat.active_actor_id){
          socket.showRoll({kind:'dice',fight:id,actor,target:opponent,data:reply.cue});
        }
        // A roll can change eligibility, health and pending reactions.
        // Never unlock based on a presentation cue alone.
        combatSelectedTargetId=null;combatCloseRowActionMenu();
        const overtaken=()=>pendingAttack&&(pendingAttack.guard?.reaction===reply.cue.trialRoll||guardOnBoard(reply,combatActions));
        if(overtaken()){
          renderedRoll=await catchUpGuard(reply,generation);
        }else if(state?.version===version){
          receiptEpoch++;
          state=reply.turn;
          if(view)await socket.readRoll(reply,view);
          else await combatPollPlayerView(true);
          await waitForBoard(generation);
          if(overtaken()){
            renderedRoll=await catchUpGuard(reply,generation);
          }else if(state===reply.turn&&combatActions.some(a=>a.id===reply.cue.trialRoll)){
            loadedBoard=state.board+'/'+state.summons.join(',');
            // The authorised loader already drew the entire board while
            // input was locked. Only the controls have to be unlocked.
            renderedRoll=socket.duel;
          }else await refresh();
        }else await refresh();
        return enabled()&&epoch===generation;
      }
      if(tempo&&command.kind==='end'&&who.source_type==='character'){
        message='Avslutar turen …';paint();
        const submit=inbox&&combatants.some(a=>a.visible_to_players===true&&a.side==='enemies'&&a.status==='dead')
          ?(_,args)=>inbox.first(rpc,args,state):rpc;
        const reply=await submitHandoff(submit,id,actor,version);
        if(!enabled()||generation!==epoch)return false;
        message='';
        if(reply){
          if(socket.rounds&&reply.change){
            // Same actor, new round. The RPC and private GM event describe
            // the same committed die. Never submit to the GM queue again.
            if(applyingBoard())await waitForBoard(generation);
            if(!enabled()||generation!==epoch||activeCombat?.id!==id)return false;
            const initiative=roundResult(reply.change,activeCombat,combatants,state?.version);
            if(initiative&&state.version===version&&!checkingTurn&&!state.busy&&state.active===actor&&
               state.round===activeCombat.round_number&&!resolvingDefense()){
              state=reply.turn;
              installRound(reply.change,initiative);
              // Same actor, cell and art. Rebuild only the controls. The
              // live reader reconciles the log and map independently.
              renderedRoll=true;
              socket.warm?.();
              return true;
            }
            socket.reload();await refresh();
            return false;
          }
          if(!reply.repeated&&state?.version===version&&reply.turn.round===activeCombat?.round_number&&
             activeCombat?.id===id&&activeCombat.active_actor_id===actor&&
             combatants.some(a=>a.id===reply.turn.active&&a.visible_to_players!==false)){
            receiptEpoch++;
            state=reply.turn;
            if(socket.rounds)loadedBoard=state.board+'/'+state.summons.join(',');
            activeCombat.active_actor_id=state.active;
            combatSelectedTargetId=null;combatCloseRowActionMenu();
            // The durable reader already follows this write. A second
            // immediate read would race the private next-round receipt.
            if(!socket.rounds)socket.reload();
            else{
              if(combatIndicatorSnapshot?.id===id)combatIndicatorSnapshot.finished.add(actor);
              updateActors=true;
            }
            return true;
          }
          await refresh();
          return false;
        }
        if(state?.version!==version)return false;
      }
      if(socket.serverStep&&command.kind==='move'){
        message='Servern kontrollerar steget …';paint();
        if(shortRoutes){
          const result=await submitRoute(rpc,id,who,version,command);
          if(!enabled()||generation!==epoch)return false;
          if(state?.version===version&&activeCombat?.id===id&&combatActiveActor()===who&&
             (!combatPlayerSyncBusy||window.aleaRouteProbe===true)&&
             matchesRoute(result,who,command,activeCombat.round_number)&&socket.confirmRoute(result,who,command)){
            receiptEpoch++;
            state=result.turn;
            loadedBoard=state.board+'/'+state.summons.join(',');
            Object.assign(who,{q:result.q,r:result.r,movement_remaining:result.remaining});
            combatMovementPlan=null;message='';socket.warm?.();
            return true;
          }
        }else await submitStep(rpc,id,who,version,command);
        // The receipt confirms a committed step. Refresh while liveTravel
        // keeps the same animation timeline across board replacements.
        if(!enabled()||generation!==epoch)return false;
        message='';await refresh();
        if(shortRoutes){
          await waitForBoard(generation);
          const current=combatActiveActor();
          if(current?.id===actor&&(current.q!==command.q||current.r!==command.r)){
            state=null;
            throw Error('Steget behöver kontrolleras. Läs in striden igen.');
          }
        }
        return enabled()&&generation===epoch;
      }
      const order={actor,version,command:{action,...command}};
      if(direct)order.server=true;
      const {ticket,committed}=await call('send',order);
      if(!enabled()||generation!==epoch)return false;
      if(direct&&ticket&&committed===true){
        // A later player's turn may already have replaced our mailbox.
        // Our own committed reply is authoritative, never resend on a lost read.
        feedback='Handlingen är sparad …';
        await refresh();
        if(!enabled()||generation!==epoch)return false;
        await waitForBoard(generation);
        if(!enabled()||generation!==epoch)return false;
        // A board read already in flight can finish with the old position.
        // Reconcile just the read, and only while this is our latest receipt.
        const position=command.kind==='move'&&combatants.find(a=>a.id===actor);
        if(position&&state?.ticket===ticket&&(position.q!==command.q||position.r!==command.r)){
          loadedBoard=null;
          await refresh();
          await waitForBoard(generation);
          if(!enabled()||generation!==epoch)return false;
        }
        if(command.kind==='select')combatSelectedTargetId=null;
        combatCloseRowActionMenu();
        return true;
      }
      if(direct){feedback='Handlingen behöver SL:s stridsvy …';paint();}
      const deadline=Date.now()+125000;
      let poll=true,wait=400;
      do{
        if(poll)await refresh();
        if(!enabled()||generation!==epoch)return false;
        if(!state||state.ticket!==ticket)throw Error('Kontrollera stridsloggen innan du försöker igen.');
        if(state.result==='done'){
          // A concurrent live-board refresh can defer the forced read.
          while(combatPlayerSyncBusy&&enabled()&&Date.now()<deadline)await delay(35);
          if(['select','prepare','cancelSpell'].includes(command.kind))combatSelectedTargetId=null;
          combatCloseRowActionMenu();
          return true;
        }
        if(state.result==='expired')throw Error('Tiden gick ut. Be SL öppna stridsvyn och kontrollera loggen.');
        if(state.result==='failed')throw Error('Handlingen kunde inte bekräftas. Kontrollera tur, mål och stridslogg.');
        // The private turn notification can finish this wait. A supplied
        // signal only wakes the reader, it never confirms a decision.
        if(shortRoutes||feedback||socket.quickFeedback){
          await waitForDecision(wait);
          if(!enabled()||generation!==epoch)return false;
          poll=state?.ticket!==ticket||state.busy||!['done','failed','expired'].includes(state.result);
        }else await delay(400);
        // Long dice/defence decisions still wake immediately on a private signal.
        // Bound fallback reads when a ticket remains outstanding.
        wait=Math.min(2400,wait*1.6);
      }while(Date.now()<deadline);
      throw Error('Svar saknas. Kontrollera stridsloggen med SL.');
    }catch(error){
      await refresh();
      message=error.message||'Handlingen kunde inte bekräftas.';
      return false;
    }finally{
      if(generation===epoch&&pendingAttack){
        const {reload}=pendingAttack;
        pendingAttack=null;
        if(reload&&enabled())socket.reload();
      }
      if(generation===epoch){feedback='';camera=null;}
      working=false;
      if(enabled()){
        if(renderedRoll||updateActors)renderDecision(updateActors);
        else renderCombat();
        paint();
      }
    }
  }
  if(!gm){
    const handlers=playerHandlers(send,socket.serverStep,shortRoutes,draft);
    // These are classic-script globals in the dedicated encounter iframe.
    Object.assign(window,handlers);
    window.chooseCombatPrimaryAction=async(actor,key)=>{
      const done=await handlers.chooseCombatPrimaryAction(actor,key);
      if(done&&key==='weapon_switch'){
        const row=combatActiveActor();
        if(!window.aleaBeginCombatWeaponSwitch?.(row,combatChosenAction(row))){
          message='Kunde inte öppna utrustningen. Välj handling på nytt eller be SL hjälpa till.';paint();
        }
      }
      return done;
    };
  }else{
    // Do not pick up a remote request in the middle of a manual GM action.
    for(const name of Object.keys(playerHandlers(send))){
      const original=window[name];
      if(typeof original!=='function')continue;
      window[name]=async(...args)=>{
        localBusy++;
        try{
          // An already versioned round or defence request can overtake
          // a background read. Only the server may accept it under lock.
          const roundEnd=socket.rounds&&name==='endCombatTurn'&&handed&&handed.active===args[1]&&
            handed.round===activeCombat?.round_number&&combatActiveActor()?.id===args[1]&&
            combatActiveActor()?.source_type==='monster'&&activeCombat.initiative?.order?.length===2&&
            activeCombat.initiative.order[1]===args[1]&&!combatAllEnemiesDefeated(combatants);
          const priorityGuard=socket.duel&&name==='chooseCombatParry'&&args[2]==='weapon:npc-weapon-0'&&
            lastDecision?.next==='defend'&&lastDecision.cue.trialRoll===args[1]&&lastDecision.target===args[0];
          if(socket.waitForRender&&!roundEnd&&!priorityGuard)await socket.waitForRender();
          if(socket.waitForRender&&(!enabled()||!context.presented))return;
          if(awaitingTurnBoard()&&!roundEnd)return;
          if(socket.rounds&&name==='endCombatTurn'){
            const actor=combatActiveActor();
            if(actor?.id===args[1]&&actor.source_type==='monster'&&activeCombat.initiative?.order?.length===2&&
               activeCombat.initiative.order[1]===actor.id&&!combatAllEnemiesDefeated(combatants))
              return await endRound(actor,original,args);
          }
          if(socket.duel&&name==='chooseCombatParry'&&args[2]==='weapon:npc-weapon-0'){
            const pending=combatPendingParryOpportunity();
            if(pending?.defender.id===args[0]&&pending.attack.id===args[1]&&
               pending.attack.result?.resolution_id===args[1]&&pending.attacker.source_type==='character'&&
               pending.defender.source_type==='monster'&&pending.options.length===1&&pending.options[0].key===args[2]){
              if(localBusy===1&&!working)return await guard(pending);
              return;
            }
          }
          // Never send a bypassed choice through an unversioned path if
          // the pending opportunity disappeared during reconciliation.
          if(priorityGuard||roundEnd)return;
          return await original(...args);
        }finally{localBusy--;}
      };
    }
  }
  // The GM can miss a push between the first board read and subscription,
  // or while offline. Once the board catches up, bind the next receipt to
  // the recovered version. Never overwrite an intervening decision.
  async function primeRound(initial=false){
    if(!gm||!socket.rounds||!enabled()||handed)return;
    const generation=epoch,prior=priorTurn;
    if(!initial&&(activeCombat?.id!==id||activeCombat.status!=='active'||activeCombat.phase!=='movement'||
       (prior?.round===activeCombat.round_number&&prior.active===activeCombat.active_actor_id)))return;
    try{
      const turn=await call('state');
      if(!enabled()||epoch!==generation||priorTurn!==prior||handed||turn?.busy!==false)return;
      if(!initial&&(activeCombat?.id!==id||turn.round!==activeCombat.round_number||
         turn.active!==activeCombat.active_actor_id))return;
      priorTurn=turn;
    }catch{ /* The durable reader still works if no private version is available. */ }
  }
  function stop(){
    feedback='';lastCommit=null;camera=null;inbox?.clear();pendingAttack=null;
    handed=null;priorTurn=null;projectedTurn=null;lastDecision=null;draft?.clear();wakeDecision?.();epoch++;checkingTurn=0;started=false;state=null;loadedBoard=null;reading=null;again=false;
    clearInterval(timer);close?.();close=null;
  }
  const api={gm,can,owns,paint,refresh,stop,receiveRound,
    watchState:()=>close?.watchState?.(socket.stateSignal),
    deferBoard(){
      if(!pendingAttack)return false;
      pendingAttack.reload=true;
      return true;
    },awaitingTurnBoard,recoverRound:()=>primeRound(),
    decision:receiveDecision,get revision(){return receiptEpoch;},resolvingDefense,draftFor:draft?.get,discardDraft:draft?.clear,
    get keepOrigin(){return (!gm&&socket.serverStep)||Boolean(context.desktopMenu&&combatMapLastPointerType==='mouse');},
    adjacentOnly:!gm&&socket.serverStep&&!shortRoutes,shortRoutes,
    get deciding(){return working||localBusy>0;},
    get camera(){return camera;},
    accept:next=>read(epoch,false,next),get version(){return state?.version;},get summons(){return state?.summons||[];},
    async other(actor){
      if(!gm)return window.chooseCombatPrimaryAction(actor,'other');
      if(awaitingTurnBoard())return;
      const row=combatActiveActor();if(row?.id!==actor||working||localBusy)return;
      localBusy++;
      try{await recordOther(row,document.getElementById('turnOtherNote')?.value||'');}
      catch{message='Kontrollera handlingen och stridsloggen.';paint();}
      finally{localBusy--;}
    },
    async start(){
      stop();started=true;
      if(gm)try{close=directChannel({...socket,id,receive:socket.receive||(()=>{}),reconcile:refresh,turn:refresh});}catch{/* polling */}
      timer=setInterval(()=>{if(!reading&&(gm||!socket.healthy?.()))void refresh();},gm?3500:7000);
      if(!gm)await refresh(true);
      else if(socket.rounds)void primeRound(true);
    }
  };
  window.aleaPlayerTurns=api;
  window.addEventListener('pagehide',stop);
  return api;
}
