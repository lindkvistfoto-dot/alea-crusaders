import {afterEach,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {filmSurface,buildSurfaces} from '../features/map/prometheus/ally-surface.js';

afterEach(()=>vi.unstubAllGlobals());
function assets(){
  vi.stubGlobal('fetch',vi.fn(async url=>new Response(readFileSync(url))));
}

it('rounds curved silhouettes, shares edge midpoints and leaves flat geometry intact',()=>{
  const rig={info:{count:4},attributes:[
    new Int16Array([-120,0,0,120,0,0,0,240,0,0,-240,0]),
    new Int8Array([-25,0,124,25,0,124,0,0,127,0,0,127]),
    new Uint8Array(12).fill(127),
    new Uint8Array([0,2,0,0,1,2,0,0,0,0,0,0,0,0,0,0]),
    new Uint8Array([170,85,0,0,170,85,0,0,255,0,0,0,255,0,0,0])
  ]};
  const faces=[0,1,2,1,0,3],linear=Float32Array.from({length:256},(_,i)=>i/255);
  const surface=filmSurface(rig,faces,linear,true),p=surface.positions;
  expect(p.length).toBe(15);
  expect([...p.slice(12,14)]).toEqual([0,0]);
  expect(p[14]).toBeGreaterThan(.0008);
  expect(p[14]).toBeLessThan(.0015);
  expect(surface.indices.length).toBe(12);
  expect([...surface.indices].filter(i=>i===4)).toHaveLength(4);
  expect([...surface.joints.slice(16,19)].sort()).toEqual([0,1,2]);
  for(const w of surface.weights.slice(16,19))expect(w).toBeCloseTo(1/3);
  rig.attributes[1][0]=rig.attributes[1][3]=0;
  expect([...filmSurface(rig,faces,linear,true).indices]).toEqual(faces);
});

it.each([['lyra',160759,['body/skin','body/hair','body/eyes','body/gold','body/cloth','body/oak','body/gem','body/leather']],
         ['evalin',203997,['body/feather','body/eyes','body/bone','body/cloth','body/leather','spear/iron','spear/brass','spear/oak']]])(
  'builds distinct Film surfaces on %s and keeps one posed skeleton',async(key,count,names)=>{
    assets();
    const actor=await createAlly(key,new AbortController().signal,{shadows:'ultra'});
    const meshes=actor.node.children.filter(c=>c.skeleton);
    expect(meshes.map(m=>m.label).sort()).toEqual(names.sort());
    expect(new Set(meshes.map(m=>m.skeleton)).size).toBe(1);
    expect(meshes.reduce((n,m)=>n+m.geometry.indices.length/3,0)).toBe(count);
    for(const {geometry} of meshes){
      expect(geometry.indices.every(i=>i<geometry.vertexCount)).toBe(true);
      expect(geometry.positions.every(Number.isFinite)).toBe(true);
      expect(geometry.normals.every(Number.isFinite)).toBe(true);
      const w=geometry.attributes.aWeights.buffer.data;
      expect(w.every((x,i)=>i%4!==0||Math.abs(x+w[i+1]+w[i+2]+w[i+3]-1)<.00001)).toBe(true);
    }
    if(key==='evalin'){
      for(const [u,visible] of [[.21,true],[.23,false],[.95,true]]){
        actor.pose({clip:42,u,t:0,armed:true,mirror:true});
        expect(meshes.every(m=>m.visible===(visible||m.label.startsWith('body/')))).toBe(true);
      }
    }else{
      const marker={};
      actor.pose({clip:'fire',charge:.7,t:2.55,angle:Math.PI},marker);
      expect(marker.palm.every(Number.isFinite)).toBe(true);
    }
    actor.destroy();expect(meshes.every(m=>m.destroyed)).toBe(true);
  },30000);

it('transfers bind data once and cancels outstanding geometry preparation on scene disposal',async()=>{
  assets();
  const controller=new AbortController(),terminate=vi.fn();
  let first=true;
  vi.stubGlobal('Worker',class{
    terminate=terminate;
    postMessage(data,transfer){
      const {key,rig,film}=structuredClone(data,{transfer});
      if(!first){controller.abort();return;}
      first=false;
      this.onmessage({data:buildSurfaces(key,rig,film)});
    }
  });
  const actor=await createAlly('lyra',controller.signal,{shadows:'high'});
  const marker={};
  actor.pose({clip:'strike',t:.78},marker);
  expect(marker.palm.every(Number.isFinite)).toBe(true);
  actor.destroy();
  await expect(createAlly('evalin',controller.signal,{shadows:'ultra'})).rejects.toMatchObject({name:'AbortError'});
  expect(terminate).toHaveBeenCalledTimes(2);
},30000);
