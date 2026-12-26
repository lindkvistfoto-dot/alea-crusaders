import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {finish} from '../features/map/prometheus/pixi-surfaces.js';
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
      if(mesh.label==='body/cornea'){
        expect(a.aColor1).toBeUndefined();
        expect(mesh.material.alphaMode).toBe('blend');
        expect(mesh.castShadow).toBe(false);
      }else expect(a.aColor1.buffer.data.length).toBe(mesh.geometry.vertexCount*4);
      if(mesh.label==='body/eyes')expect(a.aColor1.buffer.data[0]).toBe(1);
      expect(mesh.geometry.indices.length/3).toBe(manifest.triangles[mesh.label.slice(5)]);
    }
    const eyes=meshes(board).find(m=>m.label==='body/eyes');
    const glass=meshes(board).find(m=>m.label==='body/cornea');
    expect(glass.skeleton).toBe(eyes.skeleton);
    expect(glass.geometry.indices.length/3).toBe(21504);
    checkAmber(eyes.geometry.attributes);
    checkCheeks(meshes(board).find(m=>m.label==='body/skin').geometry.attributes);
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

// Sample symmetrically in the studio frame, before the rig rotation.
function sample({aPosition,aColor},inside){
  const pos=aPosition.buffer.data,c=aColor.buffer.data;
  let count=0,r=0,g=0,b=0,light=0,dark=1;
  for(let i=0,k=0;i<pos.length;i+=3,k+=4){
    const u=(pos[i]+.020)/.103,v=(pos[i+1]+.020)/.103;
    if(!inside(.9887*u+.1494*v,.9887*v-.1494*u,(pos[i+2]-1.541)/.103))continue;
    r+=c[k];g+=c[k+1];b+=c[k+2];count++;
    light=Math.max(light,c[k]);dark=Math.min(dark,c[k]);
  }
  return {count,r:r/count,g:g/count,b:b/count,contrast:light-dark};
}

function checkAmber(attributes){
  for(const side of [-1,1]){
    const {count,r,g,b,contrast}=sample(attributes,(x,y,z)=>{
      const radius=Math.hypot(x-side*.312,z-.208);
      return y<-.84&&radius>.023&&radius<.053;
    });
    expect(count).toBeGreaterThan(3000);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(r).toBeLessThan(.18);
    expect(contrast).toBeGreaterThan(.08);
    const pupil=sample(attributes,(x,y,z)=>y<-.84&&Math.hypot(x-side*.312,z-.208)<.016);
    expect(pupil.count).toBeGreaterThan(100);
    expect(pupil.r).toBeLessThan(r*.1);
  }
}

// The old projected shadow measured 0.056 before lighting.
function checkCheeks(attributes){
  for(const side of [-1,1]){
    const {count,r,g,b}=sample(attributes,(x,y,z)=>
      y<-.58&&Math.abs(x-side*.46)<.023&&Math.abs(z+.24)<.02);
    const luminance=.2126*r+.7152*g+.0722*b;
    expect(count).toBeGreaterThan(20);
    expect(luminance).toBeGreaterThan(.10);
    expect(luminance).toBeLessThan(.18);
  }
}

it('keeps Lyra MAX resting eyes non-emissive on both renderers',()=>{
  const eyes=finish('lyra',{name:'eyes',lyraMax:true},true);
  for(const backend of [eyes.gl,eyes.gpu]){
    expect(backend.fragment.material).not.toContain('emissive');
  }
  expect(eyes).not.toBe(finish('astrid',{name:'eyes'},true));
});
