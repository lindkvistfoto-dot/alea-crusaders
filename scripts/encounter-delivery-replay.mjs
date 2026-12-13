// Local-only browser comparison. From the repository root, provide playwright-core
// and CHROMIUM. No service, credentials, actual game record or network required.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {armDelivery} from './encounter-delivery-probe.mjs';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE||'playwright-core');
const base=process.argv[2]||'8776b0989483be4245586bf2f9ce83fe39b7a8aa';
if(!/^[a-f0-9]{7,40}$/.test(base))throw Error('Use a base commit');
const read=(before,name)=>before?execFileSync('git',['show',base+':features/'+name],{encoding:'utf8'}):
  readFileSync('features/'+name,'utf8');
function section(source,from,to){
  const first=source.indexOf(from),end=to?source.indexOf(to,first):source.length;
  assert(first>=0&&end>first,from);
  return source.slice(first,end);
}
// Use the embedded encounter's actual subscription, projection and cue handlers.
// Isolate transport and rendering dependencies on both sides of the comparison.
function handlers(before){
  const map=f=>read(before,'map/'+f+'.js');
  const app=map('adventure-encounter'),combat=read(before,'combat/runtime.js');
  const source=[
    section(map('adventure-direct'),'export function cueGate'),
    section(map('adventure-live'),'const same='),
    map('encounter-health'),before?'':map('encounter-delivery'),
    section(combat,'function combatIndicatorActorVisible','function combatToggleIndicatorHelp'),
    section(app,'  function showTurnMarker','  function showGmHandoff'),
    section(app,'    // A background reload temporarily','  // Ask for passable')
      .trimEnd().replace(/\}$/, '')
  ].join('\n').replaceAll('export ','');
  return source;
}
async function fixture({kind,i,slow}){
  window.ALEA_SUPABASE_CONFIG={name:'development'};
  document.body.innerHTML='<main id="combatPage"><svg width="480" height="300"></svg><div id="combatDiceLayer"></div></main>';
  const context={id:'local',active:true,presented:true,visibleFigures:()=>['a','b'],
    scope:'campaign_id=eq.demo&session_id=eq.session&map_id=eq.map'};
  const SUPABASE_KEY='',SUPABASE_URL='',supabaseSession={user:{id:'local'},access_token:'offline'};
  let readyForLive=false;
  const fastSignals=false,serverStep=false,duel=false,rounds=false,responsive=true,
    shortRoutes=false,receipts=null,playerReads=null,presentation=null,initiativeView={stop(){}},
    pendingEarth=null,confirmedRevision=0,generation=0,legacyUntil=0,reduced=()=>true;
  const reports=frameReports(),travel=liveTravel({reduced}),dice=liveDice(document.querySelector('#combatDiceLayer'),reduced);
  const escAttr=String,refreshArt=()=>{},combatPositionDiceLayer=()=>{},combatRuntimeGeometry=()=>({
    xPitch:80,rowPitch:90,offsetX:60,offsetY:70,size:42});
  const combatDicePresentation=()=>({label:'Slag',name:'A',themeColor:'black'});
  const turns={deciding:false,refresh(){},deferBoard:()=>false,accept(b){
    if(b.changed)refreshBoard();
    // A second foreground reason to fetch a board before the timer fires.
    if(kind==='overlap'&&b.changed)setTimeout(()=>combatPollPlayerView(),4);
  }};
  let summonPoses,stream,roster,refreshTimer,refreshBoard,lastCheck=0,retries=0,retryTimer,combatPlayerSyncBusy=false;
  let push,row,queued=false;
  function directChannel(o){push=o.receive;return ()=>{};}
  function createMapRealtime(o){row=o.onRevision||(()=>o.onRefresh());return {start(){},stop(){}};}
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  let revision=1,state=1,events=[],count={board:0,sync:0};
  const board={fight:{id:'local',round_number:1,active_actor_id:'a',status:'active'},
    actors:['a','b'].map((id,j)=>({id,name_snapshot:id.toUpperCase(),visible_to_players:true,q:j,r:1,
      source_type:'character',status:'active',current_kp:10,max_kp:10,movement_remaining:8})),
    tags:{},changed:[],poses:[]};
  async function rpc(name,args){
    if(name==='encounter_sync'){
      const batch={state,revision,clock:Date.now(),turns:{changed:state>1},events:events.filter(e=>e.revision>args.after_revision)};
      if(args.after_revision!==null){count.sync++;await wait(40+i*15);}
      return batch;
    }
    if(name!=='encounter_board')throw Error('Unexpected request');
    const copy=structuredClone(board);
    if(revision>1){count.board++;await wait(65+i*20);}
    return copy;
  }
  window.combatIndicatorSnapshot=null;
  async function combatPollPlayerView(){
    if(combatPlayerSyncBusy){queued=true;return;}
    combatPlayerSyncBusy=true;
    try{
      const data=await window.aleaReadEncounterBoard(context.id);
      window.activeCombat=data.fight;window.combatants=data.actors;
      window.combatIndicatorSnapshot=combatObserveIndicatorRows(activeCombat,combatants,data.indicators,false,combatIndicatorSnapshot);
      document.querySelector('svg').innerHTML=combatants.map(a=>{
        const turn=a.id===activeCombat.active_actor_id,cell={x:100+a.q*80,y:140};
        const badge=turn?'<g class="combat-active-turn-badge"><rect x="50" y="12" width="32" height="20"/></g>':'';
        return '<g data-token-id="'+a.id+'"><circle cx="'+cell.x+'" cy="140" r="13"/>'+badge+
          combatIndicatorStatusMarkup(a,cell,42,{turn,snapshot:combatIndicatorSnapshot})+'</g>';
      }).join('');
      window.aleaLiveBoardRendered(combatants);window.aleaEncounterRendered(true);
    }finally{combatPlayerSyncBusy=false;if(queued){queued=false;void combatPollPlayerView();}}
  }
  // The driver inserts the trusted, local source at this location.
  /* EMBED_PLAYER */
  await stream.start();await combatPollPlayerView();readyForLive=true;await stream.refresh();count.sync=0;
  window.resultCounts=()=>count;
  window.play=async()=>{
    await wait(25+i*10+(slow&&i===2?350:0));
    if(kind==='dice'){
      for(const stage of ['rolling','result','outcome']){
        const event={kind:'dice',revision:++revision,previous:revision-1,actor:'a',target:'b',
          data:{stage,kind:'melee',faces:stage==='result'?[[20,15]]:[],outcome:stage==='outcome'?'fail':null}};
        events.push(event);push(event);row({revision,state});await wait(24);
      }
      return;
    }
    state++;revision++;
    if(kind==='overlap'||kind==='move')Object.assign(board.actors[0],{q:2,movement_remaining:6});
    if(kind==='loss'){
      board.actors[1].current_kp=7;
      board.tags={'9':'hit'};
      board.changed=[{id:9,phase:'damage',target_id:'b',details:{kp_before:10,kp_after:7}}];
    }
    if(kind==='turn')board.fight.active_actor_id='b';
    if(kind==='move')events.push({kind:'move',actor:'a',revision,previous:1,data:[[0,1],[1,1],[2,1]]});
    // Third viewer misses the private channel and relies on the durable path.
    if(i!==2&&kind!=='overlap')push(kind==='move'?events[0]:kind==='turn'?{kind,actor:'b',data:1,cueId:'t'}:
      {kind,target:'b',data:3,logId:9,cueId:'l'});
    if(kind==='overlap')void stream.refresh();else row({revision,state});
  };
}
const cases={
  overlap:{actor:'a',q:2,r:1,remaining:6},
  move:{actor:'a',q:2,r:1,remaining:6},turn:{actor:'b',round:1},
  loss:{actor:'b',logId:9,vitals:'Återstående KP: 7 / 10'},
  dice:{title:'Slag · A → B',faces:[[20,15]],outcome:'Misslyckat'}
};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
try{
  const pages=await Promise.all(Array.from({length:4},async()=>{
    const ctx=await browser.newContext({offline:true,serviceWorkers:'block'});
    await ctx.route('**/*',r=>r.abort());
    const p=await ctx.newPage();
    p.on('pageerror',e=>console.error(e.message));
    return p;
  }));
  const [gm,...players]=pages;
  await gm.setContent('<button id="submit">Bekräfta</button>');
  await gm.evaluate(()=>{window.ALEA_SUPABASE_CONFIG={name:'development'};});
  await gm.exposeFunction('deliver',()=>Promise.all(players.map(p=>p.evaluate(()=>window.play()))));
  await gm.evaluate(()=>document.querySelector('button').onclick=()=>window.delivery=window.deliver());
  const slow=process.env.ALEA_REPLAY_SLOW==='1';
  for(const before of process.env.ALEA_REPLAY_CURRENT_ONLY==='1'?[false]:[true,false]){
    const source=fixture.toString().replace('/* EMBED_PLAYER */',()=>handlers(before));
    for(const [kind,e] of Object.entries(cases)){
      await Promise.all(players.map(async(p,i)=>{
        await p.reload();
        await p.evaluate('('+source+')('+JSON.stringify({kind,i,slow})+')');
      }));
      const collect=await armDelivery({sender:gm.mainFrame(),viewers:players.map(p=>p.mainFrame()),
        selector:'#submit',expected:{...e,kind:kind==='overlap'?'move':kind,fight:'local'},limit:3000});
      await gm.click('#submit');
      const times=await collect();
      await gm.evaluate(()=>window.delivery);
      await new Promise(r=>setTimeout(r,300));
      const counts=await Promise.all(players.map(p=>p.evaluate(()=>window.resultCounts())));
      console.log(JSON.stringify({version:before?'base':'dev',kind,slow,...times,
        boards:counts.reduce((s,n)=>s+n.board,0),syncs:counts.reduce((s,n)=>s+n.sync,0)}));
      assert.equal(times.missing,0);
      if(slow)assert.equal(times.within300,false);
      assert(counts.every(n=>n.board===(kind==='dice'?0:kind==='overlap'&&before?2:1)));
    }
  }
}finally{await browser.close();}
