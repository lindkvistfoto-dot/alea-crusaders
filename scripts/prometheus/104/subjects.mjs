// Node 24, run from the repository root. Optionally supply a prior
// pixi-scene.js to isolate the factory change against today's same rigs.
// Measures model readiness and CPU-side scene assembly, never FPS or GPU time.
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {setImmediate as tick} from 'node:timers/promises';
import {Container3D} from '@pixi/3d';
import {presets} from '../../../features/map/prometheus/quality.js';

const scene=new URL('../../../features/map/prometheus/pixi-scene.js',import.meta.url);
const baseline=process.argv[2];
registerHooks({
  load(url,context,next){
    // Resolve the previous factory against the same asset and module paths.
    if(url===scene.href+'?baseline')return {format:'module',shortCircuit:true,source:readFileSync(baseline,'utf8')};
    if(url.endsWith('?raw'))return {format:'module',shortCircuit:true,
      source:'export default '+JSON.stringify(readFileSync(new URL(url),'utf8'))};
    return next(url,context);
  }
});
const {center,poses,radius}=await import('../../../dev-tests/prometheus-89/trial.js');

async function measure(url){
  const {sceneModels}=await import(url);
  const root=new Container3D(),control=new AbortController();
  const cast=sceneModels({root},control.signal,presets.real3d.pixi);
  const rect={cx:center[0],cy:center[1],r:radius,cam:{mode:'duel'}};
  const seen=new WeakSet(),turns=[4,0,2,6];
  const stats={transitions:0,incompleteFirstDraws:0,newRigNodes:0,assetReads:0,assetBytes:0};
  const original=globalThis.fetch;
  let start;
  globalThis.fetch=async url=>{
    const bytes=readFileSync(url);
    if(start!==undefined){
      stats.assetReads++;
      stats.assetBytes+=bytes.length;
    }
    return new Response(bytes);
  };
  try{
    // One warm-up rotation, then three measured rotations of four turns.
    for(let i=0;i<16;i++){
      const index=turns[i%4],pair=poses(i*100).slice(index,index+2);
      if(i===4)start=performance.now();
      for(const items of [pair.slice(0,1),pair,pair.slice(1)]){
        const deadline=performance.now()+30000;
        let ready=cast.update(items,rect);
        if(start!==undefined){
          stats.transitions++;
          if(ready.length!==items.length)stats.incompleteFirstDraws++;
        }
        while(ready.length!==items.length){
          if(performance.now()>deadline)throw Error('Timed out waiting for '+items.map(p=>p.model));
          await tick();
          ready=cast.update(items,rect);
        }
        for(const node of root.children)if(!seen.has(node)){
          if(start!==undefined)stats.newRigNodes++;
          seen.add(node);
        }
      }
    }
    return {...stats,elapsedMs:Math.round(performance.now()-start)};
  }finally{
    globalThis.fetch=original;
    control.abort();
    cast.destroy();
  }
}
if(baseline)console.log('Baseline',await measure(scene.href+'?baseline'));
console.log('Current',await measure(scene.href));
