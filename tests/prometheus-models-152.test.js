import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D,RenderPassBit} from '@pixi/3d';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import levels from '../features/map/prometheus/evalin-136b/manifest.json';
import max from '../features/map/prometheus/evalin-max/manifest.json';

afterEach(()=>vi.unstubAllGlobals());

const read=url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url));
const duck=(x,role='principal')=>({
  id:'duck-'+x,model:'evalin',x,y:0,r:1,angle:0,
  background:role!=='principal',distant:role==='far',
  data:{clip:0,t:.84,armed:true,mirror:false}
});
function scene(profile){
  const root=new Container3D(),control=new AbortController();
  const view=battleModels({root},control.signal,profile,undefined,{});
  return {
    draw(items){
      const sample={drawn:0,triangles:0};
      const rect={cx:0,cy:0,r:1,w:1888,h:1888,principals:items.filter(p=>!p.background).length};
      const ready=view.update(items,rect,sample);
      return {ready,sample};
    },
    meshes:x=>root.children.find(node=>node.position.x===x)?.children,
    close(){control.abort();view.destroy();}
  };
}
const count=(meshes,pass=RenderPassBit.OPAQUE)=>meshes.reduce((sum,m)=>
  sum+(m.visible&&(m.renderPassMask&pass)?m.geometry.indices.length/3:0),0);

it.each([
  ['max3d',max,levels.real,1979404],
  ['real3d',levels.real,levels.bas,217501]
])('uses the tactical %s body, retaining face, grip, rig and separate spear shadow',async(mode,face,body,total)=>{
  const files=[];
  vi.stubGlobal('fetch',async url=>{
    if(typeof url==='string')files.push(url.split('/').pop());
    return read(url);
  });
  const view=scene(boardProfile(mode)),p=duck(0);
  try{
    await vi.waitUntil(()=>view.draw([p]).ready.length===1,{timeout:60000});
    const meshes=view.meshes(0),part=name=>meshes.filter(m=>m.label==='body/'+name);
    const close=['beak','eyes','eyelids','grip','scales'];
    const expectedFiles=[];
    for(const name of Object.keys(max.triangles)){
      const source=close.includes(name)?face:body;
      expect(count(part(name))).toBe(source.triangles[name]);
      expectedFiles.push(...source.batches.find(batch=>batch[0].includes(name+'-')));
    }
    expect(files.sort()).toEqual(expectedFiles.sort());
    expect(count(part('featherCoverts'))).toBe(11760);
    expect(view.draw([p]).sample.triangles).toBe(total);
    expect(count(meshes)).toBe(total);
    expect(count(meshes,RenderPassBit.SHADOW)).toBe(77141);
    const rig=part('grip')[0].skeleton;
    expect(meshes.every(m=>m.skeleton===rig)).toBe(true);
    const rest=rig.inverseBindMatrices.slice();
    p.data={...p.data,clip:42,u:.34,mirror:true};
    expect(view.draw([p]).sample.triangles).toBe(total-2580);
    expect(count(meshes,RenderPassBit.SHADOW)).toBe(74561);
    expect(rig.inverseBindMatrices.every(Number.isFinite)).toBe(true);
    expect(rig.inverseBindMatrices.some((v,i)=>v!==rest[i])).toBe(true);
    expect(Number.isFinite(part('grip')[0].weights[0])).toBe(true);
  }finally{view.close();}
},90000);

it('keeps both MAX subjects at full detail when a supporting model changes role during and after loading',async()=>{
  const gate=Promise.withResolvers();
  let waiting=false;
  vi.stubGlobal('fetch',async url=>{
    if(typeof url==='string'&&url.includes('/real-beak-')){
      waiting=true;
      await gate.promise;
    }
    return read(url);
  });
  const view=scene({...presets.max3d.pixi,camera2:true});
  try{
    // Same underlying rig in each slot exposes accidental cross-tier reuse.
    const opening=[duck(0),duck(1,'near')];
    await vi.waitUntil(()=>view.draw(opening).ready.length===1&&waiting,{timeout:90000});
    const pair=[duck(0),duck(1),duck(2,'near'),duck(3,'far')];
    expect(view.draw(pair).ready.map(p=>p.id)).toEqual(['duck-0']);
    await vi.waitUntil(()=>view.draw(pair).ready.length===2,{timeout:30000});
    expect(count(view.meshes(0))).toBe(9717336);
    expect(count(view.meshes(1))).toBe(9717336);
    expect(view.meshes(0)[0].skeleton===view.meshes(1)[0].skeleton).toBe(false);
    gate.resolve();
    await vi.waitUntil(()=>view.draw(pair).ready.length===4,{timeout:30000});
    const verify=async cast=>{
      // Only one detached rig per tier is kept. Two simultaneous swaps
      // may need another async load but no frame may borrow a cheaper rig.
      const expected=[9717336,9717336,656720,158903];
      await vi.waitUntil(()=>{
        const {ready}=view.draw(cast);
        for(const actor of ready)expect(count(view.meshes(actor.x))).toBe(expected[cast.indexOf(actor)]);
        return ready.length===cast.length;
      },{timeout:30000});
      const {sample,ready}=view.draw(cast);
      expect(ready.map(p=>p.id)).toEqual(cast.map(p=>p.id));
      expect(cast.map(p=>count(view.meshes(p.x)))).toEqual(expected);
      expect(sample).toMatchObject({drawn:4,extras:2,triangles:20250295,backgroundTriangles:815623});
      expect(count(view.meshes(cast[2].x),RenderPassBit.SHADOW)).toBeGreaterThan(0);
      expect(count(view.meshes(cast[3].x),RenderPassBit.SHADOW)).toBe(0);
    };
    await verify(pair);
    await verify([duck(3),duck(2),duck(1,'near'),duck(0,'far')]);
    await verify(pair);
  }finally{gate.resolve();view.close();}
},160000);
