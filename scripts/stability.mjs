// Use only the disposable DEV fixture from docs/testing/ENCOUNTER-LATENCY.md.
const delay=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)));
import {verifyLiveEncounter as openBoard} from './adventure-live-acceptance.mjs';
import {followMatrix} from './encounter-matrix-region.mjs';
import {devOrigin} from './step28-region.mjs';
import {matchFrame,prepareTurns} from './encounter-turn-probe.mjs';
import {stats} from './encounter-latency.mjs';
import {writeFileSync} from 'node:fs';
import {matrixAt,watchBoards,faultAt,deliveryTiming,rapidMoves,movementDetail,confirmedBoard,phaseStats} from './encounter-control.mjs';

export async function verifyLiveEncounter(browser,origin,fixture){
  const {sessions,renew,control=false,matrix=false,checks,...ids}=fixture;
  const count=matrix?48:control?72:Number(process.env.ALEA_PROBE_COUNT||1000);
  if(!Number.isSafeInteger(count)||count<1)throw Error("Invalid sample count");
  const spacing=control?7200:Number(process.env.SPACING||7200),faults=!matrix&&(control||process.env.FAULTS==='1');
  if(!Number.isSafeInteger(spacing)||spacing<1000)throw Error('Invalid spacing');
  return openBoard(browser,origin,{...ids,faults,async run(open,actors){
    const gm=await open(true,sessions.sl),players=[];
    const traffic={},errors={},requests=[],edges=new Set();
    function observe(frame){
      frame.page().on('response',r=>{
        const path=new URL(r.url()).pathname;
        if(!path.startsWith('/rest/v1/'))return;
        const edge=r.headers()['cf-ray']?.match(/-([A-Z]{3})$/)?.[1];
        if(edge)edges.add(edge);
        const timing=r.request().timing();
        if(timing.responseStart>=0)requests.push({at:timing.startTime,ms:Math.round(timing.responseStart),
          board:path==='/rest/v1/rpc/encounter_board',sync:path==='/rest/v1/rpc/encounter_sync'});
      });
    }
    observe(gm);
    for(const role of Object.keys(sessions).slice(1)){
      console.error("open",role);
      const f=await open(false,sessions[role]);
      await f.waitForFunction(()=>window.aleaEncounterTiming?.snapshot().status==='SUBSCRIBED',null,{timeout:60000});
      f.page().on('request',r=>{if(r.url().includes('/rest/v1/')){const k=r.url().split('?')[0].split('/').pop();traffic[k]=(traffic[k]||0)+1}});
      f.page().on('response',r=>{if(r.status()>=400&&r.url().includes('/rest/v1/'))errors[r.status()]=(errors[r.status()]||0)+1});
      observe(f);
      await f.evaluate(watchBoards);
      players.push(f);
    }
    await gm.evaluate(ids=>probeRequest('combat_instances?id=eq.'+ids.fight,{method:'PATCH',
      body:JSON.stringify({active_actor_id:ids.actor})}),ids);
    await prepareTurns(players,ids.actor);
    await delay(2500);
    for(const k in traffic)delete traffic[k];
    const clients=[gm,...players],roles=Object.keys(sessions),samples=[],failures=[];
    const nextRefresh=clients.map((_,i)=>Date.now()+32*60000+i*30000);
    const fail=(i,why)=>{failures.push({i,why});console.log('FAIL',i,why);};
    if(players.length!==6)throw Error('Six players required');
    const routes=matrix&&process.env.KANDRA_EUROPE==='1'?
      clients.map(f=>followMatrix(f.page(),devOrigin(),f===gm)):[];
    const rapid=control?await rapidMoves(gm,players,ids,'before',fail):[];
    const mixed=[];
    for(const k in traffic)delete traffic[k];
    if(checks&&!checks.every(x=>x.ok))fail(-1,'isolated checks');
    const startTime=Date.now();
    let groupStart=startTime;
    const kinds=['dice','move','loss','turn'];
    for(let i=0;i<count;i++){
        for(const [j,f] of clients.entries())if(Date.now()>=nextRefresh[j]){
          const token=await renew(roles[j]);
          await f.evaluate(token=>{supabaseSession.access_token=token;},token);
          nextRefresh[j]=Date.now()+35*60000;
          console.log('renewed',j);
        }
        requests.length=0;
        const plan=matrix?matrixAt(i):null;
        const kind=plan?.kind??kinds[i%4];
        const fault=faults?faultAt(i,control):null;
        const victim=players[Math.floor(i/200)%players.length],ctx=victim.page().context();
        let recovered=Promise.resolve(),injected=false;
        if(fault==='disconnect'){
          await ctx.setOffline(true);
          await victim.evaluate(()=>{window.disconnectProbe();dispatchEvent(new Event('offline'));});
          recovered=delay(1800).then(async()=>{
            await ctx.setOffline(false);await victim.evaluate(()=>dispatchEvent(new Event('online')));
          });
        }else if(fault==='hidden'){
          await victim.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});
            document.dispatchEvent(new Event('visibilitychange'));});
          recovered=delay(1300).then(()=>victim.evaluate(()=>{delete document.hidden;
            document.dispatchEvent(new Event('visibilitychange'));}));
        }else if(fault==='slowTurn'){
          await ctx.route('**/rest/v1/rpc/encounter_board',async route=>{
            injected=true;
            await delay(2000);
            await route.continue();
          },{times:1});
        }else if(fault==='503'){
          await ctx.route('**/rest/v1/rpc/encounter_board',route=>{
            injected=true;return route.fulfill({status:503,contentType:'application/json',body:'{}'});
          },{times:1});
        }
        let start,logId,turn,requestMs,move;
        try{({start,logId,turn,requestMs,move}=await gm.evaluate(async({ids,kind,actors,i,firstActor})=>{
          if(kind==='dice'){
            const start=Date.now();
            window.aleaShareCombatRoll({kind:'attack',roller:actors[0],target:actors[1]},'result',[{sides:20,value:i%20+1}]);
            return {start,requestMs:null};
          }
          const {fight,actor,target}=ids;
          let path,method='POST',data;
          if(kind==='move'){
            const mover=firstActor?actor:target; const [a]=await probeRequest('combatants?id=eq.'+mover+'&select=q,r,movement_remaining');
            path='rpc/move_adventure_combatant';
            data={p_combatant_id:mover,p_from_q:a.q,p_from_r:a.r,p_expected_remaining:a.movement_remaining,
              p_path:[{q:mover===actor?(a.q===4?5:4):(a.q===8?9:8),r:a.r}]};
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
          return {start:at,requestMs:Date.now()-at,turn:data.active_actor_id,move:kind==='move'?result:null,
            logId:kind==='loss'?Number(result[0].id):null};
        },{ids,kind,actors,i,firstActor:plan?.firstActor??(i%8===1)}));}
        catch{await recovered;fail(i,'write failed');await delay(startTime+(i+1)*spacing-Date.now());continue;}
        const delivery=await Promise.all(players.map(async f=>{
          try{
            const handle=await f.waitForFunction(matchFrame,{start,kind,logId,turn},{timeout:fault?12500:5500});
            const sample=await handle.jsonValue();await handle.dispose();
            return await f.evaluate(deliveryTiming,{sample,start});
          }catch{return null;}
        }));
        const timesForEvent=delivery.map(t=>t?.ms??null);
        await recovered;
        let detail;
        if(kind==='move'){
          detail=await movementDetail(gm,players,{start,move,requestMs});
          if(!fault)mixed.push({...detail,requestMs,lastMs:timesForEvent.includes(null)?null:Math.max(...timesForEvent),
            skewMs:timesForEvent.includes(null)?null:Math.max(...timesForEvent)-Math.min(...timesForEvent)});
        }
        const settled=kind==='turn'?confirmedBoard(players,{start,turn}):null;
        if(timesForEvent.some(t=>t===null))fail(i,'missing frame');
        if(fault==='503'&&!injected)await delay(900);
        if(fault==='503'&&!injected)fail(i,'503 not exercised');
        if(fault||kind==='turn'){
          await delay(fault?2400:1200);
          const readExpected=()=>gm.evaluate(async({fight,actor,target})=>{
            const [b]=await probeRequest('combat_instances?id=eq.'+fight+'&select=active_actor_id');
            const rows=await probeRequest('combatants?id=in.('+actor+','+target+')&select=id,q');
            return {active:b.active_actor_id,rows};
          },ids);
          const expected=await readExpected().catch(async()=>{console.log('Retry verification read',i);await delay(600);return readExpected();});
          const inspect=()=>Promise.all(players.map(f=>f.evaluate(({expected,start,kind})=>({
            board:activeCombat?.active_actor_id===expected.active&&expected.rows.every(a=>
              combatants.find(c=>c.id===a.id)?.q===a.q&&document.querySelector('[data-token-id="'+a.id+'"]'))&&
              (kind!=='turn'||window.aleaTurnProbe.visible()?.actor===expected.active),
            frames:(kind==='turn'?window.aleaTurnProbe.samples:window.aleaEncounterTiming.snapshot().samples).filter(t=>t.kind===kind&&t.received>=start).length
          }),{expected,start,kind})));
          let check=await inspect();
          if(check.some(c=>!c.board)){
            console.log('Board still reconciling',i,Date.now()-start);
            const deadline=Date.now()+5000;
            while(Date.now()<deadline&&check.some(c=>!c.board)){await delay(200);check=await inspect();}
            console.log('Board recheck',i,Date.now()-start,check.every(c=>c.board));
          }
          if(check.some(c=>!c.board||c.frames!==1))fail(i,'convergence '+JSON.stringify(check));
        }
        if(settled){
          const times=await settled;
          detail={savedMs:times.includes(null)?null:Math.max(...times)};
          if(fault==='slowTurn'&&!injected)fail(i,'slow turn not exercised');
        }
        if(detail&&detail.savedMs===null)fail(i,'board not confirmed within 5500 ms');
        if(kind==='turn'){
          const counts=await Promise.all(players.map(f=>f.evaluate(since=>{
            const samples=window.aleaEncounterTiming.snapshot().samples;
            return ['dice','move','loss','turn'].map(k=>(k==='turn'?window.aleaTurnProbe.samples:samples)
              .filter(t=>t.kind===k&&t.received>=since).length);
          },groupStart)));
          if(counts.some(row=>row.some(n=>n!==1)))fail(i,'frame counts '+JSON.stringify(counts));
          groupStart=Date.now();
        }
        samples.push({i,kind,fault,timesForEvent,delivery,detail});
        const health=await gm.evaluate(()=>{const h=window.aleaEncounterHealth;
          return h&&[h.connected,h.players.map(p=>[p.ms,p.missing,p.problem,p.rejoins])];});
        if(i>2&&(!health?.[0]||health[1].length!==players.length))fail(i,'missing GM telemetry');
        const timings=k=>requests.filter(r=>r[k]&&r.at>=start).map(r=>r.ms);
        console.log(JSON.stringify({i,kind,previous:plan?.previous,fault,requestMs,timesForEvent,delivery,detail,
          boardTtfb:timings('board'),syncTtfb:timings('sync'),traffic,errors,health,elapsed:Date.now()-startTime}));
        await delay(startTime+(i+1)*spacing-Date.now());
    }
    const results={};
    for(const kind of kinds){
      const rows=samples.filter(s=>s.kind===kind&&!s.fault&&s.timesForEvent.every(t=>t!==null));
      const last=stats(rows.map(s=>Math.max(...s.timesForEvent)));
      const skew=stats(rows.map(s=>Math.max(...s.timesForEvent)-Math.min(...s.timesForEvent)));
      results[kind]={last,skew};
      if(!last.n||last.p50>150||last.p95>300||skew.p95>100)fail(count,kind+' target missed');
    }
    const elapsed=Date.now()-startTime,normalTraffic={...traffic};
    if(control)rapid.push(...await rapidMoves(gm,players,ids,'after',fail));
    const location=routes.map(read=>read());
    if(location.some(r=>!r.valid))fail(count,'unverified European matrix route');
    const comparison={mixed:phaseStats(mixed),rapid:control?phaseStats(rapid):undefined};
    if(control){
      const timing=kinds.map(kind=>{
        const complete=samples.filter(s=>s.kind===kind&&!s.fault&&!s.timesForEvent.includes(null));
        const calibrated=complete.filter(s=>s.delivery.every(d=>Number.isFinite(d.serverToFrame)));
        const slowest=(rows,metric)=>stats(rows.map(s=>Math.max(...s.delivery.map(metric))));
        return {kind,first:stats(complete.map(s=>Math.min(...s.timesForEvent))),...results[kind],
          estimateBeforeDispatch:slowest(calibrated,d=>d.ms-d.serverToFrame),
          estimateAfterDispatch:slowest(calibrated,d=>d.serverToFrame),
          render:slowest(complete,d=>d.renderMs),board:stats(complete.map(s=>s.detail?.savedMs).filter(Number.isFinite))};
      });
      writeFileSync('results/timing.txt',JSON.stringify({timing,comparison,
        faults:samples.filter(s=>s.fault).map(({i,fault,timesForEvent,detail})=>({i,fault,timesForEvent,detail}))},null,2));
    }
    console.log(JSON.stringify({results,failures,traffic:normalTraffic,errors,elapsed,players:players.length,
      comparison,checks,location,edges:[...edges],totalElapsed:Date.now()-startTime}));
    if(failures.length)throw Error('Stability acceptance failed');
  }});
}
