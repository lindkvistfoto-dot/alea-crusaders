// The server trial adds one private cue per committed choice. The HTTP
// receipt and the ordered reader can carry that same cue in any order.
export function rollTrial(id,tempo){
  try{return Boolean(tempo&&id&&window.sessionStorage.getItem('alea:kandra-roll')===id);}
  catch{return false;}
}

const face=(value,max=20)=>Number.isInteger(value)&&value>=1&&value<=max;
export function validRoll(data){
  return Boolean(data?.trialRoll&&typeof data.trialRoll==='string'&&data.stage==='result'&&
    ['melee','parry'].includes(data.kind)&&data.faces?.length===1&&data.faces[0]?.[0]===20&&
    face(data.faces[0][1])&&(data.checkFace==null||face(data.checkFace))&&
    ['perfect','special','success','fail','fumble'].includes(data.outcome)&&
    (data.bodyFace==null||(data.kind==='parry'&&face(data.bodyFace,10)&&face(data.damageFace,4))));
}

export async function submitRoll(rpc,f,actor,opponent,version,command,view){
  const request_id=crypto.randomUUID();
  const choice=command.kind,reaction=choice==='parry'?command.action:null;
  if(!actor||!opponent||actor===opponent||!version||!command.key||
     !(choice==='attack'&&command.draft===true||choice==='parry'&&reaction&&command.consent==null))
    throw Error('Kontrollera val och mål före slaget.');
  const params={f,actor,opponent,request_id,version,choice,item:command.key,reaction};
  const result=view?await rpc('kandra_decide_board',{...params,figures:view.figures}):await rpc('kandra_decide',params);
  if(result?.id!==request_id)throw Error('Slagkvittot saknas. Läs in striden igen.');
  if(result.repeated===true)return null;
  const t=result.turn;
  if(result.repeated!==false||result.actor!==actor||result.target!==opponent||!validRoll(result.cue)||
     result.cue.kind!==(reaction?'parry':'melee')||!t?.board||!t.version||t.version===version||
     !Array.isArray(t.owned)||!Array.isArray(t.summons)||t.busy!==false)
    throw Error('Kontrollera slaget i stridsloggen.');
  return result;
}

// Both roles schedule presentation from the same authoritative roll.
// No presentation timer holds a control or calls the rules engine.
export function sharedRoll({show,roster,reduced}){
  const seen=new Set();
  let timer;
  function cancel(){clearTimeout(timer);timer=null;}
  function play(event){
    const d=event?.data;
    if(!validRoll(d)||seen.has(d.trialRoll))return false;
    const visible=()=>{const rows=roster();return rows.has(event.actor)&&rows.has(event.target);};
    if(!visible())return false;
    cancel();
    seen.add(d.trialRoll);
    if(seen.size>96)seen.delete(seen.values().next().value);
    const kind=d.kind==='melee'?'attack':'parry';
    function paint(stage,fields){
      if(!visible())return false;
      return show({...event,data:{kind,stage,faces:[],confirmation:false,outcome:null,...fields}},roster());
    }
    function finish(){
      paint('result',{faces:d.faces});
      if(d.checkFace!=null)paint('result',{faces:[[20,d.checkFace]],confirmation:true});
      paint('outcome',{outcome:d.outcome});
      if(d.bodyFace!=null){
        const follow=(stage,fields)=>show({...event,actor:event.target,target:event.actor,
          data:{stage,confirmation:false,faces:[],...fields}},roster());
        if(!visible())return;
        follow('result',{kind:'body',faces:[[10,d.bodyFace]]});
        follow('outcome',{kind:'body',outcome:d.bodyKey});
        if(!d.fullDamage)follow('result',{kind:'damage',faces:[[4,d.damageFace]]});
      }
    }
    if(reduced())finish();
    else if(paint('rolling',{}))timer=setTimeout(finish,260);
    return true;
  }
  return {play,cancel};
}

// A reply is usable once, only by the view that sent it. A concurrent
// read, new roster or later server revision requires the normal reader.
export function rollBoards(){
  let supplied=null,covered=null;
  return {
    apply(reply,request,current,read){
      const board=reply.snapshot,stamp=reply.stateRevision;
      if(!request||request.key!==current.key||!Number.isSafeInteger(stamp)||
         board?.fight?.id!==current.id||board.fight.status!=='active'||
         board.fight.active_actor_id!==reply.turn.active||board.fight.round_number!==reply.turn.round||
         !board.actions?.some(row=>row.id===reply.cue.trialRoll)||current.busy||
         (Number.isSafeInteger(current.revision)&&stamp<current.revision))return read();
      // The loader enters the board reader synchronously. An early return
      // must never leave a snapshot available to a later refresh.
      supplied={board,stamp,version:reply.turn.version};
      try{return read();}finally{supplied=null;}
    },
    consume(){
      covered=supplied;
      supplied=null;
      return covered?.board;
    },
    covers(batch){
      return Boolean(covered&&batch?.state===covered.stamp&&batch.turns?.version===covered.version);
    },
    clear(){supplied=covered=null;}
  };
}
