// Run from the repository root with Playwright and CHROMIUM_PATH.
// Optionally pass the previous features/combat/runtime.js for comparison.
// Synchronous input -> DOM only. No drawing, network, GPU or simulated FPS.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-gpu']});
async function probe(runtime){
 const page=await browser.newPage();
 try{
  await page.route('**/*',route=>route.abort());
  await page.setContent('<section id="combatPage"><div id="combatBody"></div></section>');
  for(const path of ['features/combat/footprint.js',runtime,'tests/fixtures/combat-target-render.js']){
   await page.addScriptTag({path});
  }
  return await page.evaluate(()=>{
   const find=selector=>document.querySelector(selector);
   const map=()=>find('.combat-map-svg');
   const check=(condition,message)=>{if(!condition)throw Error(message);};
   Object.assign(window,{ALEA_SUPABASE_CONFIG:{name:'development'},aleaPrometheus:{measurement:{}},
    aleaGmBattle:{keepOrigin:true}});
   const {cells}=renderMeasuredCombat();
   function measure(run,verify){
    let replaced=0;
    const ms=[];
    for(let i=0;i<70;i++){
     const svg=map(),start=performance.now();
     run(i);
     const elapsed=performance.now()-start;
     verify(i);
     if(i<10)continue;
     if(svg!==map())replaced++;
     ms.push(elapsed);
    }
    ms.sort((a,b)=>a-b);
    const quantile=p=>+ms[Math.ceil(ms.length*p)-1].toFixed(3);
    return {samples:ms.length,replaced,medianMs:quantile(.5),p95Ms:quantile(.95),
      overBudget:ms.filter(value=>value>1000/60).length,over50Ms:ms.filter(value=>value>50).length};
   }
   const target=measure(()=>selectCombatTarget('p1'),i=>{
    const chosen=Boolean(i%2);
    check((combatSelectedTargetId==='p1')===chosen,'wrong target');
    check(Boolean(find('.combatant-card.selected[data-combatant-id="p1"]'))===chosen,'stale initiative');
    check(find('.combat-confirm-attack').disabled!==chosen,'stale attack button');
   });
   const svg=map();
   combatTogglePortraitTargetPicker();
   combatChoosePortraitTarget('p1');
   combatRefreshInitiativeSidebar();
   const preserved=svg===map();
   check(!combatMobileTargetPickerOpen&&combatSelectedTargetId==='p1','portrait picker');
   const old=map();
   combatants[1].visible_to_players=false;
   selectCombatTarget('p1');
   check(map()!==old&&!combatSelectedTargetId&&find('.combat-confirm-attack').disabled,'lost target must redraw');
   combatants[1].visible_to_players=true;
   combatActions=[];
   activeCombat.active_actor_id='p2';
   const actor=combatants[2];
   Object.assign(actor,{movement_max:16,movement_remaining:16});
   renderMeasuredCombat();
   combatMovementButton(null,'p2');
   const road=measure(i=>check(combatSetMovementPreview(2,7+i%2),'unreachable'),i=>{
    const r=7+i%2;
    check(find('.combat-hex.move-preview')?.dataset.r===String(r),'missing preview');
    check(find('.yellow-brick-road-line')?.getAttribute('points').split(' ').length===r-5,'wrong path');
    check(!find('.combat-confirm-movement').disabled&&
     find('.combat-row-move.active').title.startsWith('Lås'),'stale movement controls');
   });
   const read=()=>[find('#combatActionPanel').innerHTML,find('.yellow-brick-road-line')?.getAttribute('points'),
     find('.combat-row-move.active').title,find('.combat-row-move.active').getAttribute('aria-label')];
   const before=JSON.stringify(read());
   renderMeasuredCombat();
   check(JSON.stringify(read())===before,'preview differs from a full render');
   Object.assign(combatants[6],{q:2,r:8});
   check(!combatSetMovementPreview(2,8)&&!combatMovementHexPath(actor,2,8),'occupied destination accepted');
   return {cells,target,road,preserved};
  });
 }finally{await page.close();}
}
try{
 const baseline=process.argv[2]&&await probe(process.argv[2]);
 const current=await probe('features/combat/runtime.js');
 console.log(JSON.stringify({baseline,current}));
 assert.equal(current.cells,1255);
 assert.equal(current.target.replaced,0);
 assert.equal(current.road.replaced,0);
 assert.ok(current.preserved);
}finally{await browser.close();}
