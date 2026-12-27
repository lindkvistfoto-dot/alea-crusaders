import {test} from 'vitest';
import assert from 'node:assert/strict';
import {bedrock} from '../features/map/prometheus/gaia-bedrock.js';

const h=Math.sqrt(3)/2;
const cell=(q,r)=>({q,r,x:(2*q+r)*h,z:1.5*r,seed:9341+q*404+r});
const dispose=g=>g.destroy({children:true,geometry:true,material:true});
const positions=g=>g.children[0].geometry.attributes.aPosition.buffer.data;

test('bedrock follows only exposed edges, including holes, with no overflow or floating top seam',()=>{
  const cells=[cell(1,0),cell(0,1),cell(-1,1),cell(-1,0),cell(0,-1),cell(1,-1),cell(4,-3)];
  const g=bedrock(cells);
  try{
    assert.equal(g.children.length,1);
    const mesh=g.children[0],p=positions(g),{indices,attributes}=mesh.geometry;
    assert.ok(mesh.receiveShadow&&!mesh.castShadow);
    assert.ok(p.every(Number.isFinite)&&attributes.aNormal.buffer.data.every(Number.isFinite));
    assert.ok(indices.every(i=>i<p.length/3));
    let length=0,base=0;
    for(let i=0;i<p.length;i+=3){
      assert.ok(p[i+1]<=-.019999&&p[i+1]>=-.710001);
      assert.ok(cells.some(c=>{
        const x=Math.abs(p[i]-c.x),z=Math.abs(p[i+2]-c.z);
        return Math.max(x,x*.5+z*h)<h+.00001;
      }));
    }
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
      if(p[a+1]<-.70999&&p[b+1]<-.70999&&p[c+1]<-.70999){
        const area=((p[b]-p[a])*(p[c+2]-p[a+2])-(p[b+2]-p[a+2])*(p[c]-p[a]))*.5;
        assert.ok(area>0);
        base+=area;
      }
      for(const [u,v] of [[a,b],[b,c],[c,a]]){
        if(p[u+1]>-.020001&&p[v+1]>-.020001)length+=Math.hypot(p[u]-p[v],p[u+2]-p[v+2]);
      }
    }
    // Six tiles in a ring each share two edges, plus one isolated hex.
    assert.ok(Math.abs(length-(6*4+6))<.00001);
    assert.ok(base>10&&base<3*h*cells.length);
  }finally{dispose(g);}
});

test('bedrock is deterministic, single-batch, and empty for an absent floor',()=>{
  const empty=bedrock([]),a=bedrock([cell(7,-3)]),b=bedrock([cell(7,-3)]);
  try{
    assert.equal(empty.children.length,0);
    assert.equal(a.children.length,1);
    assert.deepEqual(positions(a),positions(b));
  }finally{[empty,a,b].forEach(dispose);}
});
