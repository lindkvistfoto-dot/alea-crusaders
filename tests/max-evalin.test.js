import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {presets} from '../features/map/prometheus/quality.js';
import {unpackMaxSurface} from '../features/map/prometheus/max-mesh.js';
import manifest from '../features/map/prometheus/evalin-max/manifest.json';

const profile=presets.max3d.pixi;
const body=actor=>actor.node.children.filter(m=>m.label?.startsWith('body/'));
const spear=actor=>actor.node.children.filter(m=>m.label?.startsWith('spear/'));
const triangles=parts=>parts.reduce((sum,m)=>sum+m.geometry.indices.length/3,0);
afterEach(()=>vi.unstubAllGlobals());

it('checks Evalin joint indices against her 68 joints, independently of Astrid and Lyra',()=>{
  // One triangle in A94M byte planes, with full weight on the last joint.
  const header=new TextEncoder().encode(JSON.stringify([[['feather',.6,0],3,3,3,[]]]));
  const joints=8+header.length+3*(12+6+3);
  const bytes=new Uint8Array(joints+3*(4+8)+3);
  bytes.set([65,57,52,77]);
  new DataView(bytes.buffer).setUint32(4,header.length,true);
  bytes.set(header,8);
  bytes.fill(67,joints,joints+3);
  bytes.fill(255,joints+12,joints+18);
  bytes.set([0,2,2],bytes.length-3);
  expect(unpackMaxSurface(bytes.buffer,'evalin')[0][1].joints[0]).toBe(67);
  bytes[joints]=68;
  expect(()=>unpackMaxSurface(bytes.buffer,'evalin')).toThrow(/Evalin MAX/);
  for(const name of ['astrid','lyra'])expect(unpackMaxSurface(bytes.buffer,name)[0][1].joints[0]).toBe(68);
});

it('does not publish a missing or aborted Evalin MAX asset to the other camera',async()=>{
  const shared={},controller=new AbortController();
  vi.stubGlobal('fetch',async url=>typeof url==='string'?
    new Response(null,{status:404}):new Response(readFileSync(url)));
  const load=()=>createAlly('evalin',controller.signal,profile,shared);
  await expect(load()).rejects.toThrow(/Evalin MAX/);
  controller.abort();
  await expect(load()).rejects.toMatchObject({name:'AbortError'});
  expect(shared.evalin).toBeUndefined();
});

