// From the repo root, set CHROMIUM_PATH and run node scripts/prometheus/96/target-bench.mjs.
// Optionally pass an earlier runtime.js as the first argument for a side-by-side comparison.
// This measures synchronous HTML/SVG generation and DOM replacement, excluding GPU work.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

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
      const ms=[];
      for(let i=0;i<70;i++){
        const start=performance.now();
        renderMeasuredCombat();
        if(i>=10)ms.push(performance.now()-start);
      }
      ms.sort((a,b)=>a-b);
      const percentile=p=>Number(ms[Math.ceil(p*ms.length)-1].toFixed(2));
      return {...renderMeasuredCombat(),targets:[...combatCurrentAttackTargets().keys()],
        samples:ms.length,medianMs:percentile(.5),p95Ms:percentile(.95),
        over50Ms:ms.filter(value=>value>=50).length,html:document.getElementById('combatBody').innerHTML};
    });
  }finally{await page.close();}
}
try{
  const baseline=process.argv[2]&&await probe(process.argv[2]);
  const current=await probe('features/combat/runtime.js');
  assert.equal(current.grids,1);
  assert.equal(current.targetLists,1);
  assert.deepEqual(current.targets,['p1']);
  if(baseline){
    assert.deepEqual(baseline.targets,current.targets);
    assert.ok(baseline.html===current.html,'Combat markup changed');
  }
  const summary=({html,...counts})=>({...counts,htmlLength:html.length});
  console.log(JSON.stringify({baseline:baseline&&summary(baseline),current:summary(current)}));
}finally{await browser.close();}
