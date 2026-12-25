// Isolated Bystrid. Run via tests/rehearsal116.test.js with a virtual clock.
// Production rule helpers, public publisher, ordered reader, route and dice
// clocks. The decisions, actors, transport and DOM endpoints are fixtures.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {liveReader,liveTravel} from '../features/map/adventure-live.js';
import {combatRollPublisher} from '../features/map/combat-roll-publisher.js';
import {castAhead,rollSequence} from '../features/map/combat-replay.js';

const source=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const rules=source('legacy/app.js');
const expert=rules.slice(rules.indexOf('function expertSkillSpecialMax('),rules.indexOf('function skillSpecialMax('));
const runtime=source('features/combat/runtime.js');
const clients=['SL','Astrid','Evalin','Lyra'];
const always=()=>true;
const normalize=k=>k==='melee'?'attack':k;
const timed=values=>{
  const sorted=[...values].sort((a,b)=>a-b);
  return {count:sorted.length,p50:sorted[Math.ceil(sorted.length*.5)-1],
    p95:sorted[Math.ceil(sorted.length*.95)-1],max:sorted.at(-1),over300:sorted.filter(x=>x>300).length};
};

function engine(client,combat,random,decisions){
  const gm=client==='SL';
  const env={console,performance,Date,setTimeout,clearTimeout,escAttr:String,activeCombat:combat,
    centralCampaignId:'test',combatActiveEffects:[],document:{addEventListener(){}},addEventListener(){},
    ALEA_SUPABASE_CONFIG:{name:'development'},aleaPlayerTurns:{gm,owns:c=>c?.id===client}};
  env.window=env;
  runInNewContext(runtime+'\n'+expert,env);
  assert.equal(typeof env.expertSkillConfirmationResolution,'function');
  return Object.assign(env,{
    combatSecureDie:random,combatCanManage:()=>gm,
    combatHideInitiativeLegend(){},combatHideMagicResultPopup(){},
    combatAttackProfile:actor=>actor.side==='enemies'?{armor:[{name:'Ringar',absorption:1}]}:{},
    chooseCombatParry:()=>decisions.push(client),
    declineCombatParry:()=>decisions.push(client)
  });
}

function rosterForTest(){
  // Extra stamina keeps all three players participating over twenty rounds.
  // Fallen guards are replaced by reserves only at a round boundary.
  return new Map(clients.slice(1).flatMap((name,i)=>{
    const hero={id:name,name_snapshot:['Astrid Eldhjärta','Evalin Hugger','Lyra Gråväv'][i],
      side:'heroes',status:'active',current_kp:100,state:{smi:14+i},source_type:'character',
      visible_to_players:true,q:0,r:4*i};
    const guard={...hero,id:'G'+i,name_snapshot:'Skelettvakt',side:'enemies',source_type:'monster',
      state:{smi:8},current_kp:7,q:1};
    return [[hero.id,hero],[guard.id,guard]];
  }));
}

