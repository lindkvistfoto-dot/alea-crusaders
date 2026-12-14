// The short profile uses the comparison job's owned, disposable fixture.
// Never return raw player, actor, session, event or campaign identifiers.
import {spawnSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {serverStages} from './step30.mjs';
import {stats} from './encounter-latency.mjs';
import {sendStep,measure} from './step26.mjs';
import {savedPosition} from './encounter-position-probe.mjs';

export function profile(short,marker){
  const [mode,series]=marker.split(/\r?\n/);
  if(series==='series=europe40'){
    if(!short||mode!=='mode=step28')throw Error('European matrix requires the location check');
    return 'europe40';
  }
  if(series==='series=matrix40'){
    if(!short||mode!=='mode=step30')throw Error('Matrix requires the short staged job');
    return 'matrix';
  }
  if(series!=='series=control39')return short?'comparison':'endurance';
  if(!short||mode!=='mode=step26')throw Error('Control requires the short comparison job');
  return 'control';
}

// The same actor sees each predecessor twice, once in each half.
// Keep turns last so the visible badge still closes each group of four.
export function matrixAt(i){
  const group=Math.floor(i/4);
  const orders=[['dice','move','loss'],['loss','move','dice'],['move','dice','loss']];
  const kind=orders[group%3][i%4]??'turn';
  return {kind,firstActor:group%2===0,previous:i===0?null:i%4===0?'turn':orders[group%3][i%4-1]};
}

export function faultAt(i,control){
  const phase=i%200;
  if(control&&phase===27)return 'slowTurn';
  return phase===8?'disconnect':phase===13?'503':phase===16?'hidden':null;
}

// Record the authoritative projection separately from the visible cue.
// Store the last few renders inside this isolated browser frame only.
export function watchBoards(){
  const render=window.aleaLiveBoardRendered,boards=[];
  window.aleaLiveBoardRendered=function(rows){
    const result=render.call(this,rows);
    boards.push({at:Date.now(),active:activeCombat?.active_actor_id,
      actors:rows.map(r=>[r.id,r.q,r.r,Number(r.movement_remaining)])});
    if(boards.length>20)boards.shift();
    return result;
  };
  window.kandraBoardTime=({start,turn,move})=>boards.find(b=>b.at>=start&&(
    turn?b.active===turn:b.actors.some(([id,q,r,left])=>id===move.id&&q===move.q&&r===move.r&&left===Number(move.movement_remaining))
  ))?.at;
}

export async function confirmedBoard(players,expected){
  return Promise.all(players.map(async frame=>{
    try{
      const handle=await frame.waitForFunction(e=>window.kandraBoardTime(e),expected,
        {timeout:Math.max(100,expected.start+5500-Date.now())});
      try{return (await handle.jsonValue())-expected.start;}finally{await handle.dispose();}
    }catch(error){if(error.name!=='TimeoutError')throw error;return null;}
  }));
}

// A DOM badge is still the measured turn. Associate a clock estimate only
// with one unambiguous push from the same observation window.
export function deliveryTiming({sample,start}){
  let cue=sample;
  if(sample.kind==='turn'){
    const matches=window.aleaEncounterTiming.snapshot().samples.filter(x=>
      x.kind==='turn'&&x.received>=start&&x.received<=sample.received&&x.source==='push');
    cue=matches.length===1&&sample.source==='push'?matches[0]:null;
  }
  const calibrated=Number.isFinite(cue?.sentAt)&&Number.isFinite(cue?.serverFrame);
  return {ms:sample.frame-start,source:sample.source,renderMs:sample.frame-sample.received,
    serverToFrame:calibrated?sample.frame-cue.frame+cue.serverFrame-cue.sentAt:null};
}

export async function movementDetail(gm,players,{start,move,requestMs}){
  const [transaction,frames,confirmed]=await Promise.all([
    gm.evaluate(async m=>{
      const [row]=await probeRequest('combatants?id=eq.'+m.id+'&select=q,r,movement_remaining,updated_at');
      if(!row||row.q!==m.q||row.r!==m.r||Number(row.movement_remaining)!==Number(m.movement_remaining))
        throw Error('Saved position differs');
      return Date.parse(row.updated_at);
    },move),
    Promise.all(players.map(f=>f.evaluate(t=>window.aleaEncounterTiming.snapshot().samples
      .filter(x=>x.kind==='move'&&x.received>=t),start))),
    confirmedBoard(players,{start,move})
  ]);
  const {estimatedToTxMs,clockSpreadMs,dbToCueMs,savedMs}=measure({start,requestMs,frames,confirmed,transaction});
  return {estimatedToTxMs,clockSpreadMs,dbToCueMs,savedMs,
    ...(process.env.KANDRA_STAGES==='1'?{transactionMs:transaction,stages:serverStages(move._k30)}:{})};
}

// Same GM write and six listeners, interleaved with two matched blocks.
// Keep this series out of the four ordinary distributions and their counts.
export async function rapidMoves(gm,players,ids,block,fail){
  const rows=[];
  for(let i=0;i<10;i++){
    const result=await gm.evaluate(sendStep,{actor:ids.actor,fight:ids.fight,arm:'rest'});
    const {move,start,requestMs}=result;
    const [positions]=await Promise.all([Promise.all(players.map(f=>savedPosition(f,move,start))),wait(1600)]);
    const detail=await movementDetail(gm,players,result);
    const frames=await Promise.all(players.map(f=>f.evaluate(t=>window.aleaEncounterTiming.snapshot().samples
      .filter(x=>x.kind==='move'&&x.received>=t).map(x=>x.frame-t),start)));
    const times=frames.map(a=>a.length===1?a[0]:null);
    if(times.includes(null)||positions.some(p=>p.confirmed===null)||detail.savedMs===null)
      fail(i,'rapid '+block+' frame or position');
    const row={block,i,requestMs,...detail,lastMs:times.includes(null)?null:Math.max(...times),
      skewMs:times.includes(null)?null:Math.max(...times)-Math.min(...times)};
    rows.push(row);
    console.log(JSON.stringify({rapid:row}));
  }
  return rows;
}

export function phaseStats(rows){
  return Object.fromEntries(['lastMs','skewMs','requestMs','estimatedToTxMs','dbToCueMs','clockSpreadMs','savedMs']
    .map(k=>[k,stats(rows.map(r=>r[k]).filter(Number.isFinite))]));
}

// These are functional controls with a local PostgreSQL fixture, not timings
// from the connected six-view sample. Do not pass DEV credentials or logs.
export function isolatedChecks(){
  const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',CHROMIUM_PATH:process.env.CHROME_BIN};
  const run=args=>spawnSync(process.execPath,args,{env,timeout:90000,encoding:'utf8'});
  const rules=run(['node_modules/vitest/vitest.mjs','run','tests/adventure-player-turns.test.mjs',
    'tests/player-server-turns.test.mjs','tests/dev-melee-decision.test.js','--maxWorkers=2',
    '--testTimeout=30000','--hookTimeout=30000','--reporter=json']);
  const ui=run(['scripts/adventure-player-turns.cjs','--server','http://127.0.0.1:4173']);
  const passed=Number(rules.stdout?.match(/"numPassedTests":\s*(\d+)/)?.[1]);
  const times=ui.stdout?.match(/UI_METRICS \{"moveReadyMs":(\d+),"endMs":(\d+),"secondEndMs":(\d+)\}/);
  const checks=[
    {name:'local rules, initiative, magic, PSY, attack, parry and KP',ok:rules.status===0&&passed>0,passed},
    {name:'local player UI, two handoffs and late GM',ok:ui.status===0&&!!times,
      moveReadyMs:Number(times?.[1]),endMs:Number(times?.[2]),secondEndMs:Number(times?.[3])}
  ];
  console.log(JSON.stringify({isolated:checks}));
  return checks;
}
