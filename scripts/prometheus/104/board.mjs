// Run from the repository root with Playwright, CHROMIUM_PATH and an optional
// baseline runtime.js. CPU only, including a forced layout after each render.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-gpu']});
async function probe(runtime){
 const page=await browser.newPage({viewport:{width:1700,height:1000}});
 try{
  await page.route('**/*',r=>r.abort());
  await page.setContent('<section id="combatPage"><div id="combatBody"></div></section>');
  for(const path of ['src/styles/app.css','features/map/adventure-figures.css']){
   await page.addStyleTag({path});
  }
  for(const path of ['features/combat/footprint.js',runtime,'tests/fixtures/combat-target-render.js']){
   await page.addScriptTag({path});
  }
  return await page.evaluate(()=>{
   Object.assign(window,{ALEA_SUPABASE_CONFIG:{name:'development'},aleaPrometheus:{measurement:{}}});
   const root=document.documentElement;
   root.classList.add('adventure-tactical-overlay');
   root.style.cssText='--encounter-tracks:360px 756px 360px;--encounter-map-height:756px;--encounter-gap:12px';
   const svg=()=>document.querySelector('.combat-map-svg');
   const hex=()=>svg().querySelector('polygon.combat-hex');
   function check(ok,why){if(!ok)throw Error(why);}
   const {cells}=renderMeasuredCombat();
   check(cells===1255&&svg().clientWidth>0,'missing fixture');
   const body=document.querySelector('#combatBody');
   const boundary=new MutationObserver(()=>{});
   boundary.observe(body,{childList:true});
   const read=()=>Array.from(svg().querySelectorAll('polygon.combat-hex'),el=>el.outerHTML).join('');
   function verify(){
    const html=read();
    window.aleaPrometheus=null;
    renderMeasuredCombat();
    check(read()===html,'grid diverged from full render');
    window.aleaPrometheus={measurement:{}};
    renderMeasuredCombat();
   }
   function measure(change){
    const ms=[];
    let preserved=0;
    for(let i=0;i<36;i++){
     const old=hex(),token=svg().querySelector('[data-token-id="p0"]');
     boundary.takeRecords();
     change(i);
     const start=performance.now();
     renderMeasuredCombat();
     const width=svg().clientWidth;
     const elapsed=performance.now()-start;
     check(width>0,'board not laid out');
     check(boundary.takeRecords().length,'missing camera dock refresh');
     check(token&&!token.isConnected,'stale actor');
     if(i<6)continue;
     if(hex()===old)preserved++;
     ms.push(elapsed);
    }
    verify();
    ms.sort((a,b)=>a-b);
    const q=p=>Number(ms[Math.ceil(ms.length*p)-1].toFixed(2));
    return {samples:ms.length,preserved,median:q(.5),p95:q(.95),overBudget:ms.filter(n=>n>1000/60).length};
   }
   const turn=measure(i=>{activeCombat.active_actor_id=i%2?'p0':'p2';});
   const step=measure(i=>{combatants[2].r=i%2?7:6;});
   hex().classList.add('move-preview');
   renderMeasuredCombat();
   check(!hex().classList.contains('move-preview'),'stale preview');
   combatants[1].visible_to_players=false;renderMeasuredCombat();verify();
   combatHexes.push({q:2,r:6,notes:'wall'});renderMeasuredCombat();verify();
   const before=svg();
   body.prometheusMask=()=>{};
   renderMeasuredCombat();
   check(svg()!==before&&!svg().querySelector('[data-combat-grid]'),'masked board reuse');
   delete body.prometheusMask;
   renderMeasuredCombat();
   const prior=hex();
   Object.assign(window,{supabaseSession:{user:{id:'another'}}});
   renderMeasuredCombat();
   check(prior!==hex(),'cross-user grid');
   const shell=body.querySelector('.combat-board');
   shell.classList.add('unknown-layout');
   renderMeasuredCombat();
   check(!shell.isConnected&&svg().querySelectorAll('polygon.combat-hex').length===cells,'layout fallback');
   combatActions=[];activeCombat.active_actor_id='p2';
   Object.assign(combatants[2],{movement_max:16,movement_remaining:16});
   renderMeasuredCombat();
   combatMovementButton(null,'p2');verify();
   const dest=svg().querySelector('polygon.move-reachable[onclick]');
   check(dest&&typeof dest.onclick==='function','missing movement handler');
   boundary.disconnect();
   return {cells,turn,step};
  });
 }finally{await page.close();}
}
try{
 if(process.argv[2])console.log('baseline',JSON.stringify(await probe(process.argv[2])));
 const result=await probe('features/combat/runtime.js');
 console.log('current',JSON.stringify(result));
 assert.equal(result.turn.preserved,result.turn.samples);
 assert.equal(result.step.preserved,result.step.samples);
}finally{await browser.close();}
