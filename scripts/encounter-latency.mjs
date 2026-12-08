// Operator-only DEV test. Only use the isolated Kandra latency fixture.
// Real GM publish, authenticated player sockets, replay RPC and embedded UI.
// Map artwork and peripheral lookups use local fixtures. No session data in results.
import {readFile} from 'node:fs/promises';
import {verifyLiveEncounter as openBoard} from './adventure-live-acceptance.mjs';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
export function stats(values){
  const sorted=[...values].sort((a,b)=>a-b);
  const at=q=>sorted[Math.max(0,Math.ceil(q*sorted.length)-1)];
  return {n:sorted.length,p50:at(.5),p95:at(.95),p99:at(.99),max:sorted.at(-1),within300:sorted.filter(n=>n<=300).length};
}
export async function verifyLiveEncounter(browser,origin,fixture){
  const {sessions,...ids}=fixture??JSON.parse(await readFile(process.env.ALEA_PROBE_FILE,'utf8'));
  const count=Number(process.env.ALEA_PROBE_COUNT||100);
  if(!Number.isSafeInteger(count)||count<1)throw Error("Invalid sample count");
  const dropCues=process.env.ALEA_PROBE_DROP_CUES==='1';
  return openBoard(browser,origin,{...ids,dropCues,async run(open,actors){
    const gm=await open(true,sessions.sl),players=[];
    const roles=['magiker','tjuv','anka'];
    for(const role of process.env.ALEA_PROBE_CLIENTS==='6'?[...roles,...roles]:roles){
      const f=await open(false,sessions[role]);
      await f.waitForFunction(()=>window.aleaEncounterTiming?.snapshot().status==='SUBSCRIBED',null,{timeout:60000});
      players.push(f);
    }
    const rows=[];
    for(let i=0;i<count+3;i++){
      const value=i%20+1;
      const started=await gm.evaluate(({actors,value})=>{
        const at=Date.now();
        window.aleaShareCombatRoll({kind:'attack',roller:actors[0],target:actors[1]},'result',[{sides:20,value}]);
        return at;
      },{actors,value});
      const samples=await Promise.all(players.map(async f=>{
        try{
          const handle=await f.waitForFunction(({started,value})=>{
            const t=window.aleaEncounterTiming.snapshot().samples.at(-1);
            const face=document.querySelector('#combatDiceLayer [role=status] span');
            return t?.kind==='dice'&&t.received>=started&&Number(face?.firstChild?.textContent)===value?t:false;
          },{started,value},{timeout:6500});
          const t=await handle.jsonValue();await handle.dispose();
          return {ms:t.frame-started,paint:t.frame-t.received,source:t.source,revision:t.revision};
        }catch{return null;}
      }));
      if(i>=3)rows.push(samples);
      if(i===2)console.log('Warmup',samples);
      if(i>=3&&rows.slice(-3).length===3&&rows.slice(-3).every(row=>row.every(x=>!x)))throw Error('No visible results');
      await delay(110);
    }
    const all=rows.flat().filter(Boolean),complete=rows.filter(r=>r.every(Boolean)&&new Set(r.map(x=>x.revision)).size===1);
    const summary={rounds:count,complete:complete.length,missing:count*players.length-all.length,
      viaPush:all.filter(x=>x.source==='push').length,latency:stats(all.map(x=>x.ms)),
      lastViewer:stats(complete.map(r=>Math.max(...r.map(x=>x.ms)))),
      skew:stats(complete.map(r=>Math.max(...r.map(x=>x.ms))-Math.min(...r.map(x=>x.ms)))),
      localFrame:stats(all.map(x=>x.paint))};
    console.log(JSON.stringify(summary));
    if(dropCues){
      if(complete.length!==count||summary.viaPush!==0)throw Error('Recovery failed or private messages still received');
      return 'All dice recovered through the ordered reader. Compare timing separately.';
    }
    if(complete.length!==count||summary.lastViewer.p50>150||summary.lastViewer.p95>300||summary.skew.p95>100)throw Error('Delivery target missed');
    return 'DEV dice delivery passed';
  }});
}
