import {it,expect} from 'vitest';
import {village} from '../features/map/prometheus/gaia-layout.js';
import {soilHeight} from '../features/map/prometheus/gaia-max-paving.js';
import {wreckage,sectionHeight} from '../features/map/prometheus/gaia-wreckage.js';
import {sharedTerrain} from '../features/map/prometheus/gaia-max.js';

const dispose=root=>root.destroy({children:true,geometry:true,material:true});
const edge=Math.sqrt(3)/2;

it('seats the broken wheel and fallen roof timber inside blocked cutaway volumes',()=>{
  let wheels=0,frames=0;
  for(const cell of village.cells){
    const root=wreckage(cell,soilHeight);
    if(cell.kind==='open')expect(root).toBeUndefined();
    if(!root)continue;
    try{
      for(const mesh of root.children){
        const {positions:p,indices,uvs,normals}=mesh.geometry;
        expect(mesh.castShadow&&mesh.receiveShadow).toBe(true);
        expect(indices.every(i=>i<p.length/3)).toBe(true);
        expect(uvs.length).toBe(2*p.length/3);
        expect(uvs.every(Number.isFinite)&&normals.every(Number.isFinite)).toBe(true);
        let limit=0,top=-Infinity,bottom=Infinity;
        for(let i=0;i<p.length;i+=3){
          const x=p[i],z=p[i+2];
          limit=Math.max(limit,Math.abs(x),.5*Math.abs(x)+edge*Math.abs(z));
          top=Math.max(top,p[i+1]);
          bottom=Math.min(bottom,p[i+1]-soilHeight(cell.x+x,cell.z+z));
        }
        expect(limit).toBeLessThan(edge);
        expect(top).toBeLessThanOrEqual(sectionHeight(cell));
        if(mesh.label.endsWith('charred beams')){
          frames++;
          expect(bottom).toBeLessThan(.01);
        }
        if(mesh.label.endsWith('broken wheel')){
          wheels++;
          expect([cell.q,cell.r]).toEqual([2,2]);
          expect(top).toBeGreaterThan(1.15);
          expect(bottom).toBeLessThan(.15);
          expect(sectionHeight(cell)).toBeGreaterThan(cell.height);
        }
      }
    }finally{dispose(root);}
  }
  expect(wheels).toBe(1);
  expect(frames).toBeGreaterThanOrEqual(6);
});

it('keeps wood grain and wrought metal intact when a second camera reuses the wreckage',()=>{
  const cell=village.cells.find(p=>p.q===2&&p.r===2),model={};
  const a=sharedTerrain(model,cell,()=>wreckage(cell,soilHeight));
  const b=sharedTerrain(model,cell,()=>{throw Error('repeated build');});
  const grain=a.children[0].geometry.uvs;
  dispose(a);
  try{
    expect(b.children[0].geometry.uvs===grain).toBe(true);
    expect(b.children.find(m=>m.label.endsWith('wrought iron')).material.metallic).toBeGreaterThan(.5);
  }finally{dispose(b);}
});
