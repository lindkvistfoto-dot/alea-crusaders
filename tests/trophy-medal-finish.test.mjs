import {expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {drape,reverseHeight,shapeRelief} from '../dev-tests/trophy-medal/relief.js';

it('cuts the chapter ring below its edges while keeping the nameplate level',()=>{
  expect(reverseHeight(0,-300)).toBeLessThan(0);
  expect(reverseHeight(0,-335)).toBeGreaterThan(0);
  expect(reverseHeight(0,-266)).toBeGreaterThan(0);
  expect(reverseHeight(0,0)).toBeGreaterThan(reverseHeight(-70,0));
  for(const x of [-210,-130,0,130,210])expect(reverseHeight(x,105)).toBe(15);
  for(const x of [-348,348])expect(reverseHeight(x,0)).toBe(0);
  for(const x of [-260,260])expect(drape(x,634)).toBe(0);
});

it('shapes the MAX cloth and its seam together, retaining UVs and the original chapel',async()=>{
  const data=readFileSync(new URL('../dev-tests/trophy-medal/skelettbyn-max.glb',import.meta.url));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(()=>({name:'mockTexture',loadTexture:()=>Promise.resolve(new THREE.Texture())}));
  const {scene}=await loader.parseAsync(Uint8Array.from(data).buffer,'');
  let folds=0,reverse=0;
  for(const mesh of scene.children){
    const {position:p,normal:n,tangent:t,uv}=mesh.geometry.attributes;
    const before=p.array.slice(), oldUV=uv?.array.slice();
    const cloth=mesh.name.startsWith('Ordensband');
    const back=!cloth && mesh.material.name.startsWith('Krönika');
    shapeRelief(mesh);
    expect(uv?.array.every((v,i)=>v===oldUV[i])??true).toBe(true);
    if(!cloth&&!back){
      expect(p.array.every((v,i)=>v===before[i])).toBe(true);
      continue;
    }
    let changes=0,err=0,normError=0;
    for(let i=0;i<p.count;i++){
      const delta=(p.getZ(i)-before[3*i+2])*10000;
      if(Math.abs(delta)>.05)changes++;
      if(cloth)err=Math.max(err,Math.abs(delta-drape(p.getX(i)*10000,p.getY(i)*10000)));
      const length=(v)=>Math.hypot(v.getX(i),v.getY(i),v.getZ(i));
      normError=Math.max(normError,Math.abs(length(n)-1),Math.abs(length(t)-1));
    }
    expect(err).toBeLessThan(.001);
    expect(normError).toBeLessThan(.002);
    if(changes>100)cloth?folds++:reverse++;
  }
  expect(folds).toBe(3);
  expect(reverse).toBe(1);
});
