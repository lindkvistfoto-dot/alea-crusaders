import {test} from 'vitest';
import assert from 'node:assert/strict';
import {growth,openGrowth} from '../features/map/prometheus/gaia-max-growth.js';
import {soilHeight,roadDistance,isPaved} from '../features/map/prometheus/gaia-max-paving.js';
import {village} from '../features/map/prometheus/gaia-layout.js';

const dispose=g=>g.destroy({children:true,geometry:true,material:true});
const h=Math.sqrt(3)/2;

test('MAX growth stays within the visible hex and clear of playable foot placements',()=>{
  let extent=0,clearance=1,verge=-1,crown=0,dew=0,triangles=0;
  for(const cell of village.cells){
    const g=growth(cell,soilHeight,roadDistance,isPaved);
    try{
      assert.ok(g.children.length<=1);
      const [mesh]=g.children;
      if(!mesh)continue;
      assert.ok(mesh.castShadow&&mesh.receiveShadow&&!mesh.material.state.culling);
      const {attributes,indices,vertexCount}=mesh.geometry;
      const p=attributes.aPosition.buffer.data,c=attributes.aColor.buffer.data,n=attributes.aNormal.buffer.data;
      assert.equal(p.length,3*vertexCount);
      assert.equal(n.length,p.length);
      assert.equal(c.length,4*vertexCount);
      assert.ok(indices.every(i=>i<vertexCount));
      assert.ok(c.every(x=>x>=0&&x<=1));
      assert.ok(n.every(Number.isFinite));
      triangles+=indices.length/3;
      for(let i=0,k=0;i<p.length;i+=3,k+=4){
        const x=Math.abs(p[i]),y=p[i+1],z=Math.abs(p[i+2]);
        extent=Math.max(extent,x,.5*x+h*z);
        if(cell.kind==='open'){
          clearance=Math.min(clearance,Math.hypot(x,z));
          verge=Math.max(verge,y);
        }else crown=Math.max(crown,y);
        if(c[k+2]>.5&&c[k+1]-c[k]>.1)dew++;
      }
    }finally{dispose(g);}
  }
  assert.ok(extent<=h&&clearance>.51);
  assert.ok(verge>.08&&verge<.16);
  assert.ok(crown>.65&&crown<.9);
  assert.ok(dew>500);
  assert.ok(triangles>=200000&&triangles<=450000);
});

test('open verge batches use world coordinates and leave the ruins to the cutaway',()=>{
  const margin={kind:'open',seed:247,x:4,z:9},flat=()=>-.02,far=()=>4;
  const cells=Array.from({length:16},(_,i)=>({...margin,x:margin.x+i*2}));
  const single=growth(margin,flat,far);
  const full=openGrowth([...cells,{...margin,kind:'ruin'}],flat,far);
  try{
    assert.equal(full.children.length,1);
    const local=single.children[0].geometry,batch=full.children[0].geometry;
    assert.equal(batch.vertexCount,local.vertexCount*cells.length);
    assert.ok(batch.indices instanceof Uint32Array&&batch.indices.some(i=>i>65535));
    assert.ok(batch.indices.every(i=>i<batch.vertexCount));
    for(let i=0;i<local.positions.length;i++){
      const expected=local.positions[i]+[margin.x,0,margin.z][i%3];
      assert.ok(Math.abs(batch.positions[i]-expected)<.000001);
    }
  }finally{dispose(full);dispose(single);}
});

test('paving and soil queries are in world metres and a fully paved surface sprouts nothing',()=>{
  const tile={x:7,z:11,seed:517,kind:'open'};
  const world=(x,z)=>Math.abs(x-tile.x)<1&&Math.abs(z-tile.z)<1;
  let samples=0;
  const lane=(x,z)=>{assert.ok(world(x,z));return 5;};
  const soil=(x,z)=>{assert.ok(world(x,z));samples++;return -.02;};
  const empty=openGrowth([],soil,lane);
  const dry=growth(tile,soil,lane,world);
  const bare=growth(tile,soil,lane);
  const replay=growth(tile,soil,lane);
  try{
    assert.equal(empty.children.length,0);
    assert.equal(dry.children.length,0);
    assert.ok(samples>0);
    const geometry=bare.children[0].geometry;
    assert.deepEqual(geometry.positions,replay.children[0].geometry.positions);
    assert.deepEqual(geometry.indices,replay.children[0].geometry.indices);
  }finally{[empty,dry,bare,replay].forEach(dispose);}
});
