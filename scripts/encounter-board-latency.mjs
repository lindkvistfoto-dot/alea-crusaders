// Use only the disposable DEV fixture from docs/testing/ENCOUNTER-LATENCY.md.
import {readFile} from 'node:fs/promises';
import {verifyLiveEncounter as openBoard} from './adventure-live-acceptance.mjs';
import {matchFrame,prepareTurns} from './encounter-turn-probe.mjs';
import {savedPosition} from './encounter-position-probe.mjs';
import {stats} from './encounter-latency.mjs';

export async function verifyLiveEncounter(browser,origin,fixture,observer){
  const {sessions,...ids}=fixture??JSON.parse(await readFile(process.env.ALEA_PROBE_FILE,'utf8'));
  const count=Number(process.env.ALEA_PROBE_COUNT||30);
  if(!Number.isSafeInteger(count)||count<1)throw Error("Invalid sample count");
  const dropCues=process.env.ALEA_PROBE_DROP_CUES==='1';
  return openBoard(browser,origin,{...ids,dropCues,async run(open){
    const gm=await open(true,sessions.sl),players=[];
    const roles=['magiker','tjuv','anka'];
    for(const role of process.env.ALEA_PROBE_CLIENTS==='6'?[...roles,...roles]:roles){
      const f=await open(false,sessions[role]);
      await f.waitForFunction(()=>window.aleaEncounterTiming?.snapshot().status==='SUBSCRIBED',null,{timeout:60000});
      players.push(f);
    }
    await gm.evaluate(({fight,actor})=>probeRequest('combat_instances?id=eq.'+fight,{
      method:'PATCH',body:JSON.stringify({active_actor_id:actor})}),ids);
    const results={};
    const kinds=['move','loss','turn'],only=process.env.ALEA_PROBE_KIND;
    if(only&&!kinds.includes(only))throw Error('Unknown board probe');
    if(!only||only==='turn')await prepareTurns(players,ids.actor);
    const pause=Number(process.env.ALEA_PROBE_PAUSE_MS||2000);
    if(!Number.isSafeInteger(pause)||pause<0)throw Error('Invalid event spacing');
    const verifyMoves=process.env.ALEA_PROBE_VERIFY_MOVE==='1';
    if(verifyMoves&&only!=='move')throw Error('Use move for the saved position check');
    const compare=process.env.ALEA_PROBE_COMPARE_MOVE==='1';
    if(compare&&(!verifyMoves||dropCues||count%2||process.env.ALEA_PROBE_FAST_SIGNALS!=='1')){
      throw Error('Paired comparison requires verified moves, fast signals, push and an even count');
    }
    const slowTurn=process.env.ALEA_PROBE_SLOW_TURN==='1';
    if(slowTurn){
      if(only!=='turn'||pause<3500||dropCues)throw Error('Use turn, at least 3500 ms spacing and real cues');
      await Promise.all(players.map(f=>f.evaluate(()=>{
        const request=window.fetch;
        window.heldBoards=0;
        window.fetch=async(...args)=>{
          const response=await request(...args);
          if(new URL(response.url).pathname.endsWith('/rpc/encounter_board')){
            window.heldBoards++;
            await new Promise(resolve=>setTimeout(resolve,2000));
          }
          return response;
        };
      })));
    }
    for(const kind of only?[only]:kinds){
      const times=[],skews=[],requests=[],confirmed=[];
      const traffic={},baseline=[],combined=[];
      let faster=0;
      if(verifyMoves)for(const f of players)f.page().on('request',req=>{
        const endpoint=new URL(req.url()).pathname.split('/rpc/')[1];
        if(['encounter_board','encounter_sync','kandra_sync_board'].includes(endpoint)&&req.method()==='POST'){
          traffic[endpoint]=(traffic[endpoint]||0)+1;
        }
      });
      let viaPush=0,unstable=0;
      for(let i=0;i<count;i++){
        observer?.beforeStep(i);
        const trial=j=>(i+j)%2===0;
        if(compare)await Promise.all(players.map((f,j)=>f.evaluate(on=>{window.parent.probeMoveSync=on;},trial(j))));
        const {start,logId,turn,requestMs,move}=await gm.evaluate(async({ids,kind})=>{
          const {fight,actor,target}=ids;
          let path,method='POST',data;
          if(kind==='move'){
            const [a]=await probeRequest('combatants?id=eq.'+actor+'&select=q,r,movement_remaining');
            path='rpc/move_adventure_combatant';
            data={p_combatant_id:actor,p_from_q:a.q,p_from_r:a.r,p_expected_remaining:a.movement_remaining,
              p_path:[{q:a.q===4?5:4,r:a.r}]};
          }else if(kind==='turn'){
            const [b]=await probeRequest('combat_instances?id=eq.'+fight+'&select=active_actor_id');
            path='combat_instances?id=eq.'+fight;method='PATCH';
            data={active_actor_id:b.active_actor_id===actor?target:actor};
          }else{
            path='combat_log';
            data={combat_id:fight,campaign_id:centralCampaignId,actor_id:actor,target_id:target,
              round_number:1,phase:'damage',event_type:'damage',message:'Kandra latency fixture',
              player_visible:true,details:{kp_before:10,kp_after:9}};
          }
          const at=Date.now();
          const result=await probeRequest(path,{method,headers:kind==='loss'?{Prefer:'return=representation'}:{},body:JSON.stringify(data)});
          return {start:at,requestMs:Date.now()-at,move:kind==='move'?result:null,turn:data.active_actor_id,logId:kind==='loss'?Number(result[0].id):null};
        },{ids,kind});
        requests.push(requestMs);
        const timesForEvent=await Promise.all(players.map(async f=>{
          try{
            const handle=await f.waitForFunction(matchFrame,{start,kind,logId,turn},{timeout:5000});
            const t=await handle.jsonValue();await handle.dispose();
            if(t.source==='push')viaPush++;
            return t.frame-start;
          }catch{return null;}
        }));
        if(timesForEvent.every(x=>x!==null)){
          times.push(Math.max(...timesForEvent));skews.push(Math.max(...timesForEvent)-Math.min(...timesForEvent));
        }else console.log('Missing',kind,i,timesForEvent);
        if(i===2&&!times.length)throw Error('Missing '+kind);
        const settle=new Promise(r=>setTimeout(r,pause));
        if(verifyMoves){
          const positions=await Promise.all(players.map(f=>savedPosition(f,move,start)));
          const observed=positions.map(result=>result.confirmed);
          if(timesForEvent.some(t=>t===null||t>300)||observed.includes(null)||process.env.ALEA_PROBE_TRACE==='1'){
            console.log('Move timing',JSON.stringify({step:i+1,sent:new Date(start).toISOString(),
              requestMs,frames:timesForEvent,positions}));
          }
          observer?.measured({step:i+1,requestMs,timesForEvent,observed});
          if(observed.every(ms=>ms!==null)){
            confirmed.push(Math.max(...observed));
            if(compare){
              const a=observed.filter((_,j)=>!trial(j)),b=observed.filter((_,j)=>trial(j));
              baseline.push(...a);combined.push(...b);
              const mean=xs=>xs.reduce((sum,n)=>sum+n,0)/xs.length;
              if(mean(b)<mean(a))faster++;
            }
          }
          else console.log('Saved position deadline missed at step',i+1,observed);
        }
        await settle;
        if(verifyMoves){
          const counts=await Promise.all(players.map(f=>f.evaluate(start=>window.aleaEncounterTiming.snapshot()
            .samples.filter(e=>e.kind==='move'&&e.received>=start).length,start)));
          unstable+=counts.filter(n=>n!==1).length;
        }
        if(slowTurn){
          const checks=await Promise.all(players.map(f=>f.evaluate(({start,turn})=>{
            const count=window.aleaTurnProbe.samples.filter(s=>s.received>=start).length;
            const settled=activeCombat?.active_actor_id===turn&&window.aleaTurnProbe.visible()?.actor===turn&&
              !document.querySelector('[data-direct-turn]');
            const held=window.heldBoards;
            window.heldBoards=0;
            return {count,settled,held};
          },{start,turn})));
          unstable+=checks.filter(c=>c.count!==1||!c.settled||!c.held).length;
          console.log('Turn convergence',i,JSON.stringify(checks));
        }
      }
      results[kind]={attempted:count,viaPush,unstable,lastViewer:stats(times),skew:stats(skews),request:stats(requests)};
      if(verifyMoves)Object.assign(results[kind],{confirmed:stats(confirmed),traffic});
      if(compare)results[kind].paired={baseline:stats(baseline),combined:stats(combined),faster};
      console.log(kind,JSON.stringify(results[kind]));
    }
    if(verifyMoves&&(results.move.confirmed.n!==count||results.move.unstable))throw Error('Move convergence or frame count failed');
    if(dropCues&&Object.values(results).some(r=>r.viaPush))throw Error('Private channel still delivered events');
    if(Object.values(results).some(r=>r.unstable))throw Error('Unstable turn marker or missing delay');
    if(Object.values(results).some(r=>r.lastViewer.n!==count||r.lastViewer.p50>150||r.lastViewer.p95>300||r.skew.p95>100))throw Error('Board delivery target missed');
    return 'DEV board delivery passed';
  }});
}
