// Run with node scripts/prometheus/96/pose-bench.mjs on both revisions.
// CPU pose work only. This does not measure rendered FPS or GPU completion.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {Container3D} from '@pixi/3d';
import {createServer} from 'vite';
import {center,poses,radius} from '../../../dev-tests/prometheus-89/trial.js';
import {presets} from '../../../features/map/prometheus/quality.js';

const root=new URL('../../../',import.meta.url);
const assets=new URL('features/map/prometheus/',root);
// Count each shared vertex or index buffer once, including equipment.
// Textures, morph targets and backend-specific allocations are separate.
function geometryBytes(root){
  const buffers=new Set();
  function visit({geometry,children}){
    if(geometry){
      for(const {buffer} of Object.values(geometry.attributes))buffers.add(buffer);
      if(geometry.indexBuffer)buffers.add(geometry.indexBuffer);
    }
    for(const child of children||[])visit(child);
  }
  visit(root);
  return [...buffers].reduce((sum,buffer)=>sum+buffer.data.byteLength,0);
}
// Resolve the same JSON and shader imports as the client, without a port.
const vite=await createServer({root:fileURLToPath(root),configFile:false,
  server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true}});
const originalFetch=globalThis.fetch,controller=new AbortController();
let cast;
try{
  const {sceneModels}=await vite.ssrLoadModule('/features/map/prometheus/pixi-scene.js');
  globalThis.fetch=async url=>{
    const file=typeof url==='string'?new URL(url.replace(/^\//,''),root):url;
    assert.ok(file.href.startsWith(assets.href)&&file.pathname.endsWith('.bin'));
    return new Response(await readFile(file));
  };
  const view={root:new Container3D()};
  cast=sceneModels(view,controller.signal,presets.max3d.pixi);
  const rect={cx:center[0],cy:center[1],r:radius,cam:{mode:'fight'}};
  const frames=Array.from({length:3600},(_,i)=>poses(i*1000/60));
  const deadline=performance.now()+120000;
  while(cast.update(frames[0],rect).length!==8){
    assert.ok(performance.now()<deadline,'Incomplete MAX cast');
    await delay(50);
  }
  const sample={drawn:0,triangles:0};
  cast.update(frames[0],rect,sample);
  assert.equal(sample.drawn,8);
  const lyra=JSON.parse(await readFile(new URL('lyra-max/manifest.json',assets),'utf8'));
  assert.equal(sample.triangles,10957810-160759+lyra.total);
  console.log({scope:'Cast vertex and index buffers',bytes:geometryBytes(view.root)});

  for(let i=0;i<600;i++)cast.update(frames[i],rect);
  const ms=frames.map(items=>{
    const start=performance.now();
    const ready=cast.update(items,rect);
    const elapsed=performance.now()-start;
    assert.equal(ready.length,8);
    return elapsed;
  }).sort((a,b)=>a-b);
  const percentile=p=>Number(ms[Math.ceil(p*ms.length)-1].toFixed(4));
  console.log({scope:'CPU sceneModels.update',...sample,steps:ms.length,
    medianMs:percentile(.5),p95Ms:percentile(.95)});
}finally{
  globalThis.fetch=originalFetch;
  controller.abort();
  cast?.destroy();
  await vite.close();
}
