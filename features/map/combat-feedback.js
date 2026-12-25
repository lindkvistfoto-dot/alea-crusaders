// Local presentation only. The caller owns the operation until its normal
// completion or error path. Never publish tentative values to the board.
const labels={attack:'Anfall',parry:'Parering',shield:'Sköldparering',magic:'Magi',antimagic:'Antimagi'};
const results={success:'Lyckat slag',special:'Särskilt slag',perfect:'Perfekt slag',fail:'Misslyckat slag',fumble:'Fummel'};
export function combatFeedback(getView,{afterAttack,timing,independentDice=false}={}){
  function view(){
    try{return getView();}catch{return null;}
  }
  let current=null;
  function begin(action,phase,target=action?.target_combatant_id){
    if(current||!action?.id)return;
    const start=view();
    if(!start?.panel||!start.owner||!start.fight||!start.actions?.includes(action))return;
    const {fight,owner,panel}=start,round=fight.round_number,actor=fight.active_actor_id;
    const controls=[];
    let note,damageStart;
    function valid(){
      if(current!==operation)return false;
      const live=view();
      return live?.fight===fight&&live.owner===owner&&live.panel===panel&&panel.isConnected&&
        fight.round_number===round&&fight.active_actor_id===actor&&fight.status==='active'&&
        live.actions.includes(action);
    }
    function clear(){
      note?.remove();note=null;
      for(const element of controls.splice(0))element.inert=false;
    }
    function finish(){
      clear();
      if(current===operation)current=null;
    }
    function show(title,detail){
      // A detached view or a presentation error must never fail a game action.
      try{
        if(!valid()){clear();return;}
        if(!note){
          const doc=panel.ownerDocument;
          note=doc.createElement('div');
          note.className='combat-progress-note';
          note.setAttribute('role','status');
          note.setAttribute('aria-atomic','true');
          note.append(doc.createElement('strong'),doc.createElement('span'));
          for(const el of [...panel.children,doc.querySelector('#combatPage .combat-turn-actions')]){
            if(el&&!el.inert){el.inert=true;controls.push(el);}
          }
          panel.prepend(note);
        }
        // With independent playback this panel can be several dice ahead.
        // Keep the input lock, leave the reveal to the actual roll card.
        if(independentDice){
          note.firstChild.textContent='Handling pågår';
          note.lastChild.textContent='Inväntar bekräftelse';
          return;
        }
        note.firstChild.textContent=title;
        note.lastChild.textContent=detail;
      }catch{clear();}
    }
    const operation={finish,clear,
      camera:phase?{id:action.id,phase,target}:null,
      locating(){if(operation.camera)operation.camera.phase='damage';},
      afterAttack(result,preserveSelectedTarget=false){
        if(timing&&damageStart!=null&&valid())timing('damage',performance.now()-damageStart);
        return afterAttack?.({fight,owner,action},result,preserveSelectedTarget);
      },
      get locked(){return !!note&&valid();},
      roll(description,outcome,roll,fv,confirmation){
        const kind=description?.kind;
        if(!Object.hasOwn(labels,kind)||!Object.hasOwn(results,outcome))return;
        // The ordinary melee miss already has its own conditional save UI.
        if(kind==='attack'&&(outcome==='fumble'||outcome==='fail'&&description.attackMode==='melee'))return;
        const die='T20 '+roll+(confirmation==null?'':' · Kontroll '+confirmation)+' mot FV '+fv;
        show('Preliminärt · '+labels[kind]+' · '+results[outcome],die+' · Inväntar bekräftelse');
      },
      location(label){show('Preliminärt · Träffområde · '+label,'Skadan beräknas …');},
      damage(target,net){
        if(!Number.isFinite(net)||net<0)return;
        if(timing)damageStart=performance.now();
        show('Preliminärt · '+net+' i skada efter skydd',(target.name_snapshot||'Målet')+' · Sparar …');
      },
      saved(target,row,before,after){
        if(!row||row.id!==target.id||row.current_kp!==after||!Number.isFinite(before)||before<after){clear();return;}
        show('KP sparade · '+(target.name_snapshot||'Målet'),before+' → '+after+' KP · Slutför handlingen …');
      }
    };
    current=operation;
    return operation;
  }
  return {begin,get current(){return current;},get locked(){return current?.locked===true;},
    stop(){current?.finish();}};
}
