import {readFileSync} from 'node:fs';
import {Vector3} from '@pixi/3d';
import {beforeAll,describe,expect,it} from 'vitest';
import {facePose,readStone} from '../src/features/dice/initiative/stone.js';

const models=[
  ['t3',[1,1,2,2,3,3]],
  ['t4',[1,2,3,4]],
  ['t6',[1,2,3,4,5,6]],
  ['t8',[1,2,3,4,5,6,7,8]],
  ['t12',[1,2,3,4,5,6,7,8,9,10,11,12]],
  ['t100-tens',[0,10,20,30,40,50,60,70,80,90]],
  ['t100-ones',[0,1,2,3,4,5,6,7,8,9]]
];

// Split the actual inlay triangles at gaps in their projection. First isolate
// the digits from the compass and underline, then count the separate digits.
function bands(triangles,axis){
  const spans=triangles.map(tri=>{
    const coords=tri.map(p=>axis.dot(p));
    return {start:Math.min(...coords),end:Math.max(...coords),tri};
  });
  let end=-Infinity;
  const groups=[];
  for(const span of spans.sort((a,b)=>a.start-b.start)){
    if(span.start>end+.00001)groups.push([]);
    groups.at(-1).push(span.tri);
    end=Math.max(end,span.end);
  }
  return groups;
}

describe.each(models)('MAX %s',(name,values)=>{
  const file=ext=>new URL('../src/features/dice/max/'+name+ext,import.meta.url);
  let faces,parts,axes;
  beforeAll(()=>{
    faces=JSON.parse(readFileSync(file('.json'),'utf8'));
    parts=readStone(Uint8Array.from(readFileSync(file('.glb'))).buffer);
    axes=faces.map(f=>new Vector3(...f.normal));
  });

  it('can present each physical face upright, with balanced opposing values',()=>{
    expect(faces.map(f=>f.value).sort((a,b)=>a-b)).toEqual(values);
    for(const [i,face] of faces.entries()){
      const up=new Vector3(...face.up),pose=facePose(face);
      expect(axes[i].magnitude()).toBeCloseTo(1,5);
      expect(up.magnitude()).toBeCloseTo(1,5);
      expect(axes[i].dot(up)).toBeCloseTo(0,5);
      const z=axes.map(n=>n.clone().applyQuaternion(pose).z);
      expect(z.indexOf(Math.max(...z))).toBe(i);
      expect(up.applyQuaternion(pose).y).toBeGreaterThan(.95);
      if(name==='t4'){
        for(const n of axes)if(n!==axes[i])expect(n.dot(axes[i])).toBeCloseTo(-1/3,5);
      }else{
        const back=axes.findIndex(n=>n.dot(axes[i])<-.99999);
        expect(back).toBeGreaterThanOrEqual(0);
        expect(face.value+faces[back].value).toBe(values[0]+values.at(-1));
      }
    }
  });

  it('forms a closed, consistently wound surface across material and normal seams',()=>{
    expect(parts.map(p=>p.name).sort()).toEqual(['Emerald','Gold','Groove']);
    const points=new Map(),edges=new Set();
    let triangles=0,normalError=0;
    for(const {geometry:{indices,positions,normals}} of parts){
      expect(indices.length).toBeGreaterThan(0);
      expect(indices.length%3).toBe(0);
      expect(positions.length).toBe(normals.length);
      expect(positions.every(Number.isFinite)).toBe(true);
      expect(indices.every(i=>i<positions.length/3)).toBe(true);
      // Blender splits vertices at seams. Weld matching positions before
      // testing that each directed edge occurs once and has a reverse.
      const ids=[];
      for(let j=0;j<positions.length;j+=3){
        const key=positions.subarray(j,j+3).join();
        if(!points.has(key))points.set(key,points.size);
        ids.push(points.get(key));
        normalError=Math.max(normalError,Math.abs(new Vector3().fromArray(normals,j).magnitude()-1));
      }
      triangles+=indices.length/3;
      for(let j=0;j<indices.length;j++){
        const a=ids[indices[j]],b=ids[indices[j+(j%3===2?-2:1)]];
        edges.add(a+','+b);
      }
    }
    expect(normalError).toBeLessThan(.0001);
    expect(edges.size).toBe(triangles*3);
    expect([...edges].every(e=>edges.has(e.split(',').reverse().join()))).toBe(true);
    expect(points.size-edges.size/2+triangles).toBe(2);
  });

  it('recesses each engraving and separates its digits and orientation marks',()=>{
    const sides=faces.map(()=>({surface:-Infinity,gold:-Infinity,cut:Infinity,letters:[]}));
    let clearance=Infinity,topError=0,bevelGap=Infinity;
    for(const {name:material,geometry:{positions,indices,normals}} of parts){
      const vertices=[];
      for(let j=0;j<positions.length;j+=3){
        const p=new Vector3().fromArray(positions,j);
        const depths=axes.map(n=>n.dot(p)),d=Math.max(...depths),index=depths.indexOf(d);
        const side=sides[index];
        if(material==='Emerald')side.surface=Math.max(side.surface,d);
        if(material==='Groove')side.cut=Math.min(side.cut,d);
        if(material==='Gold'){
          side.gold=Math.max(side.gold,d);
          depths[index]=-Infinity;
          clearance=Math.min(clearance,d-Math.max(...depths));
          // The satin shader distinguishes tops from bevels with a depth
          // mask. Check both sides of its transition after snorm16 packing.
          const n=new Vector3().fromArray(normals,j),target=faces[index].goldDepth;
          const packed=k=>Math.round(normals[j+k]*32767)/32767;
          const error=Math.abs(p.dot(new Vector3(packed(0),packed(1),packed(2)))-target);
          if(n.dot(axes[index])>.999&&d>target-.001)topError=Math.max(topError,error);
          else bevelGap=Math.min(bevelGap,error);
          vertices.push({side,p});
        }
      }
      if(material==='Gold')for(let j=0;j<indices.length;j+=3){
        const [a,b,c]=Array.from(indices.subarray(j,j+3),index=>vertices[index]);
        a.side.letters.push([a.p,b.p,c.p]);
      }
    }
    expect(clearance).toBeGreaterThan(.01);
    expect(topError).toBeLessThan(.0001);
    expect(bevelGap).toBeGreaterThan(.0002);
    for(const [i,{value,up,goldDepth}] of faces.entries()){
      const {surface,gold,cut,letters}=sides[i];
      expect(gold).toBeCloseTo(goldDepth,5);
      expect(gold).toBeLessThan(surface-.001);
      expect(cut).toBeLessThan(gold-.001);
      const vertical=new Vector3(...up),horizontal=vertical.clone().cross(axes[i]);
      const rows=bands(letters,vertical);
      expect(rows.length).toBe([6,9].includes(value)?3:2);
      const digits=bands(rows.at(-2),horizontal);
      expect(digits.length).toBe(name==='t100-tens'?2:String(value).length);
      const crown=name.startsWith('t100')?0:values.at(-1);
      expect(bands(rows.at(-1),horizontal).length).toBe(value===crown?3:1);
    }
  });
});
