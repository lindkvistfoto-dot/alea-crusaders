import {expect,it} from 'vitest';
import {maxRuins} from '../features/map/prometheus/gaia-max-ruins.js';
import {ruins} from '../features/map/prometheus/gaia-ruins.js';
import {village} from '../features/map/prometheus/gaia-layout.js';

const release=root=>root.destroy({children:true,geometry:true,material:true});
const apothem=Math.sqrt(3)/2;

it('keeps all MAX ruin geometry within the visible hex and its cutaway height',()=>{
  let ivy=0;
  for(const cell of village.cells){
    if(cell.kind==='open')continue;
    const root=maxRuins(cell);
    try{
      let extent=0,top=-Infinity,bottom=Infinity,triangles=0;
      expect(root.children[0].label).toBe('GAIA MAX · masonry');
      for(const mesh of root.children){
        const {positions:p,normals:n,indices,attributes}=mesh.geometry;
        if(mesh.label==='GAIA MAX · ivy'){
          expect(mesh.material.state.culling).toBe(false);
          ivy++;
        }
        expect(mesh.castShadow&&mesh.receiveShadow).toBe(true);
        expect(indices.every(i=>i<p.length/3)).toBe(true);
        expect(n.length).toBe(p.length);
        expect(n.every(Number.isFinite)).toBe(true);
        expect(attributes.aColor.buffer.data.every(c=>c>=0&&c<=1)).toBe(true);
        triangles+=indices.length/3;
        for(let i=0;i<p.length;i+=3){
          const x=Math.abs(p[i]),z=Math.abs(p[i+2]);
          top=Math.max(top,p[i+1]);bottom=Math.min(bottom,p[i+1]);
          extent=Math.max(extent,x,x*.5+z*apothem);
        }
      }
      expect(extent).toBeLessThanOrEqual(apothem+1e-6);
      expect(top).toBeLessThanOrEqual(cell.height+1e-6);
      expect(bottom).toBeLessThan(-.07);
      expect(bottom).toBeGreaterThanOrEqual(-.095001);
      expect(triangles).toBeLessThan(25000);
    }finally{release(root);}
  }
  expect(ivy).toBeGreaterThan(0);
},30000);

it('keeps the original timber placement and grows deterministic local ivy',()=>{
  const sample={q:1,r:-3,x:7,z:-4,kind:'ruin',height:1.75,seed:2718,neighbors:0};
  const base=ruins(sample),a=maxRuins(sample),b=maxRuins({...sample,x:-117,z:14});
  const data=(root,label)=>root.children.find(m=>m.label===label)?.geometry.positions;
  try{
    expect(data(a,'GAIA MAX · ivy')).toBeDefined();
    expect(data(base,'gaia/charred-oak')).toBeDefined();
    expect(data(a,'gaia/charred-oak')).toEqual(data(base,'gaia/charred-oak'));
    expect(a.children.map(m=>m.label)).toEqual(b.children.map(m=>m.label));
    for(const mesh of a.children){
      expect(Buffer.from(mesh.geometry.positions.buffer).equals(Buffer.from(data(b,mesh.label).buffer))).toBe(true);
    }
  }finally{release(base);release(a);release(b);}
});
