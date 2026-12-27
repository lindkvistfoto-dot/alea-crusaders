import {test} from 'vitest';
import assert from 'node:assert/strict';
import {maxGround,soilHeight,roadDistance,isPaved} from '../features/map/prometheus/gaia-max-ground.js';
import {directions,village} from '../features/map/prometheus/gaia-layout.js';

const h=Math.sqrt(3)/2;
const tile=(q,r)=>({q,r,x:(2*q+r)*h,z:1.5*r,seed:9341+q*404+r,kind:'open'});
const dispose=g=>g.destroy({children:true,geometry:true,material:true});

test('MAX floor respects the exact footprint including an internal hole and a disconnected hex',()=>{
 const empty=maxGround([]);
 assert.equal(empty.children.length,0);
 dispose(empty);
 const cells=[...directions.map(([q,r])=>tile(q,r)),tile(-6,4)];
 const terrain=maxGround(cells);
 try{
  assert.deepEqual(terrain.children.map(m=>m.label),['GAIA MAX · soil','GAIA MAX · paving']);
  let area=0;
  for(const mesh of terrain.children){
   const {positions:p,normals,indices,attributes}=mesh.geometry;
   assert.ok(mesh.castShadow&&mesh.receiveShadow);
   assert.ok(p.every(Number.isFinite)&&normals.every(Number.isFinite));
   assert.ok(attributes.aColor.buffer.data.every(Number.isFinite));
   for(let i=0;i<indices.length;i+=3){
    const tri=[3*indices[i],3*indices[i+1],3*indices[i+2]];
    // Each face must belong to one visible cell, even across a concave edge.
    assert.ok(cells.some(cell=>tri.every(k=>{
     const x=Math.abs(p[k]-cell.x),z=Math.abs(p[k+2]-cell.z);
     return Math.max(x,x*.5+z*h)<h+.00001;
    })));
    if(mesh===terrain.children[0]){
     const [a,b,c]=tri;
     const surface=((p[b+2]-p[a+2])*(p[c]-p[a])-(p[b]-p[a])*(p[c+2]-p[a+2]))*.5;
     assert.ok(surface>0);
     area+=surface;
    }
   }
  }
  assert.ok(Math.abs(area-3*h*cells.length)<.00001);
 }finally{dispose(terrain);}
});

test('independent adjacent hexes agree on height, normals and occlusion at every cut',()=>{
 const a=maxGround([tile(2,5)]),b=maxGround([tile(3,5)]);
 function seam(mesh){
  const {positions:p,normals:n,attributes}=mesh.geometry;
  const colors=attributes.aColor.buffer.data,keys=new Set();
  for(let i=0;i<p.length;i+=3)if(Math.abs(p[i]-10*h)<1e-6){
   const c=i/3*4;
   keys.add([p[i+1],p[i+2],n[i],n[i+1],n[i+2],colors[c],colors[c+1],colors[c+2]]
    .map(v=>Math.round(v*1e5)).join('/'));
  }
  return keys;
 }
 try{
  for(const [i,mesh] of a.children.entries()){
   const edge=seam(mesh);
   assert.ok(edge.size>6);
   assert.deepEqual(edge,seam(b.children[i]));
  }
 }finally{dispose(a);dispose(b);}
});

// Intersect a vertical line with both meshes to measure the playable top,
// including fractured paving. Querying the bare soil alone misses raised toes.
function contact(mesh,{x,z}){
 let top=-Infinity;
 const {positions:p,indices:i}=mesh.geometry;
 for(let k=0;k<i.length;k+=3){
  const a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3;
  const dx=p[b]-p[a],dz=p[b+2]-p[a+2],ex=p[c]-p[a],ez=p[c+2]-p[a+2];
  const det=dx*ez-dz*ex;
  if(!det)continue;
  const u=x-p[a],v=z-p[a+2];
  const q=(u*ez-v*ex)/det,r=(v*dx-u*dz)/det;
  if(q<0||r<0||q+r>1)continue;
  top=Math.max(top,p[a+1]*(1-q-r)+p[b+1]*q+p[c+1]*r);
 }
 return top;
}

test('high relief meets the bedrock rim and keeps all Bystrid walking centres within 2 cm',()=>{
 const terrain=maxGround(village.cells);
 try{
  const [soil,stones]=terrain.children;
  const g=stones.geometry;
  assert.ok(g.indices instanceof Uint32Array&&g.indices.some(i=>i>65535));
  assert.ok(g.indices.every(i=>i<g.vertexCount));
  assert.ok(soil.geometry.positions.some((n,i)=>i%3===1&&n>.19));
  assert.ok(soil.geometry.positions.some((n,i)=>i%3===1&&n<-.08));
  for(const p of village.cells){
   if(p.kind==='open'){
    const top=Math.max(contact(soil,p),contact(stones,p));
    assert.ok(Math.abs(top)<=.02,`(${p.q},${p.r}) height ${top}`);
   }
   for(const [u,v] of directions){
    if(village.cells.some(c=>c.q===p.q+u&&c.r===p.r+v))continue;
    const dx=(2*u+v)*.5,dz=v*h;
    for(let i=-5;i<=5;i++){
     const y=soilHeight(p.x+dx*h-dz*i/10,p.z+dz*h+dx*i/10);
     assert.ok(Math.abs(y+.02)<1e-6);
    }
   }
  }
 }finally{dispose(terrain);}
});

test('cart ruts sit below the crown and outer beds, with interruptions in each track',()=>{
 for(const side of [-1,1]){
  let crown=0,rut=0,outside=0,paved=0,count=0;
  for(let z=2;z<13;z+=.04){
   // Find the centreline through the same distance query as the plants.
   const x=roadDistance(0,z);
   assert.ok(roadDistance(x,z)<.001);
   crown+=soilHeight(x,z);
   rut+=soilHeight(x+side*.69,z);
   outside+=soilHeight(x+side*1.08,z);
   if(isPaved(x+side*.69,z))paved++;
   count++;
  }
  assert.ok((crown-rut)/count>.033);
  assert.ok((outside-rut)/count>.01);
  assert.ok(paved/count>.29&&paved/count<.89);
 }
});

test('the curving road has worn gaps and sparser stone coverage at its shoulders',()=>{
 let lane=0,edge=0,n=0,m=0;
 for(let x=1;x<14;x+=.09)for(let z=2;z<13;z+=.09){
  if(roadDistance(x,z)<.85){n++;if(isPaved(x,z))lane++;}
  if(roadDistance(x,z)>3.2){m++;if(isPaved(x,z))edge++;}
 }
 assert.ok(lane/n>.4&&lane/n<.9);
 assert.ok(edge/m<lane/n-.17);
});
