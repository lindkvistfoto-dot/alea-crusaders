import {expect,it} from 'vitest';
import {Container3D} from '@pixi/3d';
import {ruins} from '../features/map/prometheus/gaia-ruins.js';

const sample={q:1,r:-3,x:7,z:-4,kind:'ruin',height:1.75,seed:2718,neighbors:0};
const apothem=Math.sqrt(3)/2;
const release=node=>node.destroy({children:true,geometry:true,material:true});
const snapshot=node=>node.children.map(({geometry:g})=>[
  Buffer.from(g.positions.buffer),Buffer.from(g.normals.buffer),
  Buffer.from(g.attributes.aColor.buffer.data.buffer),Buffer.from(g.indices.buffer)
]);

it('keeps masonry, splinters and foliage stationary across both views and changes the layout per seed',()=>{
  const a=ruins(sample),b=ruins({...sample,x:-117,z:14}),c=ruins({...sample,seed:33});
  try{
    expect(a).toBeInstanceOf(Container3D);
    expect(a.position.x).toBe(0);
    expect(a.position.z).toBe(0);
    expect(a.children[0].geometry).not.toBe(b.children[0].geometry);
    const data=snapshot(a),other=snapshot(b);
    expect(data.length).toBe(other.length);
    for(const [i,arrays] of data.entries())for(const [j,bytes] of arrays.entries()){
      expect(bytes.equals(other[i][j])).toBe(true);
    }
    expect(data[0][0].equals(snapshot(c)[0][0])).toBe(false);
  }finally{release(a);release(b);release(c);}
});

it.each([['ruin',2.85],['rubble',.415],['difficult',.085]])('bounds every %s vertex, normal, index and shadow caster', (kind,limit)=>{
  for(const neighbors of [0,1,3,9,18,42,63]){
    const h=neighbors===3?limit*.49:limit;
    const node=ruins({...sample,seed:7919*neighbors,neighbors,kind,height:neighbors===3?h:2.85});
    try{
      expect(node.children.length).toBeGreaterThan(0);
      expect(node.children.length).toBeLessThanOrEqual(2);
      let top=0,triangles=0,extent=0,bottom=Infinity;
      for(const mesh of node.children){
        expect(mesh.castShadow&&mesh.receiveShadow).toBe(true);
        const {positions:p,normals:n,attributes,indices}=mesh.geometry;
        expect(indices.every(i=>i<p.length/3)).toBe(true);
        expect(indices.length%3).toBe(0);
        expect(attributes.aColor.buffer.data.every(c=>c>=0&&c<=1)).toBe(true);
        expect(n.length).toBe(p.length);
        let error=0;
        for(let i=0;i<p.length;i+=3){
          const x=Math.abs(p[i]),z=Math.abs(p[i+2]);
          top=Math.max(top,p[i+1]);bottom=Math.min(bottom,p[i+1]);
          extent=Math.max(extent,x,x*.5+z*apothem);
          error=Math.max(error,Math.abs(1-Math.hypot(n[i],n[i+1],n[i+2])));
        }
        expect(error).toBeLessThan(1e-5);
        triangles+=indices.length/3;
      }
      expect(bottom).toBe(0);
      expect(extent).toBeLessThanOrEqual(apothem+1e-6);
      expect(top).toBeGreaterThan(h*.72);
      expect(top).toBeLessThanOrEqual(h+1e-6);
      expect(triangles).toBeLessThan(kind==='difficult'?1200:9500);
    }finally{release(node);}
  }
});

it('joins the recessed footings exactly on each requested edge, including opposite neighbours',()=>{
  for(let i=0;i<6;i++){
    const c=Math.cos(i*Math.PI/3),s=Math.sin(i*Math.PI/3);
    const node=ruins({...sample,neighbors:1<<i});
    try{
      const p=node.children[0].geometry.positions;
      for(const sign of [-1,1]){
        const x=apothem*c-sign*.15*s,z=apothem*s+sign*.15*c;
        let error=Infinity;
        for(let j=0;j<p.length;j+=3)error=Math.min(error,Math.hypot(p[j]-x,p[j+1],p[j+2]-z));
        expect(error).toBeLessThan(1e-6);
      }
    }finally{release(node);}
  }
});
