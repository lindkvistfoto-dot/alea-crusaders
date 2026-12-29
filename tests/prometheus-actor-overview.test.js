import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D,Geometry3D} from '@pixi/3d';
import {boardProfile} from '../features/map/prometheus/quality.js';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {overviewMesh} from '../features/map/prometheus/actor-reduce.js';
import {boardDetail} from '../features/map/prometheus/actor-overview.js';

afterEach(()=>vi.unstubAllGlobals());

it('keeps every open boundary and never joins coincident, disconnected sheets',()=>{
  const positions=[],indices=[];
  for(const start of [0,16]){
    for(let i=0;i<16;i++){
      positions.push(i%4*.001,Math.floor(i/4)*.001,0);
      if(i%4===3||i>=12)continue;
      const a=i+start;
      indices.push(a,a+1,a+4,a+4,a+1,a+5);
    }
  }
  const compact=overviewMesh({positions:new Float32Array(positions),indices:new Uint16Array(indices),step:.01});
  expect(compact).toBeInstanceOf(Uint16Array);
  expect(compact.length).toBeLessThan(indices.length);
  for(const start of [0,16])for(const i of [0,1,2,3,4,7,8,11,12,13,14,15]){
    expect(compact).toContain(start+i);
  }
  for(let i=0;i<compact.length;i+=3){
    const triangle=compact.slice(i,i+3);
    expect(triangle.every(v=>v<16)||triangle.every(v=>v>=16)).toBe(true);
    expect(new Set(triangle).size).toBe(3);
  }
});

it('preserves both tips, independent winding and the final short segment of every ribbon',()=>{
  const lyra=overviewMesh({count:2,segments:7,len:32,size:372,uint32:false});
  const astrid=overviewMesh({count:2,segments:7,lengths:new Uint16Array([32,36]),size:396,uint32:true});
  expect(Array.from(lyra.slice(0,6))).toEqual([0,1,8,8,1,9]);
  expect(Array.from(astrid.slice(0,6))).toEqual([0,8,1,1,8,9]);
  for(const ribbon of [lyra,astrid]){
    for(const i of [0,1,62,63,64,65])expect(ribbon).toContain(i);
    for(let i=0;i<ribbon.length;i+=6){
      const quad=ribbon.slice(i,i+6);
      expect(quad.every(v=>v<64)||quad.every(v=>v>=64)).toBe(true);
    }
  }
  expect(lyra.at(-1)).toBe(127);
  expect(astrid.at(-1)).toBe(135);
});

it.each([['max3d','astrid'],['max3d','lyra'],['max3d','evalin'],['real3d','lyra']])(
  'reduces distant %s %s draw counts without mutating the shared rig or its full detail view',
  async(mode,model)=>{
    const profile=boardProfile(mode);
    vi.stubGlobal('fetch',async url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url)));
    const root=new Container3D(),ctrl=new AbortController();
    const cast=battleModels({root},ctrl.signal,profile,undefined,{});
    const p={id:'a',model,angle:0,r:1,x:0,y:0,t:0,kind:'miss',kit:'right-dual',life:{time:1},
      data:{clip:model==='lyra'?'idle':0,t:1,armed:true,mirror:false}};
    const rect={cx:0,cy:0,r:1,h:1014,w:1014};
    function draw(cam){
      const sample={drawn:0,triangles:0};
      return {ready:cast.update([p],{...rect,cam},sample).length,triangles:sample.triangles};
    }
    try{
      await vi.waitUntil(()=>draw().ready===1,{timeout:60000});
      const full=draw().triangles;
      const node=root.children[0],original=new Map();
      function capture(n){
        if(n.geometry)original.set(n,n.geometry);
        for(const child of n.children||[])capture(child);
      }
      capture(node);
      let done=Promise.withResolvers();
      vi.stubGlobal('Worker',class {
        postMessage(job,transfer=[]){
          const copy=structuredClone(job,{transfer});
          queueMicrotask(()=>this.onmessage({data:overviewMesh(copy)}));
        }
        terminate(){done.resolve();}
      });
      const far={mode:'low',ch:1014,F:1720,D:20,s:.5736,c:.8192,tx:0,tz:1,mid:.65};
      expect(boardDetail(node,model,{...profile,camera2:true},ctrl.signal)).toBeUndefined();
      expect(draw(far).triangles).toBe(full);
      await done.promise;
      const reduced=draw(far).triangles;
      expect(reduced).toBeLessThan(full*.5);
      const wider={mode:'map',ortho:true,k:102,ch:1014};
      expect(draw(wider).triangles).toBe(reduced);
      for(const [mesh,g] of original){
        expect(g.indices.byteLength).toBeGreaterThan(0);
        if(mesh.geometry!==g){
          expect(mesh.geometry.indexBuffer).not.toBe(g.indexBuffer);
          expect(mesh.geometry.attributes.aPosition.buffer).toBe(g.attributes.aPosition.buffer);
          expect(g.dynamic).toBe(true);
          expect(g.morphTargetCount).toBe(0);
        }
      }
      done=Promise.withResolvers();
      const medium={...wider,k:170};
      expect(draw(medium).triangles).toBe(reduced);
      await done.promise;
      const middle=draw(medium).triangles;
      expect(middle).toBeGreaterThan(reduced);
      expect(middle).toBeLessThan(full);
      expect(draw({...wider,k:190}).triangles).toBe(middle);
      expect(draw({...far,near:true}).triangles).toBe(full);
      expect(draw({...wider,k:190}).triangles).toBe(full);
      for(const [mesh,g] of original)expect(mesh.geometry).toBe(g);
      expect(draw(far).triangles).toBe(reduced);
    }finally{
      ctrl.abort();
      cast.destroy();
    }
  },90000);

it('ignores a late worker result after zoom and releases only the private index buffer',()=>{
  let worker;
  vi.stubGlobal('Worker',class {
    postMessage(job){this.data=overviewMesh(job);}
    terminate(){}
    constructor(){worker=this;}
  });
  const full=new Geometry3D({positions:new Float32Array(2*32*10*3),indices:new Uint16Array(31*6*10),dynamic:true});
  full.hairData={len:32,count:10};
  const node={geometry:full},position={x:0,y:0,z:0};
  const detail=boardDetail(node,'lyra',boardProfile('max3d'),new AbortController().signal);
  const far={h:100,cam:{ortho:true,k:72,ch:100}};
  detail.update(far,position);
  detail.update({...far,cam:{near:true}},position);
  worker.onmessage({data:worker.data});
  expect(node.geometry).toBe(full);
  detail.update(far,position);
  const alternate=node.geometry.indexBuffer;
  expect(alternate).not.toBe(full.indexBuffer);
  detail.destroy();
  expect(node.geometry).toBe(full);
  expect(alternate.destroyed).toBe(true);
  expect(full.attributes.aPosition.buffer.destroyed).toBe(false);
  expect(full.indexBuffer.destroyed).toBe(false);
  full.destroy(true);
});
