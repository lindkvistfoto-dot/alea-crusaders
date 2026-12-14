// Isolated DEV fixture only. No raw session, actor, fight or message IDs in the report.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {verifyLiveEncounter as openBoard} from './adventure-live-acceptance.mjs';
import {devOrigin,followRegion} from './step28-region.mjs';
import {stats} from './encounter-latency.mjs';
import {savedPosition} from './encounter-position-probe.mjs';

import {serverStages,stageSummary} from './step30.mjs';

export const armAt=i=>['rest','client','client','rest'][i%4];

// This function also runs inside the actual GM frame. Start after the state
// check. Never resubmit the write after a timeout or stale origin.
export async function sendStep({actor,fight,arm}){
  const read=window.probeRequest;
  const [a]=await read('combatants?id=eq.'+actor+'&combat_id=eq.'+fight+'&select=q,r,movement_remaining');
  if(!a||![4,5].includes(a.q)||a.r!==4||!(a.movement_remaining>=1))throw Error('Unexpected origin');
  const args={p_combatant_id:actor,p_from_q:a.q,p_from_r:a.r,p_expected_remaining:a.movement_remaining,
    p_path:[{q:9-a.q,r:a.r}]};
  const options={method:'POST',body:JSON.stringify(args)};
  const client=arm==='client';
  if(client&&(!window.aleaGmBattle||window.dbJson===read))throw Error('GM integration unavailable');
  const start=Date.now();
  const move=client?await window.dbJson('rpc/alea_move_multhex',options):
    await read('rpc/move_adventure_combatant',options);
  const requestMs=Date.now()-start;
  if(move?.id!==actor||move.q!==9-a.q||move.r!==4||move.steps_taken!==1||move.interrupted!==false||
     Number(move.spent)!==1||Number(move.movement_remaining)!==Number(a.movement_remaining)-1)
    throw Error('Wrong move result');
  return {start,requestMs,move};
}

// Compare only timestamps from the same clock. updated_at is assigned now()
// by the combatants trigger. sentAt uses clock_timestamp() before fan-out.
// A fallback read has no authoritative push timestamp.
export function measure({arm,start,requestMs,frames,confirmed,transaction}){
  const clean=frames.every(rows=>rows.length===1);
  const times=frames.flatMap(rows=>rows.length===1?[rows[0].frame-start]:[]);
  const pushed=clean&&frames.every(([f])=>f.source==='push'&&Number.isFinite(f.sentAt)
    &&f.sentAt===frames[0][0].sentAt&&f.cueId&&f.cueId===frames[0][0].cueId);
  const dbMs=pushed&&Number.isFinite(transaction)?frames[0][0].sentAt-transaction:null;
  // The six estimates use one runner clock. Keep negative estimates and
  // spread visible, never label the residual as pure connection-pool time.
  const offsets=pushed&&frames.every(([f])=>Number.isFinite(f.serverFrame))?
    frames.map(([f])=>f.serverFrame-f.frame).sort((a,b)=>a-b):[];
  const toTx=offsets.length===6&&dbMs!==null&&dbMs>=0?transaction-start-(offsets[2]+offsets[3])/2:null;
  // Join server observations without exporting any identity or SQL text.
  return {arm,requestMs,transactionMs:Number.isFinite(transaction)?transaction:null,estimatedToTxMs:toTx,clockSpreadMs:offsets.length===6?offsets[5]-offsets[0]:null,
    dbToCueMs:dbMs!==null&&dbMs>=0?dbMs:null,
    lastMs:clean?Math.max(...times):null,skewMs:clean?Math.max(...times)-Math.min(...times):null,
    savedMs:confirmed.every(Number.isFinite)?Math.max(...confirmed):null,
    missing:frames.filter(rows=>!rows.length).length,extra:frames.reduce((n,r)=>n+Math.max(0,r.length-1),0)};
}

