import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {models} from '../src/features/dice/max/models.js';
import {hull,landing} from '../src/features/dice/max/physics.js';
import {pack} from '../src/features/dice/max/scene.js';

it('keeps vault scale and makes ordinary throws smaller',()=>{
  const t=[{sides:20}];
  expect(pack(t)[0].r).toBeLessThan(.22);
  expect(pack(t,true)[0].r).toBe(.865);
  expect(pack([{sides:100}],true)[0].r).toBeGreaterThan(.45);
});

it('derives collision hulls from the actual MAX face planes',()=>{
  const counts={3:8,4:4,6:8,8:6,10:12,12:20,20:12,100:12};
  for(const [sides,parts] of Object.entries(models)){
    for(const [,faces] of parts)expect(hull(faces),sides).toHaveLength(counts[sides]);
  }
});

it('runs the actual Ammo simulation repeatedly and parks readable results in the tray',async()=>{
  const path='node_modules/three/examples/js/libs/ammo.wasm.';
  const ctx={console,WebAssembly,performance,setTimeout,clearTimeout,importScripts(){},
    location:{href:'https://example.test/worker.js'}};
  ctx.self=ctx;
  runInNewContext("let seed=124; Math.random=()=>((seed= Math.imul(1664525,seed)+1013904223 >>> 0) / 4294967296)",ctx);
  runInNewContext(readFileSync(path+'js','utf8'),ctx);
  const A=await ctx.Ammo({wasmBinary:readFileSync(path+'wasm')});
  runInNewContext(readFileSync('src/features/dice/max/tray.worker.js','utf8'),ctx);
  for(const sides of [[20],[4,6,8,10,12,20,100],[100,100],[3]]){
    const places=pack(sides.map(sides=>({sides})));
    const specs=sides.flatMap(s=>models[s].map(([,faces])=>({sides:s,points:hull(faces)})));
    const tracks=ctx.simulate(A,specs.map((d,i)=>({...d,...places[i],radius:places[i].r})));
    expect(tracks.every(Number.isFinite)).toBe(true);
    expect(tracks[2]).toBeGreaterThan(3);
    expect(tracks.at(-5)).toBeLessThan(1.5);
    expect(Math.hypot(tracks[0]-tracks[70*specs.length],tracks[1]-tracks[70*specs.length+1])).toBeGreaterThan(.05);
    const final=landing(specs,places,tracks);
    for(const [i,{x,y,r}] of final.entries()){
      expect(Math.max(Math.abs(x),Math.abs(y))+r).toBeLessThan(1);
      for(const p of final.slice(0,i))expect(Math.hypot(x-p.x,y-p.y)).toBeGreaterThan(2*r);
    }
    if(sides.at(-1)===100){
      expect(final.at(-1).y).toBe(final.at(-2).y);
      expect(final.at(-1).x).toBeGreaterThan(final.at(-2).x);
    }
  }
});
