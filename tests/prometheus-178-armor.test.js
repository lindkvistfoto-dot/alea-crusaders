import {expect,it} from 'vitest';
import {Geometry3D} from '@pixi/3d';
import {armor178,pack178,torso178} from '../dev-tests/prometheus-173/armor178.js';

function geometry(){
  const data={
    positions:new Float32Array([0,-3,.5, 0,-4,1, 0,-5,2, 2,-2,-.25]),
    joints:new Uint8Array([0,5,0,0, 7,0,0,0, 10,0,0,0, 11,0,0,0]),
    weights:new Float32Array([.8,.2,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0]),
    normals:{format:'snorm16x4',buffer:{data:new Int16Array(16).fill(-100)}},
    colors:new Float32Array(16).fill(.123456789),colors1:new Uint8Array([2,0,0,0, 3,0,0,0, 2,0,0,0, 7,0,0,0]),
    indices:new Uint16Array([2,0,1,3,1,2]),dynamic:true,interleave:false,quantizeNormals:false};
  return new Geometry3D(data);
}
function get(a,i,n){
  const b=a.buffer.data;
  return Array.from(new Uint8Array(b.buffer,b.byteOffset+i*a.stride+a.offset,n));
}
it('preserves the exact attributes at every triangle corner and uses two independent streams',()=>{
  const src=geometry(),{geometry:g,moved}=pack178(src);
  expect(moved).toBe(3);
  expect(new Set(Object.values(g.attributes).map(a=>a.buffer)).size).toBe(2);
  expect(g.indices).toEqual(new Uint16Array([0,1,2,3,2,0]));
  for(const [name,a] of Object.entries(src.attributes)){
    const packed=g.attributes[name];
    expect(packed.format).toBe(a.format);
    for(const [i,index] of src.indices.entries())expect(get(packed,g.indices[i],a.stride)).toEqual(get(a,index,a.stride));
  }
  g.destroy(true);
  expect(src.attributes.aPosition.buffer.data.length).toBe(12);
  src.destroy(true);
});
it('limits the torso probe to whole chest and abdomen triangles, leaving boundary triangles intact',()=>{
  for(const hero of ['astrid','lyra']){
    const src=geometry(),copy=torso178(src,hero);
    expect(copy.removed).toBe(1);
    expect([...copy.geometry.indices]).toEqual([3,1,2]);
    expect(copy.geometry.attributes.aPosition.buffer).toBe(src.attributes.aPosition.buffer);
  }
  const src=geometry();
  src.morphTargetCount=1;
  expect(torso178(src,'astrid')).toBeUndefined();
  expect(pack178(src)).toBeUndefined();
});
it('never packs a background or a morph, and detaches the copy before release',()=>{
  const g=geometry(),mesh={geometry:g,visible:true,material:{extraBits:[{name:'alea05metal'}]}};
  const e=armor178('armor'),a={node:{children:[mesh]}},p={id:'astrid',shown:true,background:true};
  e.inspectActor(a,p);e.beforeRender(null,null,[p]);e.afterRender();
  expect(e.stats().applied).toBe(false);
  p.background=false;
  e.inspectActor(a,p);e.beforeRender(null,null,[p]);
  expect(mesh.geometry).not.toBe(g);
  expect(e.stats()).toMatchObject({applied:true,batches:1,vertices:4,peakTriangles:2,peakRemoved:0});
  e.destroy();
  expect(mesh.geometry).toBe(g);
  expect(g.indices.length).toBe(6);
});
