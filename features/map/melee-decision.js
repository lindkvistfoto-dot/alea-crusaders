// Retain only the unresolved GM decision, never the character sheet or credentials.
// Each retry uses the exact same dice, target and resolution ID.
const transient=e=>e instanceof TypeError||['TimeoutError','AbortError'].includes(e.name)||
  [408,429,500,502,503,504].includes(e.status)||/statement timeout|deadlock detected/i.test(e.message);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export function createMeleeDecision(context,rpc,current,user=()=>null,sleep=pause){
  const owner=user();
  const key='alea:pending-melee:'+owner+':'+context.id;
  let pending=null,running=null,unavailable=false;
  try{if(owner)pending=JSON.parse(sessionStorage.getItem(key));}catch{/* In-memory recovery */}
  function keep(body){
    pending=body;
    if(!owner)return;
    try{
      if(body)sessionStorage.setItem(key,JSON.stringify(body));
      else sessionStorage.removeItem(key);
    }catch{/* Storage is optional */}
  }
  function check(action,actor){
    const fight=current();
    if(!context.active||owner!==user()||fight?.id!==context.id||action.combat_id!==context.id||
       actor.id!==fight.active_actor_id||action.round_number!==fight.round_number||
       action.combatant_id!==actor.id||fight.status!=='active'||fight.phase!=='movement')
      throw Error('Turen har ändrats. Läs om striden.');
  }
  async function submit(action,actor,body){
    const recovering=pending===body;
    const result=body.p_result;
    const direct=result.parry_decision==='unavailable'||result.success===false;
    if(unavailable&&!direct)return null;
    keep(body);
    let row;
    for(const wait of [0,800,2500,6000]){
      if(wait)await sleep(wait);
      check(action,actor);
      try{
        row=await rpc('dev_melee_decision',body);
        break;
      }catch(error){
        if(!recovering&&!direct&&!wait&&error.status===404&&/^Could not find the function public\.dev_melee_decision\(/.test(error.message)){
          unavailable=true;keep(null);return null;
        }
        if(!transient(error))throw error;
        if(wait===6000)throw Error('Svar saknas. Försök igen med samma mål för att återuppta det sparade slaget.');
      }
    }
    if(!result.resolution_id||row?.id!==body.p_target||row.result?.resolution_id!==result.resolution_id||
       row.result.hit_resolved!==result.hit_resolved||row.result.awaiting_parry!==result.awaiting_parry||
       row.result.parry_decision!==result.parry_decision||
       (result.damage&&(row.current_kp!==result.damage.kp_after||row.status!==(result.damage.defeated?'dead':'active'))))
      throw Error('Kvittot saknas. Läs om striden innan du fortsätter.');
    keep(null);
    return row;
  }
  function saved(action,actor,target){
    check(action,actor);
    if(!pending||pending.p_action!==action.id||pending.p_round!==action.round_number)return null;
    if(pending.p_fight!==context.id||pending.p_actor!==actor.id||pending.p_target!==target.id)
      throw Error('Återuppta det tidigare slaget mot samma mål först.');
    // An opening may already have reached the server despite a lost response.
    if(action.status==='resolved'&&pending.p_result.awaiting_parry&&
       action.result?.resolution_id===pending.p_result.resolution_id){keep(null);return null;}
    return pending;
  }
  function send(action,actor,body){
    if(running){
      if(body!==pending)throw Error('Ett annat slag sparas fortfarande.');
      return running;
    }
    running=submit(action,actor,body).finally(()=>{running=null;});
    return running;
  }
  async function commit(action,actor,target,result,message,damage=null,erf=null){
    const prev=saved(action,actor,target);
    if(prev&&prev.p_result.resolution_id!==result.resolution_id)
      throw Error('Ett tidigare slag behöver bekräftas.');
    return send(action,actor,prev||{p_fight:context.id,p_round:action.round_number,
      p_action:action.id,p_actor:actor.id,p_target:target.id,p_result:result,
      p_message:message,p_damage_message:damage,p_erf:erf});
  }
  commit.resume=(action,actor,target)=>{
    if(!pending)return null;
    const body=saved(action,actor,target);
    return body?send(action,actor,body):null;
  };
  commit.direct=true;
  return commit;
}
