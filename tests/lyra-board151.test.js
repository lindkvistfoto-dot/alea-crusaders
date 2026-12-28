import {readFileSync} from 'node:fs';
import {afterEach,expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {assets,lyraStride} from '../features/map/prometheus/lyra-139/load.js';
import {decodeHair,hairContext,ribbons} from '../features/map/prometheus/lyra-139/hair.js';
import {battleModels} from '../features/map/prometheus/pixi-scene.js';
import {presets} from '../features/map/prometheus/quality.js';

afterEach(()=>vi.unstubAllGlobals());

it('shares Lyra motion between unequal tiers without tying a new lens to the old signal',async()=>{
  const read=vi.fn(async url=>new Response(readFileSync(new URL('..'+url,import.meta.url))));
  vi.stubGlobal('fetch',read);
  const lyraCommon={},lens=new AbortController();
  const board=assets({lyraCommon},new AbortController().signal);
  const portrait=assets({lyraCommon},lens.signal);
  const [a,b]=await Promise.all([board.motion(),portrait.motion()]);
  expect(a.buffer).toBe(b.buffer);
  lens.abort();
  await expect(portrait.motion()).rejects.toMatchObject({name:'AbortError'});
  const next=await assets({lyraCommon},new AbortController().signal).motion();
  expect(next.buffer).toBe(a.buffer);
  expect(read).toHaveBeenCalledOnce();
});

it('reserves the 133 hair profile for the requested MAX board',()=>{
  const stride=boardWidth151=>lyraStride('maxi',{board151:true,boardWidth151});
  expect([1500,1501,1920,1921].map(stride)).toEqual([4,3,3,2]);
  expect(lyraStride('maxi',{})).toBe(1);
  expect(lyraStride('maxi',{camera2:true,board151:true})).toBe(1);
  expect(lyraStride('pixi',{board151:true})).toBe(1);
});

it('keeps short fibres intact and joins the tip of each long strand without crossing a boundary',()=>{
  const lengths=[31,32,32],n=95;
  const bytes=new Uint8Array(26*n+lengths.length*2);
  lengths.forEach((v,i)=>{bytes[26*n+2*i]=v;});
  const data=decodeHair({vertices:n,strands:lengths.length,triangles:184},bytes);
  const [short,long]=ribbons(data,hairContext(4));
  try{
    expect(short.indexCount).toBe(30*6);
    expect(long.indexCount).toBe(2*8*6);
    expect([...long.indices.slice(42,54)]).toEqual([56,57,62,62,57,63,64,65,72,72,65,73]);
    expect(long.indices[long.indexCount-1]).toBe(127);
  }finally{
    short.hairData.texture.destroy(true);
    short.destroy(true);long.destroy(true);
  }
});

it('reuses decoded MAX samples across lenses while preserving the original portrait and all 42,637 strands',async()=>{
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url)));
  const shared={};
  function camera(camera2){
    const root=new Container3D(),ctrl=new AbortController();
    const profile={...presets.max3d.pixi,camera2,board151:true,boardWidth151:1890};
    const scene=battleModels({root},ctrl.signal,profile,undefined,shared);
    return {
      draw(){
        const actor={id:'lyra',model:'lyra',x:0,y:0,angle:0,life:{time:1},data:{clip:'idle',t:1}};
        return scene.update([actor],{cx:0,cy:0,r:1,timeOfDay:'morning'}).length;
      },
      summary(){
        const meshes=root.children[0].children.filter(m=>m.label?.startsWith('131/')&&!m.label.startsWith('131/staff/'));
        const part=id=>meshes.find(m=>m.label==='131/'+id).geometry;
        return {
          triangles:meshes.reduce((n,{geometry:g})=>n+(g.indexCount||g.indices.length)/3,0),
          fibres:meshes.reduce((n,m)=>n+(m.geometry.hairData?.count||0),0),
          face:part('face').indices.length/3,hood:part('hood').indices.length/3,
          texture:part('hair').hairData.texture
        };
      },
      close(){ctrl.abort();scene.destroy();}
    };
  }
  const map=camera(false),lens=camera(true);
  try{
    await vi.waitUntil(()=>[map.draw(),lens.draw()].every(Boolean),{timeout:120000});
    const a=map.summary(),b=lens.summary();
    expect(a).toMatchObject({triangles:3647124,fibres:42637,face:399488,hood:185842});
    expect(b).toMatchObject({triangles:11371488,fibres:42637,face:399488,hood:997200});
    expect(a.texture.source===b.texture.source).toBe(false);
    expect(a.texture.source.resource===b.texture.source.resource).toBe(true);
    map.close();
    expect(a.texture.destroyed).toBe(true);
    expect(b.texture.destroyed).toBe(false);
    expect(lens.draw()).toBe(1);
  }finally{
    map.close();lens.close();
  }
},150000);