export function summarize(rows){
  const arms={};
  for(const name of ['rest','client']){
    const group=rows.filter(x=>x.arm===name);
    const numbers=k=>stats(group.map(x=>x[k]).filter(Number.isFinite));
    const a=arms[name]={n:group.length,request:numbers('requestMs'),
      estimatedToTx:numbers('estimatedToTxMs'),clockSpread:numbers('clockSpreadMs'),dbToCue:numbers('dbToCueMs'),
      last:numbers('lastMs'),skew:numbers('skewMs'),saved:numbers('savedMs'),
      missing:group.reduce((n,r)=>n+r.missing,0),extra:group.reduce((n,r)=>n+r.extra,0)};
    a.complete=a.n>0&&!a.missing&&!a.extra&&[a.request,a.last,a.skew,a.saved].every(m=>m.n===a.n);
    a.pass=a.complete&&a.last.p50<=150&&a.last.p95<=300&&a.skew.p95<=100;
  }
  return arms;
}

export async function verifyLiveEncounter(browser,origin,fixture){
  const {sessions,fight,actor}=fixture;
  assert.equal(Object.keys(sessions).length,7);
  return openBoard(browser,origin,{...fixture,separateBattle:true,async run(open){
    const gm=await open(true,sessions.sl),players=[];
    const europe=process.env.KANDRA_EUROPE==='1';
    const routes=europe?[followRegion(gm.page(),'gm',devOrigin())]:[];
    for(const [role,session] of Object.entries(sessions)){
      if(role==='sl')continue;
      const frame=await open(false,session);
      await frame.waitForFunction(()=>window.aleaEncounterTiming?.snapshot().status==='SUBSCRIBED');
      if(europe)routes.push(followRegion(frame.page(),'player',devOrigin()));
      players.push(frame);
    }
    assert.equal(players.length,6);
    await wait(2500);
    const profile=process.env.KANDRA_STAGES==='1';
    const rows=[];
    // Both arms have the same six listeners. ABBA balances direction and order.
    for(let i=0;i<64;i++){
      const arm=armAt(i);
      const {start,requestMs,move}=await gm.evaluate(sendStep,{actor,fight,arm});
      const [positions]=await Promise.all([
        Promise.all(players.map(f=>savedPosition(f,move,start))),wait(1600)
      ]);
      const frames=await Promise.all(players.map(f=>f.evaluate(start=>
        window.aleaEncounterTiming.snapshot().samples.filter(x=>x.kind==='move'&&x.received>=start),start)));
      const transaction=await gm.evaluate(async({actor,fight,move})=>{
        const [row]=await window.probeRequest('combatants?id=eq.'+actor+'&combat_id=eq.'+fight+
          '&select=q,r,movement_remaining,updated_at');
        if(!row||row.q!==move.q||row.r!==move.r||Number(row.movement_remaining)!==Number(move.movement_remaining))
          throw Error('Saved position diverged');
        return Date.parse(row.updated_at);
      },{actor,fight,move});
      const row=measure({arm,start,requestMs,frames,transaction,confirmed:positions.map(x=>x.confirmed)});
      if(profile)row.stages=serverStages(move._k30);
      console.log(JSON.stringify({step:i,warmup:i<4,...row}));
      if(i<4)assert.ok(!row.missing&&!row.extra&&row.savedMs!==null,'Warmup failed');
      else rows.push(row);
      if(positions.some(p=>p.confirmed===null&&p.late===null))throw Error('Unconfirmed move');
    }
    const results=summarize(rows);
    const location=europe?routes.map(read=>read()):undefined;
    const stages=profile?stageSummary(rows,stats):undefined;
    console.log(JSON.stringify({results,players:players.length,measured:rows.length,location,stages}));
    if(europe)assert.ok(location.length===7&&location.every(x=>x.valid),'Unverified European route');
    assert.ok(Object.values(results).every(a=>a.pass&&a.dbToCue.n===a.n&&a.estimatedToTx.n===a.n),'Target missed or incomplete timing');
  }});
}