export async function rehearse(advance,seed=116){
  let randomState=seed;
  const die=sides=>1+Math.floor(((randomState=(Math.imul(randomState,1664525)+1013904223)>>>0)/2**32)*sides);
  const combat={id:'simulation',active:true,status:'active',round_number:0};
  const decisions=[],roster=rosterForTest(),timeline=[],calls=[],events=[],turns=[],readers=[];
  const engines=clients.map(c=>engine(c,combat,die,decisions)),[gm]=engines;
  const records=clients.map(()=>({rolls:[],moves:[],order:[],deliveries:[]}));
  let action=0,duplicate=0,dropped=0,recovered=0,checked=0,batch=0;
  const now=()=>Date.now();
  const note=(kind,data={})=>timeline.push({round:combat.round_number,action,kind,at:now(),...data});
  const rpc=(name,data={})=>calls.push({round:combat.round_number,action,at:now(),name,...data});
  const grid={xPitch:20,rowPitch:18};
  function render(travel){
    travel.render([...roster.values()].map(({id,q,r})=>({id,cell:[q,r],token:{
      querySelector:()=>null,dataset:{},
      animate(frames,{duration}){
        let timer;
        const finished=new Promise(done=>{timer=setTimeout(done,duration);});
        return {finished,cancel(){clearTimeout(timer);}};
      }
    }})),grid,combat.round_number);
  }
  const travels=records.map((record,i)=>liveTravel({now,steady:true,recoverArrival:i!==0,motion:()=>80,
    onTravel(id,start,duration,points,token,times){
      assert.equal(duration,240*(points.length-1));
      assert.equal(times.at(-1),duration);
      const old=record.moves.at(-1);
      if(!old||old.start!==start)record.moves.push({id,start,duration,action});
    }
  }));
  function view(i){
    const rows=records[i].rolls;
    return {clear(){},show(e){
      const {kind,stage,faces,outcome}=e.data;
      if(stage==='rolling'){
        assert.equal(faces.length,0);
        rows.push({action,actor:e.actor,target:e.target,kind:normalize(kind),start:now()});
      }else{
        assert.equal(stage,'result');
        const row=rows.at(-1);
        assert.equal(row.kind,normalize(kind));
        assert.equal(row.end,undefined);
        assert.equal(now()-row.start,640,'shortened or interrupted flight');
        Object.assign(row,{faces:JSON.stringify(faces),outcome:outcome??null,end:now()});
      }
      return true;
    }};
  }
  for(const [i,client] of clients.entries()){
    if(!i)continue;
    const queue=rollSequence(view(i),()=>roster,always,now,()=>640);
    const record=records[i];
    const reader=liveReader({available:always,responsive:true,reload(){},wake(){},
      read:async cursor=>{
        rpc('ordered-read',{client,cursor});
        return {revision:events.length,state:0,events:events.slice(cursor??events.length).reverse()};
      },
      deliver(e,source){
        if(e.kind==='turn'){record.order.push(e.cueId);return true;}
        if(source==='read')recovered++;
        record.deliveries.push({revision:e.revision,at:now(),source});
        return e.kind==='move'?travels[i].move(e.actor,e.data):queue.show(e,roster,gm.combatDicePresentation);
      }
    });
    readers.push(reader);
    await reader.start();
  }

  // Three independent receivers. Direct, duplicate push, and a missed
  // push followed by an authoritative read in reverse wire order.
  async function transmit(rows,operation){
    batch++;
    const lag=batch%19===0?670:90;
    const start=now();
    rpc(operation,{size:rows.length,latencyMs:lag});
    await new Promise(done=>setTimeout(done,lag));
    const sent=rows.map(({kind,actor,target,data})=>{
      const e={kind,actor,target,data,revision:events.length+1,previous:events.length,
        round:combat.round_number,action,start,sentAt:now(),injected:lag>300};
      events.push(e);
      return e;
    });
    for(const e of sent){
      readers[0].push(e);
      readers[1].push(e);readers[1].push(e);duplicate++;
      dropped++;
    }
    await new Promise(done=>setTimeout(done,10));
    await Promise.all(readers.map(v=>v.refresh()));
  }

  const send=rows=>{
    assert.ok(rows.length<=8);
    return transmit(rows.map(row=>({kind:'dice',actor:row.p_actor,target:row.p_target,
      data:{kind:row.p_kind,faces:row.p_faces,stage:row.p_stage,outcome:row.p_outcome,
        confirmation:row.p_confirmation}})),rows.length>1?'dev_share_adventure_rolls':'share_adventure_roll');
  };
  const publish=combatRollPublisher(combat,b=>send([b]),true,null,send);
  gm.aleaAheadRoll=castAhead(publish,view(0),always,()=>false);
  gm.aleaShareCombatRoll=(d,stage,...args)=>{
    publish(d,stage,...args);
    if(stage==='outcome')gm.aleaAheadRoll.outcome(args[2],args[1]);
  };
  async function attack(actor,target,spell){
    const kind=spell?'magic':'attack';
    const result=await gm.combatExpertRoll(kind,14,{kind,roller:actor,target,attackMode:'melee'});
    note(kind,{actor:actor.id,target:target.id,outcome:result.outcome});
    if(!result.success)return;
    let defense='none';
    if(!spell&&result.outcome!=='perfect'){
      const id='strike-'+action;
      const option={key:'blade',kind:'weapon',name:'Kortsvärd',fv:11};
      const pending={attacker:actor,defender:target,attack:{id},options:[option]};
      const expected=target.side==='heroes'?target.id:'SL';
      const parry=action%3!==0;
      decisions.length=0;
      for(const [i,c] of engines.entries()){
        const allowed=clients[i]===expected||i===0;
        c.combatPendingParryOpportunity=()=>pending;
        assert.equal(c.combatDefenseReactionHtml(pending).includes('combat-defense-drawer'),allowed);
        // Try the same control even in a client where it should be hidden.
        if(!allowed||clients[i]===expected)c.combatSubmitDefenseChoice(null,parry?'parry':'take-hit',target.id,id,'blade');
        checked++;
      }
      assert.deepEqual(decisions,[expected]);
      const block=parry&&await gm.combatExpertRoll('Parering',option.fv,{kind:'parry',roller:target,target:actor});
      note('defense',{by:expected,choice:parry?'parry':'take-hit',outcome:block?.outcome});
      if(block?.success)return;
      if(parry)defense='parry_failed';
    }
    const hit=spell?null:await gm.combatResolveHitLocation(actor,target,'melee',defense);
    const weapon=spell?{damage:gm.combatMagicDamageFormula({damage_text:'1T6 per EG'},1),_spell_damage:true}:
      {name:actor.side==='enemies'?'Kortsvärd':'Svärd',damage:'1T6'};
    const damage=await gm.combatResolveDamage(actor,target,weapon,
      ['perfect','special'].includes(result.outcome),hit,result.outcome==='perfect',
      receipt=>{
        assert.equal(receipt.kp_before,target.current_kp);
        rpc('fixture-damage',{target:target.id});
        return {current_kp:receipt.kp_after,status:receipt.defeated?'dead':'active'};
      });
    assert.equal(target.current_kp,Math.max(0,damage.kp_before-damage.net_damage));
    note('damage',{location:hit?.key,target:target.id,net:damage.net_damage,kp:target.current_kp,defeated:damage.defeated});
  }
  for(let round=1;round<=20;round++){
    combat.round_number=round;
    const actors=[...roster.values()];
    for(const c of actors){
      if(c.status==='dead'){
        assert.equal(c.side,'enemies');
        Object.assign(c,{current_kp:7,status:'active'});
        note('reserve',{slot:c.id});
      }
    }
    const init=gm.combatBuildInitiative(actors,new Map(actors.map(c=>[c.id,die(10)])));
    assert.equal(new Set(init.order).size,actors.length);
    assert.ok(init.results.every((r,i)=>r.total===r.smi+r.die&&(!i||r.total<=init.results[i-1].total)));
    note('initiative',{order:init.order,rolls:init.results.map(r=>r.die)});
    for(const travel of travels)render(travel);
    for(const id of init.order){
      const actor=roster.get(id);
      if(actor.status==='dead')continue;
      action++;
      combat.active_actor_id=id;
      const cueId=round+'/'+id;
      records[0].order.push(cueId);
      for(const reader of readers){
        const e={kind:'turn',actor:id,data:round,sentAt:now(),cueId};
        reader.push(e);reader.push(e);
      }
      const hero=actor.side==='heroes';
      const target=roster.get(hero?'G'+(clients.indexOf(id)-1):clients[Number(id[1])+1]);
      if(hero){
        const from=[actor.q,actor.r],to=[actor.q,actor.r+(round%2?1:-1)];
        const path=[from,to];
        note('move',{id,path});
        const receipt=transmit([{kind:'move',actor:id,data:path}],'fixture-move');
        actor.r=to[1];render(travels[0]);
        assert.equal(travels[0].replay(id,path),true);
        await advance(800);
        await receipt;
        for(const travel of travels.slice(1))render(travel);
      }
      const start=now(),before=events.length;
      await attack(actor,target,id==='Lyra'&&round%2===1);
      // A modeled human decision gap between turns. Never advance the
      // rule clock to make an individual roll, wound or parry finish.
      await advance(7000);
      assert.ok(events.length>before);
      const first=records.map(r=>r.rolls.find(x=>x.action===action)?.start-start);
      assert.ok(first.every(n=>n>=0&&n<=700));
      assert.ok(records.every(r=>r.rolls.at(-1)?.end<=now()));
      turns.push({round,action,id,start,first,injected:events[before].injected});
    }
  }
  for(const reader of readers)reader.stop();
  for(const travel of travels)travel.clear();
  gm.aleaAheadRoll.clear();
  const expected=events.filter(e=>e.kind==='dice').map(({action,actor,target,data})=>({
    action,actor,target,kind:normalize(data.kind),faces:JSON.stringify(data.faces),outcome:data.outcome??null
  }));
  const withoutClock=({start,end,...event})=>event;
  const summary=records.map(({rolls,moves,order,deliveries},i)=>{
    assert.deepEqual(order,records[0].order);
    assert.deepEqual(rolls.map(withoutClock),expected);
    assert.deepEqual(moves.map(withoutClock),records[0].moves.map(withoutClock));
    assert.equal(moves.length,60);
    if(i)assert.deepEqual(deliveries.map(row=>row.revision),events.map(e=>e.revision));
    const movements=moves.map(m=>{
      const event=events.find(e=>e.action===m.action&&e.kind==='move');
      return {ms:m.start-event.start,injected:event.injected};
    });
    const deadlines=turns.map(t=>({ms:t.first[i],injected:t.injected})).concat(movements);
    const normal=deadlines.filter(d=>!d.injected).map(d=>d.ms);
    const interrupted=deadlines.filter(d=>d.injected).map(d=>d.ms);
    assert.ok(normal.length>0&&normal.every(n=>n>=0&&n<300),'unexpected lag on ordinary transport');
    if(i)assert.ok(interrupted.length>0&&interrupted.every(n=>n>=670&&n<=700),'fault recovery');
    return {client:clients[i],moves:moves.length,dice:rolls.length,
      firstRollMs:timed(turns.map(t=>t.first[i])),movementMs:timed(movements.map(m=>m.ms)),
      ordinaryMs:timed(normal),injectedMs:timed(interrupted)};
  });
  assert.equal(dropped,recovered);
  const counts=Object.fromEntries([...new Set(timeline.map(e=>e.kind))].map(k=>[k,timeline.filter(e=>e.kind===k).length]));
  return {summary:{mode:'offline-virtual-clock',seed,rounds:counts.initiative,turns:action,counts,
    clients:summary,duplicate,dropped,recovered,checked,defeats:timeline.filter(e=>e.defeated).length,
    simulatedRpcCount:calls.length,batches:calls.filter(c=>c.size>1).length,
    injectedDelays:calls.filter(c=>c.latencyMs>300).length},turns,timeline,calls,events,records};
}
