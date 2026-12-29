import {expect,it} from 'vitest';
import {bedrock} from '../features/map/prometheus/gaia-bedrock.js';
import {village,completeVillage} from '../features/map/prometheus/gaia-layout.js';
import {maxGround} from '../features/map/prometheus/gaia-max-ground.js';
import {contactShade,walkingSurface} from '../features/map/prometheus/gaia-max-contact.js';
import {terrainInlay} from '../features/map/prometheus/terrain-inlay.js';
import {glint} from '../features/map/prometheus/board-inlays.js';

const dispose=g=>g.destroy({children:true,geometry:true,material:true});

it('accepts a complete public floor across windows and rejects partial or altered sets',()=>{
  const cells=structuredClone(village.cells);
  expect(completeVillage(cells)).toBe(true);
  expect(completeVillage(cells.slice(1))).toBe(false);
  cells[1].height+=.1;
  expect(completeVillage(cells)).toBe(false);
});

it('closes the gap from the authorised 72 hexes to all four sides of the foundation without extra draws',()=>{
  const base=bedrock(village.cells);
  try{
    expect(base.children).toHaveLength(1);
    const {positions:p,indices}=base.children[0].geometry;
    expect(p.every(Number.isFinite)&&indices.every(i=>i<p.length/3)).toBe(true);
    // Check actual projected coverage at 5 cm intervals, including both
    // corner pockets. Mask out all cells, which the walking floor covers.
    const samples=new Uint8Array(300*300);
    let baseArea=0;
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
      const tri=((p[b+2]-p[a+2])*(p[c]-p[a])-(p[c+2]-p[a+2])*(p[b]-p[a]))/2;
      if(p[a+1]<-.70999&&p[b+1]<-.70999&&p[c+1]<-.70999)baseArea-=tri;
      if(tri<=0||Math.min(p[a+1],p[b+1],p[c+1])<-.14)continue;
      const left=Math.max(0,Math.floor(20*Math.min(p[a],p[b],p[c])));
      const right=Math.min(299,Math.floor(20*Math.max(p[a],p[b],p[c])));
      const top=Math.max(0,Math.floor(20*Math.min(p[a+2],p[b+2],p[c+2])));
      const bottom=Math.min(299,Math.floor(20*Math.max(p[a+2],p[b+2],p[c+2])));
      for(let j=top;j<=bottom;j++)for(let k=left;k<=right;k++){
        const x=(k+.5)/20,z=(j+.5)/20;
        const inside=(u,v)=>(p[v+2]-p[u+2])*(x-p[u])-(p[v]-p[u])*(z-p[u+2])>=-1e-7;
        if(inside(a,b)&&inside(b,c)&&inside(c,a))samples[k+j*300]=1;
      }
    }
    const apothem=Math.sqrt(3)/2;
    for(let i=0;i<samples.length;i++){
      if(samples[i])continue;
      const x=(i%300+.5)/20,z=(Math.floor(i/300)+.5)/20;
      const playable=village.cells.some(p=>{
        const u=Math.abs(x-p.x),v=Math.abs(z-p.z);
        return Math.max(u,u*.5+v*apothem)<=apothem;
      });
      if(!playable)throw Error('Hole at '+x+', '+z);
    }
    expect(baseArea).toBeCloseTo((15-.414)**2,3);
  }finally{dispose(base);}
});

it.each(['base','3d','max'])('keeps inlays above %s Bystrid paving and aligned with the glint in every open cell',tier=>{
  const mesh=terrainInlay(),floor=maxGround(village.cells,tier);
  try{
    contactShade(floor,[]);
    const surface=walkingSurface(floor.children[0]);
    const {positions:p,indices}=mesh.geometry;
    expect(indices.every(i=>i<p.length/3)).toBe(true);
    let min=Infinity,span=0;
    for(const cell of village.cells.filter(c=>c.kind==='open')){
      mesh.fit(surface,cell.x,cell.z);
      let high=-Infinity,low=Infinity;
      for(let i=0;i<960;i++){
        const t=i*7800/960,[x,z]=glint(t);
        const y=mesh.sparkle(t);
        low=Math.min(low,y);high=Math.max(high,y);
        for(const d of [.88,.895,.923,.945,.966,.97]){
          const h=surface(cell.x+d*x,cell.z+d*z);
          if(h!==undefined)min=Math.min(min,y-h);
        }
      }
      span=Math.max(span,high-low);
    }
    expect(span).toBeGreaterThan(.10);
    expect(min).toBeGreaterThan(0);
  }finally{dispose(floor);mesh.geometry.destroy(true);}
},30000);

it('only refits when the footprint or surface changes and works on an unraised board',()=>{
  const mesh=terrainInlay();
  try{
    let samples=0;
    const floor=(x,z)=>{samples++;return z>.3?.15:.04;};
    mesh.fit(floor,1,0);
    const first=samples;
    expect(mesh.sparkle(3900)).toBeGreaterThan(.15);
    expect(mesh.sparkle(0)).toBeLessThan(.10);
    mesh.fit(floor,1,0);
    expect(samples).toBe(first);
    mesh.fit(floor,1,1);
    expect(samples).toBe(first*2);
    mesh.fit(undefined,1,1);
    expect(mesh.sparkle(0)).toBeCloseTo(.035);
  }finally{mesh.geometry.destroy(true);}
});