it('keeps Evalin MAX geometry shared and camera poses, hit masks and spear release independent',async()=>{
  const shared={},signal=new AbortController().signal,reads=[];
  let total=0;
  vi.stubGlobal('fetch',async url=>{
    if(typeof url!=='string')return new Response(readFileSync(url));
    const bytes=readFileSync(new URL('..'+url,import.meta.url));
    const hash=createHash('sha256').update(bytes).digest('hex').slice(0,16);
    expect(url.endsWith('-'+hash+'.bin')).toBe(true);
    reads.push(url.split('/').pop());
    total+=bytes.length;
    return new Response(bytes);
  });
  let film,board,lens;
  try{
    for(const mode of ['base3d','high3d','real3d']){
      const lower=await createAlly('evalin',signal,presets[mode].pixi,shared);
      try{expect(triangles(lower.node.children)).toBe(75913);}
      finally{lower.destroy();}
    }
    film=await createAlly('evalin',signal,presets.film3d.pixi,shared);
    expect(triangles(body(film))).toBe(201417);
    expect(reads).toEqual([]);
    expect(shared.evalin).toBeUndefined();
    [board,lens]=await Promise.all([
      createAlly('evalin',signal,profile,shared),
      createAlly('evalin',new AbortController().signal,{...profile,camera2:true},shared)
    ]);
    expect(reads.sort()).toEqual([...manifest.batches.flat()].sort());
    expect(total).toBe(manifest.bytes);
    expect(shared.evalin).toBeDefined();
    const main=body(board),zoom=body(lens),zones=new Set(),counts={};
    expect(triangles(main)).toBe(manifest.total);
    expect(zoom.map(m=>m.label)).toEqual(main.map(m=>m.label));
    for(const [i,m] of zoom.entries()){
      const name=m.label.slice(5);
      counts[name]=(counts[name]||0)+m.geometry.indices.length/3;
      const a=m.geometry.attributes,b=main[i].geometry.attributes;
      expect(m.skeleton===main[i].skeleton).toBe(false);
      expect(m.material===main[i].material).toBe(false);
      expect(a.aPosition.buffer===b.aPosition.buffer).toBe(false);
      expect(a.aPosition.buffer.data===b.aPosition.buffer.data).toBe(true);
      expect(b.aColor1).toBeUndefined();
      if(name==='cornea')continue;
      const mask=a.aColor1.buffer.data;
      expect(mask.length).toBe(m.geometry.vertexCount*4);
      for(let k=0;k<mask.length;k+=4)zones.add(mask[k]);
      if(name==='eyes'||name==='beak')expect(mask[0]).toBe(1);
    }
    expect(counts).toEqual(manifest.triangles);
    for(const name of ['feather','eyes','beak'])expect(counts[name]).toBeGreaterThan(0);
    expect([...zones].sort()).toEqual([1,2,3,4,5,6,7]);
    lens.pulse.update({model:'evalin',shown:true,cameraZone:'right_arm',data:{mirror:true},cameraGlow:.6});
    expect(zoom.find(m=>m.label==='body/feather').material.data.part92).toBe(4);
    for(const actor of [film,board,lens]){
      expect(triangles(spear(actor))).toBe(2580);
      for(const m of spear(actor)){
        expect(m.geometry.attributes.aColor1).toBeUndefined();
        expect(m.skeleton===body(actor)[0].skeleton).toBe(true);
      }
    }
    const palette=actor=>body(actor)[0].skeleton.inverseBindMatrices;
    const hand=actor=>body(actor).find(m=>m.label==='body/grip');
    expect(hand(board).geometry.morphTargetCount).toBe(1);
    expect(hand(lens).weights[0]).toBe(0);
    const idle=palette(lens).slice();
    let flightX;
    for(const mirror of [false,true]){
      for(const [clip,u,armed,show] of [[0,0,false,false],[0,0,true,true],[1,0,true,true],[42,.12,false,true],
        [42,.22,true,false],[42,.90,true,false],[42,.91,true,true],[42,.91,false,false]]){
        const frame={clip,u,armed,mirror,t:1.75+u};
        if(clip===0&&armed)frame.gait={phase:.27,stride:.6,weight:1};
        for(const actor of [film,board]){
          actor.pose(frame);
          for(const m of spear(actor))expect(m.visible).toBe(show);
        }
        expect(palette(board).every(Number.isFinite)).toBe(true);
        if(clip===1)expect(hand(board).weights[0]).toBe(1);
        if(clip===42&&u>=.01&&u<=.8)expect(hand(board).weights[0]).toBe(0);
        expect(hand(lens).weights[0]).toBe(0);
        expect(palette(board)).toEqual(palette(film));
        if(clip===42&&u===.12){
          const x=palette(board)[16*60+12]; // Spear joint during free flight.
          if(mirror)expect(x).toBeCloseTo(-flightX,6);
          else{flightX=x;expect(Math.abs(x)).toBeGreaterThan(.001);}
          expect(spear(lens).every(m=>!m.visible)).toBe(true);
        }
      }
    }
    expect(palette(lens)).toEqual(idle);
  }finally{lens?.destroy();board?.destroy();film?.destroy();}
},120000);

it('separates cancellation of parallel cold loads for the board and camera 2',async()=>{
  const {allySurfaces}=await import('../features/map/prometheus/max-stream.js');
  const spec={batches:[manifest.batches.find(files=>files[0].startsWith('eyes-'))]},shared={};
  const source=new AbortController(),lens=new AbortController(),spare=new AbortController();
  const slow=vi.fn((url,{signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  }));
  const read=vi.fn(async url=>new Response(readFileSync(new URL('..'+url,import.meta.url))));
  const loading=allySurfaces('evalin',spec,source.signal,shared,slow);
  const closeup=allySurfaces('evalin',spec,lens.signal,shared,read);
  const dropped=allySurfaces('evalin',spec,spare.signal,shared,read);
  spare.abort();
  await expect(dropped).rejects.toMatchObject({name:'AbortError'});
  expect(read).not.toHaveBeenCalled();
  expect(shared.evalin).toBeUndefined();
  source.abort();
  await expect(loading).rejects.toMatchObject({name:'AbortError'});
  const data=await closeup;
  expect(read).toHaveBeenCalledTimes(spec.batches[0].length);
  expect(shared.evalin===data).toBe(true);
  expect(data[0].name).toBe('eyes');
},15000);
