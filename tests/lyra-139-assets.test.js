import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {Container3D} from '@pixi/3d';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {presets} from '../features/map/prometheus/quality.js';
import {assets} from '../features/map/prometheus/lyra-139/load.js';
import lookup from '../features/map/prometheus/lyra-139/lookup.json';

const local=url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url));
afterEach(()=>vi.unstubAllGlobals());

function camera(mode,camera2,shared){
  const root=new Container3D(),ctrl=new AbortController();
  const scene=battleModels({root},ctrl.signal,{...presets[mode].pixi,camera2},undefined,shared);
  return {
    draw(data={},options={}){
      const actor={id:'lyra',model:'lyra',x:0,y:0,angle:0,life:{time:1.5},
        data:{clip:'idle',t:1.5,...data},...options};
      const sample={triangles:0,drawn:0};
      if(scene.update([actor],{cx:0,cy:0,r:1,timeOfDay:'morning'},sample).length){
        return {actor,sample};
      }
    },
    meshes:()=>root.children[0].children.filter(m=>m.label?.startsWith('131/')),
    mesh:name=>root.children[0].children.find(m=>m.label==='131/'+name),
    close(){ctrl.abort();scene.destroy();}
  };
}

// A hair ribbon can reference only a prefix of a shared index pattern.
// The staff belongs to the combat rig and is not included in the 131 export.
const triangles=g=>g.originalTriangles??g.indices.length/3;
it.each([
  ['real3d',2512948,26436,195000],
  ['max3d',11371488,42637,399488]
])('loads the complete %s model in both views with private pose, material and texture lifetimes',
  async(mode,total,fibres,faceCount)=>{
    const seen=[],shared={};
    vi.stubGlobal('fetch',async url=>{
      if(typeof url==='string')seen.push(url.split('/').pop());
      return local(url);
    });
    const map=camera(mode,false,shared),lens=camera(mode,true,shared);
    try{
      // Start both decoders on the first frame to exercise in-flight sharing.
      // The timeout covers loading two full models on a CPU-only CI worker.
      await vi.waitUntil(()=>[map.draw(),lens.draw()].every(Boolean),{timeout:120000});
      for(const view of [map,lens]){
        const body=view.meshes().filter(m=>!m.label.startsWith('131/staff/'));
        expect(body.reduce((n,m)=>n+triangles(m.geometry),0)).toBe(total);
        expect(body.reduce((n,m)=>n+(m.geometry.hairData?.count||0),0)).toBe(fibres);
        expect(triangles(view.mesh('face').geometry)).toBe(faceCount);
        const rod=view.meshes().filter(m=>m.label.startsWith('131/staff/'));
        expect(rod.map(m=>m.label).sort()).toEqual(['131/staff/gem','131/staff/gold','131/staff/oak']);
        expect(rod.every(m=>m.material.extraBits.length>0&&m.visible)).toBe(true);
        const staff=rod.reduce((n,m)=>n+triangles(m.geometry),0);
        expect(staff).toBeGreaterThan(0);
        expect(view.draw().sample).toMatchObject({drawn:1,triangles:total+staff});
      }
      for(const name of lookup.outer.blocks)expect(seen.filter(x=>x===name)).toHaveLength(1);
      const a=map.mesh('face').material,b=lens.mesh('face').material;
      expect(a===b).toBe(false);
      for(const key of ['skinMap','poseMap','agxMap']){
        expect(a.textures[key].source===b.textures[key].source).toBe(false);
      }
      const pose=a.textures.poseMap.source.resource;
      const idle=pose.slice();
      const walk=map.draw({gait:{phase:.25,weight:1,stride:.6}}).actor;
      expect(walk.marker.hand.every(Number.isFinite)).toBe(true);
      expect(pose).not.toEqual(idle);
      expect(b.textures.poseMap.source.resource).toEqual(idle);
      const wound=lens.draw({},{cameraZone:'head',cameraGlow:.6,wound:true}).actor;
      expect(wound.contact.zone).toBe('head');
      expect(b.data.pulse92).toBeCloseTo(.6);
      expect(a.data.pulse92||0).toBe(0);
      const casting=map.draw({preparation:{kind:'orb',age:1.5}}).actor;
      expect(casting.marker.preparation.every(Number.isFinite)).toBe(true);
      expect(a.data.flame).toBeGreaterThan(0);
      expect(a.data.sunX).toBeCloseTo(Math.sin(24*Math.PI/180),5);
      expect(a.data.sunZ).toBeCloseTo(Math.cos(24*Math.PI/180),5);
      expect(map.meshes().filter(m=>m.label.startsWith('131/staff/')).every(m=>!m.visible)).toBe(true);
      const lensPose=b.textures.poseMap;
      lens.close();
      expect(lensPose.destroyed).toBe(true);
      expect(a.textures.poseMap.destroyed).toBe(false);
      map.draw();
      expect(map.meshes().filter(m=>m.label.startsWith('131/staff/')).every(m=>m.visible)).toBe(true);
      expect(a.data.flame).toBe(0);
      expect(pose).toEqual(idle);
    }finally{
      lens.close();map.close();
    }
  },150000);

it('retries an interrupted shared load for the remaining view without publishing a partial clip',async()=>{
  const shared={},first=new AbortController(),second=new AbortController();
  const read=vi.fn().mockImplementationOnce((_,{signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
  })).mockImplementation(async url=>local(url));
  vi.stubGlobal('fetch',read);
  const a=assets(shared,first.signal).motion();
  const b=assets(shared,second.signal).motion();
  first.abort();
  await expect(a).rejects.toMatchObject({name:'AbortError'});
  const clip=await b;
  expect(clip.length).toBe(241*462);
  expect(clip.every(Number.isFinite)).toBe(true);
  expect(read).toHaveBeenCalledTimes(2);
  expect((await assets(shared,second.signal).motion()).buffer===clip.buffer).toBe(true);
  second.abort();
  await expect(assets(shared,second.signal).motion()).rejects.toMatchObject({name:'AbortError'});
});
