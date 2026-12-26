import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {lyraSurfaces} from '../features/map/prometheus/lyra-max.js';
import manifest from '../features/map/prometheus/lyra-max/manifest.json';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {presets} from '../features/map/prometheus/quality.js';

const profile=presets.max3d.pixi;
const chunks=manifest.batches.flat();
afterEach(()=>vi.unstubAllGlobals());

it('loads Lyra 08 once and preserves Lyra 40 poses, spell anchors and independent camera hit masks',async()=>{
  const shared={},signal=new AbortController().signal;
  const reads=[];
  let total=0;
  vi.stubGlobal('fetch',async url=>{
    const bytes=readFileSync(typeof url==='string'?new URL('..'+url,import.meta.url):url);
    if(typeof url==='string'){
      const hash=createHash('sha256').update(bytes).digest('hex').slice(0,16);
      expect(url.endsWith('-'+hash+'.bin')).toBe(true);
      reads.push(url.split('/').pop());total+=bytes.length;
    }
    return new Response(bytes);
  });
  const base=await createAlly('lyra',signal,presets.film3d.pixi);
  expect(reads).toEqual([]);
  const board=await createAlly('lyra',signal,profile,shared);
  const lens=await createAlly('lyra',signal,{...profile,camera2:true},shared);
  try{
    expect(reads.sort()).toEqual([...chunks].sort());
    expect(total).toBe(manifest.bytes);
    const meshes=actor=>actor.node.children.filter(m=>m.skeleton);
    expect(meshes(board).reduce((n,m)=>n+m.geometry.indices.length/3,0)).toBe(manifest.total);
    for(const mesh of meshes(lens)){
      const other=meshes(board).find(m=>m.label===mesh.label);
      const a=mesh.geometry.attributes,b=other.geometry.attributes;
      expect(mesh.skeleton===other.skeleton).toBe(false);
      expect(mesh.material===other.material).toBe(false);
      expect(a.aPosition.buffer===b.aPosition.buffer).toBe(false);
      expect(a.aPosition.buffer.data===b.aPosition.buffer.data).toBe(true);
      expect(b.aColor1).toBeUndefined();
      expect(a.aColor1.buffer.data.length).toBe(mesh.geometry.vertexCount*4);
      if(mesh.label==='body/eyes')expect(a.aColor1.buffer.data[0]).toBe(1);
      expect(mesh.geometry.indices.length/3).toBe(manifest.triangles[mesh.label.slice(5)]);
    }
    for(const clip of ['idle','strike','air','fire','water','earth']){
      const frame={clip,t:1.75,charge:.85,gaze:.12,gait:{phase:.2,stride:.6,weight:1}};
      const a={},b={};
      base.pose(frame,a);board.pose(frame,b);
      expect(a.hand.every(Number.isFinite)).toBe(true);
      expect(a.hand).toEqual(b.hand);
      expect(a.palm).toEqual(b.palm);
    }
    lens.pulse.update({model:'lyra',shown:true,cameraZone:'head',cameraGlow:.6,t:1});
    expect(meshes(lens)[0].material.data.part92).toBe(1);
  }finally{lens.destroy();board.destroy();base.destroy();}
},60000);

it('does not publish an aborted or partial Lyra MAX model',async()=>{
  const shared={},ctrl=new AbortController();
  const fail=vi.fn(async()=>new Response(null,{status:404}));
  await expect(lyraSurfaces(ctrl.signal,shared,fail)).rejects.toThrow(/Lyra MAX/);
  ctrl.abort();
  await expect(lyraSurfaces(ctrl.signal,shared,fail)).rejects.toMatchObject({name:'AbortError'});
  expect(shared.lyra).toBeUndefined();
});
