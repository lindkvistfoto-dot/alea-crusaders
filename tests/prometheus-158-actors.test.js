import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D,RenderPassBit} from '@pixi/3d';
import {boardProfile} from '../features/map/prometheus/quality.js';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {overviewMesh} from '../features/map/prometheus/actor-reduce.js';
import {boardDetail,lensDetail} from '../features/map/prometheus/actor-overview.js';

afterEach(()=>vi.unstubAllGlobals());

it.each([['lyra',false],['evalin',false],['lyra',true],['evalin',true]])(
  'uses render pixels on %s Film (Camera 2 extra %s) and restores every original buffer on a cut',
  async(model,camera2)=>{
    const profile={...boardProfile('film3d'),camera2};
    const root=new Container3D(),ctrl=new AbortController();
    vi.stubGlobal('fetch',async url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url)));
    const cast=battleModels({root},ctrl.signal,profile,undefined,{});
    const p={id:'a',model,x:0,y:camera2?-3:0,r:1,angle:0,background:camera2,
      data:{clip:model==='lyra'?'idle':0,t:1,armed:true,mirror:false}};
    const guard={id:'b',model:'guard',x:0,y:0,r:1,angle:0};
    const actors=camera2?[guard,p]:[p];
    const rect={cx:0,cy:0,r:1,h:1888,w:1888,principals:camera2?1:0};
    const cam=camera2?
      {mode:'duel',face:false,near:true,ortho:false,s:.12,c:.99277,mid:.975,D:4.1,F:890,tx:0,tz:1,ch:1888}:
      {mode:'map',ortho:true,k:1254/15,ch:1254};
    function draw(delta={}){
      const sample={drawn:0,triangles:0};
      cast.update(actors,{...rect,cam,...delta},sample);
      return camera2?sample.backgroundTriangles:sample.triangles;
    }
    const cut=camera2?{backdrop:{inspect:true}}:{cam:{...cam,k:300*cam.ch/rect.h}};
    try{
      await vi.waitUntil(()=>draw(cut)>0,{timeout:60000});
      const full=draw(cut),node=root.children.at(-1),original=new Map();
      function visit(n){
        if(n.geometry)original.set(n,n.geometry);
        for(const child of n.children||[])visit(child);
      }
      visit(node);
      const reference=(camera2?lensDetail:boardDetail)(node,model,{...profile,reference158:true},ctrl.signal);
      expect(reference).toBeUndefined();
      const done=Promise.withResolvers();
      vi.stubGlobal('Worker',class {
        postMessage(job,transfer=[]){
          const copy=structuredClone(job,{transfer});
          queueMicrotask(()=>this.onmessage({data:overviewMesh(copy)}));
        }
        terminate(){done.resolve();}
      });
      expect(draw()).toBe(full);
      expect(cast.update.pending158()).toBe(true);
      await done.promise;
      expect(cast.update.pending158()).toBe(false);
      const reduced=draw();
      expect(reduced).toBeLessThan(full*(model==='lyra' ? .6 : .95));
      for(const [mesh,g] of original){
        if(g.morphTargetCount||/\/(face|eyes|glass|beak|eyelids|featherCheek|grip)$|^(spear|131\/staff)\//.test(mesh.label)){
          expect(mesh.geometry).toBe(g);
        }
        expect(mesh.geometry.attributes.aPosition.buffer).toBe(g.attributes.aPosition.buffer);
      }
      const proxy=node.children.find(m=>m.label==='shadow/evalin');
      if(model==='evalin'&&!camera2){
        expect(proxy.renderPassMask).toBe(RenderPassBit.SHADOW);
        const shadows=()=>node.children.reduce((total,m)=>total+
          (m.visible&&m.renderPassMask&RenderPassBit.SHADOW?m.geometry.indices.length/3:0),0);
        expect(shadows()).toBe(74561+2580);
        p.data.armed=false;
        expect(draw()).toBe(reduced-2580);
        expect(shadows()).toBe(74561);
        p.data.armed=true;
        expect(draw(cut)).toBe(full);
        expect(proxy.renderPassMask).toBe(0);
        expect(shadows()).toBe(full);
      }else expect(proxy).toBeUndefined();
      p.data.t+=.2;
      expect(draw()).toBe(reduced);
      expect(draw(cut)).toBe(full);
      for(const [mesh,g] of original)expect(mesh.geometry).toBe(g);
      expect(draw()).toBe(reduced);
      if(camera2){
        expect(draw({cam:{...cam,focus:p.id}})).toBe(full);
        expect(draw()).toBe(reduced);
        p.background=false;
        expect(draw()).toBeUndefined();
        for(const [mesh,g] of original)expect(mesh.geometry).toBe(g);
      }
    }finally{
      ctrl.abort();cast.destroy();
    }
  },90000);
