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
it('preserves the sort key inputs and every original triangle corner in the lens',()=>{
  const g=geometry(),mesh={geometry:g,visible:true,material:{extraBits:[{name:'alea05metal'}]}};
  const {moved,changes}=pack178(g);
  expect(moved).toBe(3);
  const original=g.indices;
  const before=changes.map(({original})=>original.slice());
  const e=armor178('armor'),p={id:'astrid',shown:true};
  e.inspectActor({node:{children:[mesh]}},p);
  e.beforeRender(null,null,[p]);e.afterRender();
  expect(mesh.geometry).toBe(g);
  expect(g.indices).toEqual(new Uint16Array([0,1,2,3,2,0]));
  for(const a of Object.values(g.attributes)){
    const {buffer,stride}=a,prior=changes.find(c=>c.buffer===buffer).original;
    for(const [i,index] of original.entries()){
      const dst=new Uint8Array(buffer.data.buffer,buffer.data.byteOffset+g.indices[i]*stride,stride);
      const src=new Uint8Array(prior.buffer,prior.byteOffset+index*stride,stride);
      expect(dst).toEqual(src);
    }
  }
  e.destroy();
  for(const [i,c] of changes.entries()){
    expect(c.buffer.data).toBe(c.original);
    expect(c.original).toEqual(before[i]);
  }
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
it('skips background meshes and reorders a main mesh only once across warmup and measurement',()=>{
  const g=geometry(),mesh={geometry:g,visible:true,material:{extraBits:[{name:'alea05metal'}]}};
  const e=armor178('armor'),a={node:{children:[mesh]}},p={id:'astrid',shown:true,background:true};
  e.inspectActor(a,p);e.beforeRender(null,null,[p]);e.afterRender();
  expect(e.stats().applied).toBe(false);
  p.background=false;
  e.inspectActor(a,p);e.beforeRender(null,null,[p]);
  expect(mesh.geometry).toBe(g);
  const data=g.indices;
  e.afterRender();e.reset();
  e.inspectActor(a,p);e.beforeRender(null,null,[p]);
  expect(g.indices).toBe(data);
  expect(e.stats()).toMatchObject({applied:true,batches:1,vertices:4,peakTriangles:2,peakRemoved:0});
  e.destroy();
  expect(mesh.geometry).toBe(g);
  expect(g.indices).toEqual(new Uint16Array([2,0,1,3,1,2]));
});

it('leaves already ordered vertices untouched and respects buffer replacement on teardown',()=>{
  const g=geometry(),mesh={geometry:g,visible:true,material:{extraBits:[{name:'alea05leather'}]}};
  const e=armor178('armor'),p={id:'astrid',shown:true};
  e.inspectActor({node:{children:[mesh]}},p);e.beforeRender(null,null,[p]);
  expect(pack178(g)).toBeUndefined();
  const next=g.indices.slice();
  g.indexBuffer.data=next;
  e.destroy();
  expect(g.indices).toBe(next);
});
