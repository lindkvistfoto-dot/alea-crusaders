import {test} from 'vitest';
import assert from 'node:assert/strict';
import {ground} from '../features/map/prometheus/gaia-ground.js';

const h=Math.sqrt(3)/2;
const tile=(q,r,kind='open')=>({q,r,x:(2*q+r)*h,z:1.5*r,seed:9341+q*404+r,kind,height:0,neighbors:[]});
const dispose=g=>g.destroy({children:true,geometry:true,material:true});
const attribute=(mesh,key='aPosition')=>mesh.geometry.attributes[key].buffer.data;

test('one continuous walkable bed covers exactly the allowed hexes, including a hole and an isolated tile',()=>{
 const cells=[tile(1,0),tile(0,1,'rubble'),tile(-1,1,'ruin'),tile(-1,0),tile(0,-1,'difficult'),tile(1,-1),tile(-6,4)];
 const terrain=ground(cells);
 try{
  assert.equal(terrain.children.length,3);
  const [bed,stones,grass]=terrain.children;
  assert.equal(bed.geometry.indices.length,12*cells.length);
  assert.ok(stones.geometry.indices.length>500*cells.length);
  let min=0,max=-1,area=0;
  for(const mesh of terrain.children){
   const p=attribute(mesh),indices=mesh.geometry.indices;
   const normals=attribute(mesh,'aNormal');
   assert.ok(p.every(Number.isFinite)&&normals.every(Number.isFinite));
   assert.ok(mesh.receiveShadow&&!mesh.castShadow);
   for(let i=0;i<indices.length;i+=3){
    const tri=[indices[i]*3,indices[i+1]*3,indices[i+2]*3];
    // Require one common visible cell for all three corners. Checking
    // individual vertices alone would miss faces spanning a hidden hole.
    assert.ok(cells.some(cell=>tri.every(k=>{
      const x=Math.abs(p[k]-cell.x),z=Math.abs(p[k+2]-cell.z);
      return Math.max(x,x*.5+z*h)<h+.00001;
    })));
    const [a,b,c]=tri;
    if(mesh===bed){
     const surface=((p[b+2]-p[a+2])*(p[c]-p[a])-(p[b]-p[a])*(p[c+2]-p[a+2]))*.5;
     assert.ok(surface>0);
     area+=surface;
    }
    if(mesh===stones){
     min=Math.min(min,p[a+1]);max=Math.max(max,p[a+1]);
     assert.ok(normals[a+1]>0);
    }
   }
  }
  assert.ok(Math.abs(area-3*h*cells.length)<.00001);
  assert.ok(min<=-.02&&max>=-.013&&max<.04);
  assert.ok(attribute(grass).every((v,i)=>i%3!==1||v<.17));
 }finally{dispose(terrain);}
});

test('both sides of a cut have identical paving relief and normals, even when generated separately',()=>{
 const a=ground([tile(0,0)]),b=ground([tile(1,0)]),both=ground([tile(0,0),tile(1,0)]);
 function seam(g){
  const mesh=g.children[1],p=attribute(mesh),normals=attribute(mesh,'aNormal');
  const keys=new Set();
  for(let i=0;i<p.length;i+=3)if(Math.abs(p[i]-h)<1e-6){
   keys.add([p[i+1],p[i+2],normals[i],normals[i+1],normals[i+2]].map(n=>n.toFixed(5)).join('/'));
  }
  return keys;
 }
 try{
  const left=seam(a);
  assert.ok(left.size>6);
  assert.deepEqual(left,seam(b));
  assert.deepEqual(left,seam(both));
  for(let i=0;i<a.children.length;i++){
   const before=attribute(a.children[i]);
   assert.deepEqual(attribute(both.children[i]).subarray(0,before.length),before);
  }
 }finally{[a,b,both].forEach(dispose);}
});

test('empty mask produces no floor, large masks use bounded draw calls and 32-bit paving indices',()=>{
 const empty=ground([]);
 assert.equal(empty.children.length,0);
 dispose(empty);
 const cells=Array.from({length:64},(_,i)=>tile(i%8-4,Math.floor(i/8)-4,'rubble'));
 const terrain=ground(cells);
 try{
  assert.equal(terrain.children.length,3);
  const g=terrain.children[1].geometry;
  assert.ok(g.indices instanceof Uint32Array&&g.indices.some(i=>i>65535));
  assert.ok(g.indices.every(i=>i<g.vertexCount));
 }finally{dispose(terrain);}
});
