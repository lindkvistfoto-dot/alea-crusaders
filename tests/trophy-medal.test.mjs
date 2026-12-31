import {describe, expect, it, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {fitName, recipient, isChapelMedal, engrave} from '../dev-tests/trophy-medal/inscription.js';
import {createPedestal} from '../dev-tests/trophy-medal/podium.js';

describe('Skelettbyns hemlighet • MAX',()=>{
  it('only takes over the exact adventure, irrespective of capitalisation',()=>{
    expect(isChapelMedal(' Skelettbyns  Hemlighet ')).toBe(true);
    for(const s of ['Skelettbyn','Skelettbyns Hemlighet II','Skelettbane',null])expect(isChapelMedal(s)).toBe(false);
  });
  it('reads the selected recipient and clears a previous inscription even with no recipient',()=>{
    const picker={value:'hero1',selectedOptions:[{textContent:'Lyra Gråväv'}]};
    expect(recipient(picker)).toBe('Lyra Gråväv');
    picker.selectedOptions[0].textContent='Evalin Hugger från Caddo';
    expect(recipient(picker)).toBe('Evalin Hugger från Caddo');
    picker.value='';
    expect(recipient(picker)).toBe('');
    const clearRect=vi.fn();
    engrave({width:800,height:136,getContext:()=>({clearRect})},recipient(picker));
    expect(clearRect).toHaveBeenCalledWith(0,0,800,136);
  });
  it('fits long names and accents between the fixed stars',()=>{
    const box={width:1475,actualBoundingBoxAscent:101,actualBoundingBoxDescent:32};
    const m=fitName({measureText:()=>box},'Evalin Hugger från Caddo',800,136);
    expect(m.scale*box.width).toBeLessThanOrEqual(784.01);
    expect(m.baseline-m.scale*101).toBeGreaterThan(7);
    expect(m.baseline+m.scale*32).toBeLessThan(129);
  });
  it('keeps the pedestal to one indexed mesh below the medal',()=>{
    const stand=createPedestal(THREE);
    const [mesh]=stand.children;
    expect(stand.children).toHaveLength(1);
    expect(mesh.geometry.index.count/3).toBeLessThan(10000);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox.max.y).toBeCloseTo(0);
    mesh.geometry.dispose();mesh.material.dispose();
  });
  it('loads the shipping mesh through the installed decoder, including reverse UVs',async()=>{
    const bytes=readFileSync(new URL('../dev-tests/trophy-medal/skelettbyn-max.glb',import.meta.url));
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    // Node has no image decoder. Keep the actual compressed geometry, UVs,
    // materials and scene graph. Only stub texture image creation.
    loader.register(()=>({name:'nodeImage',loadTexture:()=>Promise.resolve(new THREE.Texture())}));
    const {scene}=await loader.parseAsync(Uint8Array.from(bytes).buffer,'');
    const parts=scene.children;
    const back=parts.find(p=>p.material.name.startsWith('Krönika'));
    expect(back.geometry.attributes.uv.count).toBe(back.geometry.attributes.position.count);
    expect(back.material.normalMap).toBeTruthy();
    expect(parts.reduce((n,p)=>n+p.geometry.index.count/3,0)).toBe(380900);
    expect(parts.every(p=>Number.isFinite(p.geometry.attributes.position.getX(0)))).toBe(true);
    expect(new THREE.Box3().setFromObject(scene).getSize(new THREE.Vector3()).y).toBeCloseTo(.1514,3);
  });
});
