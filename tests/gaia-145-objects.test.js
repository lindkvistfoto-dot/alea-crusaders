import {expect,it} from 'vitest';
import {doorway,furnishing,leaf,masonry} from '../features/map/prometheus/room-mesh.js';
import {maxRuins} from '../features/map/prometheus/gaia-max-ruins.js';
import {village} from '../features/map/prometheus/gaia-layout.js';
import {soilHeight} from '../features/map/prometheus/gaia-max-paving.js';
import {wreckage,sectionHeight} from '../features/map/prometheus/gaia-wreckage.js';

const tiers=['base','3d','max'];
const release=root=>root.destroy({children:true,geometry:true,material:true});

function measure(mesh){
  const {positions:p,normals,indices,attributes}=mesh.geometry;
  expect(indices.every(i=>i<p.length/3)).toBe(true);
  expect([p,normals,attributes.aColor.buffer.data].every(a=>a.every(Number.isFinite))).toBe(true);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<p.length;i++){
    const j=i%3;
    min[j]=Math.min(min[j],p[i]);max[j]=Math.max(max[j],p[i]);
  }
  return {min,max,triangles:indices.length/3};
}

const objects={
  woodenWall:t=>masonry(2.48,2.4,.36,true,2,t),
  stoneWall:t=>masonry(2.48,2.4,.36,false,2,t),
  frame:t=>doorway(1.34,2.1,.23,t),
  ...Object.fromEntries(['oak','stone','iron'].map(material=>[material+'Door',t=>leaf(1.2,1.9,material,t)])),
  ...Object.fromEntries(['table','chair','bed','crate','column','barrel','chest'].map(kind=>[kind,t=>furnishing(kind,1,.6,t)]))
};

it.each(Object.keys(objects))('scales the mesh for %s while retaining the same extent and origin',kind=>{
  const variants=tiers.map(tier=>{
    const root=objects[kind](tier);
    try{
      const data=root.children.map(measure);
      const min=[0,1,2].map(j=>Math.min(...data.map(m=>m.min[j])));
      const max=[0,1,2].map(j=>Math.max(...data.map(m=>m.max[j])));
      if(kind.endsWith('Door')){
        expect(min[0]).toBeCloseTo(0);expect(max[0]).toBeCloseTo(1.2);
      }
      if(tier==='base')expect(root.children.every(m=>!m.material.extraBits.length)).toBe(true);
      return {bounds:[...min,...max],triangles:data.reduce((sum,m)=>sum+m.triangles,0)};
    }finally{release(root);}
  });
  const [base,mid,max]=variants;
  expect(base.triangles).toBeLessThan(mid.triangles);
  expect(mid.triangles).toBeLessThan(max.triangles);
  // A rounded edge or raised nail may account for up to one centimetre.
  for(const item of [base,mid])item.bounds.forEach((value,i)=>expect(Math.abs(value-max.bounds[i])).toBeLessThan(.011));
});

it('retains the wheel and timber on the same blocked cells and trims ivy and stone detail',()=>{
  const edge=Math.sqrt(3)/2;
  const counts=tiers.map(tier=>{
    const totals=new Map();
    for(const cell of village.cells){
      const timber=wreckage(cell,soilHeight,tier);
      if(cell.kind==='open'){
        expect(timber).toBeUndefined();
        continue;
      }
      for(const root of [timber,maxRuins(cell,tier)]){
        if(!root)continue;
        try{
          for(const mesh of root.children){
            const {triangles,max}=measure(mesh);
            const p=mesh.geometry.positions;
            let extent=0;
            for(let i=0;i<p.length;i+=3){
              const x=Math.abs(p[i]);
              extent=Math.max(extent,x,x*.5+edge*Math.abs(p[i+2]));
            }
            expect(extent).toBeLessThanOrEqual(edge+.000001);
            expect(max[1]).toBeLessThanOrEqual(sectionHeight(cell)+.000001);
            if(mesh.label.endsWith('broken wheel')){
              expect([cell.q,cell.r]).toEqual([2,2]);
              expect(max[1]).toBeGreaterThan(1.15);
            }
            totals.set(mesh.label,(totals.get(mesh.label)||0)+triangles);
          }
        }finally{release(root);}
      }
    }
    return totals;
  });
  for(const part of ['masonry','ivy','charred beams','wrought iron','broken wheel']){
    const [base,mid,max]=counts.map(group=>group.get('GAIA MAX · '+part));
    expect(base).toBeGreaterThan(0);
    expect(base).toBeLessThan(mid);
    expect(mid).toBeLessThan(max);
  }
},30000);
