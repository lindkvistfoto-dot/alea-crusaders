import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {isDeepStrictEqual} from 'node:util';
import {afterEach,expect,it,vi} from 'vitest';
import {decodeGuard} from '../features/map/prometheus/guard-decode.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {hitMask} from '../features/map/prometheus/hit-zone-pulse.js';
import {presets} from '../features/map/prometheus/quality.js';

const file=name=>gunzipSync(readFileSync('features/map/prometheus/'+name));
const bytes=data=>Object.values(data).reduce((sum,array)=>sum+array.byteLength,0);
afterEach(()=>vi.unstubAllGlobals());

it.each(['base3d','film3d','real3d'])('preserves every original guard index and joint in %s',async key=>{
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  const profile={...presets[key].pixi,camera2:key==='real3d'};
  const mask=key!=='base3d'?file('guard-04-ao.bin'):null;
  const original=decodeGuard(Uint8Array.from(file('guard-04.bin')).buffer,mask);
  const factory=await guardFactory(undefined,profile);
  try{
    const a=factory.create(),b=factory.create();
    let before=0,after=0;
    for(const [i,{slot,data}] of original.parts.entries()){
      const mesh=a.node.children[i],g=mesh.geometry,attrs=g.attributes;
      expect(g).toBe(b.node.children[i].geometry);
      expect(mesh.label).toBe(slot);
      expect(attrs.aWeights.format).toBe('unorm8x4');
      expect(attrs.aWeights.buffer.data.every((v,k)=>v===255*data.weights[k])).toBe(true);
      for(const [attr,src] of [['aPosition','positions'],['aNormal','normals'],['aJoints','joints'],['aColor','colors']]){
        expect(isDeepStrictEqual(attrs[attr].buffer.data,data[src])).toBe(true);
      }
      const zones=profile.shadows?hitMask('guard',data,slot):undefined;
      expect(isDeepStrictEqual(attrs.aColor1?.buffer.data,zones)).toBe(true);
      expect(g.indices.byteLength%4).toBe(0);
      expect(g.indices.byteOffset%4).toBe(0);
      expect(g.indices.length).toBe(data.indices.length);
      expect(g.indices.every((v,k)=>v===data.indices[k])).toBe(true);
      before+=bytes(data)+(zones?.byteLength??0);
      after+=g.indices.byteLength+Object.values(attrs).reduce((sum,t)=>sum+t.buffer.data.byteLength,0);
    }
    expect(after).toBeLessThan(before*.82);
    expect(a.triangles).toBe(172020);
    const pose=b.skeleton.inverseBindMatrices.slice();
    a.pose({kit:'left-weapon',incoming:true,t:1.17});
    expect(b.skeleton.inverseBindMatrices).toEqual(pose);
    expect(a.visibleTriangles).toBeLessThan(b.visibleTriangles);
    expect(b.visibleTriangles).toBe(172020);
  }finally{factory.destroy();}
});
