import {expect,it} from 'vitest';
import {village,directions,closedEdge} from '../features/map/prometheus/gaia-layout.js';
import {maxGround,soilHeight,roadDistance,isPaved} from '../features/map/prometheus/gaia-max-ground.js';
import {contactShade,walkingSurface} from '../features/map/prometheus/gaia-max-contact.js';
import {growth,openGrowth} from '../features/map/prometheus/gaia-max-growth.js';
import {breeze,wetLeaf} from '../features/map/prometheus/gaia-max-material.js';

const tiers=['base','3d','max'];
const dispose=root=>root.destroy({children:true,geometry:true,material:true});
const triangles=root=>root.children.reduce((sum,m)=>sum+m.geometry.indices.length/3,0);

it('keeps the relief and foot contacts aligned across the 98 open passages at lower mesh densities',()=>{
  const open=village.cells.filter(c=>c.kind==='open');
  const samples=[];
  // Each walk can be traversed in either direction. Include both ends,
  // the shared edge and steps of less than 5 cm in between.
  for(const a of open)for(const [q,r] of directions.slice(0,3)){
    const b=open.find(c=>c.q===a.q+q&&c.r===a.r+r);
    if(!b||closedEdge.every(([x,y])=>a.q===x&&a.r===y||b.q===x&&b.r===y))continue;
    for(let i=0;i<=36;i++){
      const t=i/36;
      samples.push([a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t]);
    }
  }
  expect(samples).toHaveLength(98*37);
  const [base,medium,max]=tiers.map(tier=>{
    const root=maxGround(village.cells,tier);
    try{
      contactShade(root,[]);
      const height=walkingSurface(root.children[0]);
      const heights=samples.map(([x,z])=>height(x,z));
      expect(heights.every(Number.isFinite)).toBe(true);
      expect(Math.max(...heights)-Math.min(...heights)).toBeGreaterThan(.27);
      return {count:triangles(root),heights};
    }finally{dispose(root);}
  });
  expect(base.count).toBeLessThan(medium.count);
  expect(medium.count).toBeLessThan(max.count);
  for(const {heights} of [base,medium]){
    const deviation=heights.map((y,i)=>Math.abs(y-max.heights[i]));
    expect(Math.max(...deviation)).toBeLessThan(.015);
  }
},15000);

it('reduces actual foliage geometry, keeps wind in 3D and reserves dew for MAX',()=>{
  const cells=village.cells.filter(c=>c.r===6);
  const ruin=village.cells.find(c=>c.kind==='ruin');
  const [base,medium,max]=tiers.map(tier=>{
    const args=[soilHeight,roadDistance,isPaved,tier];
    const verge=openGrowth(cells,...args),hedge=growth(ruin,...args);
    try{
      return [verge,hedge].map(root=>{
        const [mesh]=root.children;
        const bits=mesh.material.extraBits;
        expect(bits.includes(breeze)).toBe(tier!=='base');
        expect(bits.includes(wetLeaf)).toBe(tier==='max');
        expect(mesh.geometry.uvs.some((v,i)=>i%2===1&&v>0)).toBe(tier!=='base');
        return triangles(root);
      });
    }finally{dispose(verge);dispose(hedge);}
  });
  for(let i=0;i<2;i++){
    expect(base[i]).toBeGreaterThan(0);
    expect(base[i]).toBeLessThan(medium[i]);
    expect(medium[i]).toBeLessThan(max[i]);
  }
});
