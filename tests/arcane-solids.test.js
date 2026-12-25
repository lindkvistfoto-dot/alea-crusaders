import {describe,expect,it} from 'vitest';
import {solid} from '../src/features/dice/initiative/solids.js';

const vector=(values,i)=>Array.from(values.subarray(i*3,i*3+3));
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const sequence=n=>Array.from({length:n},(_,i)=>i);
const dice={
  d3:[1,2,3,1,2,3],d4:[1,2,3,4],d6:sequence(6).map(i=>i+1),d8:sequence(8).map(i=>i+1),
  d10:sequence(10).map(i=>i+1),d12:sequence(12).map(i=>i+1),d20:sequence(20).map(i=>i+1),
  d100:sequence(10).map(i=>10*i),d0:sequence(10)
};

describe.each(Object.keys(dice))('Arcane %s',type=>{
  const {positions,normals,uvs,indices,faces}=solid(type);
  it('numbers every face and keeps complementary faces opposite',()=>{
    const sorted=values=>values.slice().sort((a,b)=>a-b);
    expect(sorted(faces.map(f=>f.value))).toEqual(sorted(dice[type]));
    for(const f of faces){
      expect(f.label).toBe(String(f.value).padStart(type==='d100'?2:1,'0'));
      if(type==='d4')continue;
      const back=faces.find(b=>dot(f.normal,b.normal)<-.99999);
      if(type==='d3')expect(back.value).toBe(f.value);
      else expect(back.value+f.value).toBe(Math.min(...dice[type])+Math.max(...dice[type]));
    }
  });

  it('has outward winding, continuous rounded edges and no open seams',()=>{
    const directed=new Set();
    let radius=0,error=0,winding=Infinity;
    expect(positions.length).toBe(normals.length);
    expect(positions.length*2).toBe(uvs.length*3);
    for(let i=0;i<indices.length;i+=3){
      const ids=Array.from(indices.subarray(i,i+3));
      const xyz=ids.map(id=>vector(positions,id));
      const [a,b,c]=xyz,face=cross(sub(b,a),sub(c,a));
      winding=Math.min(winding,dot(face,a));
      ids.forEach((id,j)=>{
        const normal=vector(normals,id);
        radius=Math.max(radius,Math.hypot(...xyz[j]));
        error=Math.max(error,Math.abs(1-Math.hypot(...normal)));
        winding=Math.min(winding,dot(normal,face));
        // Weld matching positions across UV boundaries before checking closure.
        directed.add(xyz[j]+'|'+xyz[(j+1)%3]);
      });
    }
    expect(radius).toBeCloseTo(1,6);
    expect(error).toBeLessThan(1e-6);
    expect(winding).toBeGreaterThan(0);
    expect(directed.size).toBe(indices.length);
    expect([...directed].every(key=>directed.has(key.split('|').reverse().join('|')))).toBe(true);
  });

  it('places every tile upright on the exact face used by the landing pose',()=>{
    const tiles=Math.ceil(Math.sqrt(faces.length));
    const corners=faces.map(()=>[]);
    for(let i=0;i<uvs.length/2;i++){
      const u=uvs[i*2]*tiles,v=uvs[i*2+1]*tiles;
      if(u<.03&&v<.03)continue; // shared metal rim
      const tile=Math.floor(u)+Math.floor(v)*tiles;
      corners[tile].push({xyz:vector(positions,i),normal:vector(normals,i),u:u%1,v:v%1});
    }
    faces.forEach(({normal,up,polygon},i)=>{
      const right=cross(up,normal);
      expect(dot(normal,up)).toBeCloseTo(0,7);
      expect(Math.hypot(...right)).toBeCloseTo(1,7);
      expect(corners[i]).toHaveLength(polygon.length);
      const points=corners[i].map(c=>c.xyz);
      const xs=points.map(p=>dot(p,right)),ys=points.map(p=>-dot(p,up));
      const width=Math.max(...xs)-Math.min(...xs),height=Math.max(...ys)-Math.min(...ys);
      const k=.92/Math.max(width,height);
      corners[i].forEach(({xyz,normal:n,u,v},j)=>{
        expect(dot(n,normal)).toBeCloseTo(1,6);
        expect(dot(xyz,normal)).toBeCloseTo(dot(points[0],normal),6);
        expect(u).toBeCloseTo(polygon[j][0],5);
        expect(v).toBeCloseTo(polygon[j][1],5);
        expect(u).toBeCloseTo(.5+k*(xs[j]-Math.min(...xs)-width/2),5);
        expect(v).toBeCloseTo(.5+k*(ys[j]-Math.min(...ys)-height/2),5);
      });
    });
  });
});
