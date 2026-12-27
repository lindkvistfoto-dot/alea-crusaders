import {expect,it,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {maxHair} from '../features/map/prometheus/max-hair.js';

function strip(n,kind=0){
  const data=new Uint8Array(18+n*17);
  data.set([72,57,52,49,1,0,0,0,n,0,0,0,0,kind,0,0,n,0]);
  return data.buffer;
}

const walk={cam:{mode:'fight'},strandTrial:true};
it.each([true,false])('preserves the full buffer and releases both layouts on exit, moving=%s',moving=>{
  const root=new Container3D(),hair=maxHair(root,true);
  const a=hair.add(strip(55)),b=hair.add(strip(55)),brows=hair.add(strip(55,1)),short=hair.add(strip(8));
  const full=a.geometry,indices=full.indexBuffer,vertices=full.attributes.aPosition.buffer;
  const changed=vi.fn();
  indices.on('change',changed);
  indices.on('update',changed);
  const browGeometry=brows.geometry,shortGeometry=short.geometry;
  hair.detail({cam:walk.cam});
  expect(a.geometry).toBe(full);
  hair.detail(walk);
  const light=a.geometry,small=light.indexBuffer;
  expect(small.data.length).toBe(18*6);
  expect(indices.data.length).toBe(54*6);
  expect(light.attributes.aPosition.buffer).toBe(vertices);
  expect(b.geometry.indexBuffer).toBe(small);
  expect(b.geometry.attributes.aPosition.buffer).not.toBe(vertices);
  expect(brows.geometry).toBe(browGeometry);
  expect(short.geometry).toBe(shortGeometry);
  for(let i=0;i<5;i++){
    hair.detail({cam:walk.cam,strandTrial:false});
    expect(a.geometry).toBe(full);
    hair.detail(walk);
    expect(a.geometry).toBe(light);
  }
  hair.detail({cam:{mode:'portrait'},strandTrial:true});
  expect(a.geometry).toBe(full);
  expect(changed).not.toHaveBeenCalled();
  if(moving)hair.detail(walk);
  a.destroy({geometry:true,material:true});
  expect(vertices.destroyed).toBe(true);
  expect(indices.destroyed).toBe(false);
  expect(small.destroyed).toBe(false);
  root.destroy({children:true,geometry:true,material:true});
  expect(indices.destroyed).toBe(true);
  expect(small.destroyed).toBe(true);
});

it('leaves the desktop model untouched even with the mobile trial flag',()=>{
  const root=new Container3D(),hair=maxHair(root,false),mesh=hair.add(strip(55));
  const original=mesh.geometry;
  hair.detail(walk);
  expect(mesh.geometry).toBe(original);
  root.destroy({children:true,geometry:true,material:true});
});
