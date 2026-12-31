import {expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {prepareRelief} from '../dev-tests/trophy-medal/cull.js';
import {shapeRelief} from '../dev-tests/trophy-medal/relief.js';

it('retains the original draw range on small or two-sided meshes', () => {
  for (const mesh of [new THREE.Mesh(new THREE.PlaneGeometry()),
    new THREE.Mesh(new THREE.PlaneGeometry(1,1,80,80), new THREE.MeshBasicMaterial({side: THREE.DoubleSide}))]) {
    const index = mesh.geometry.index;
    prepareRelief(mesh)(new THREE.PerspectiveCamera());
    expect(mesh.geometry.index).toBe(index);
    expect(mesh.geometry.drawRange.count).toBe(Infinity);
  }
});

it('omits exclusively back-facing triangles on both sculpted reliefs and restores full range', async () => {
  const data = readFileSync(new URL('../dev-tests/trophy-medal/skelettbyn-max.glb', import.meta.url));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({name:'nodeImage', loadTexture:() => Promise.resolve(new THREE.Texture())}));
  const {scene} = await loader.parseAsync(Uint8Array.from(data).buffer, '');
  const camera = new THREE.PerspectiveCamera();
  scene.position.y = .681;
  scene.scale.setScalar(7.4);
  const reliefs = scene.children.filter(o => o.material.name.startsWith('Gravkapellet') || o.material.name.startsWith('Krönika'));
  expect(reliefs).toHaveLength(4);
  for (const mesh of reliefs) {
    shapeRelief(mesh);
    const update = prepareRelief(mesh);
    const {index, attributes, drawRange} = mesh.geometry;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    let min = Infinity, max = 0;
    for (let i = 0; i < 16; i++) {
      camera.position.set(0, i % 2 ? .626 : 1.29, i % 2 ? 1.86 : 4.23);
      scene.rotation.set(.33 * Math.sin(i), Math.PI * i / 8, 0);
      scene.updateMatrixWorld(true);
      update(camera);
      min = Math.min(min, drawRange.count);
      max = Math.max(max, drawRange.count);
      for (let j = drawRange.count; j < index.count; j += 3) {
        const point = (v, k) => v.fromBufferAttribute(attributes.position, index.getX(j + k)).applyMatrix4(mesh.matrixWorld);
        point(a, 0);
        point(b, 1).sub(a);
        point(c, 2).sub(a);
        if (b.cross(c).dot(a.sub(camera.position)) <= 0) throw Error('A potentially visible face was skipped');
      }
    }
    expect(max).toBe(index.count);
    expect(min).toBeLessThan(index.count / 2);
    update(new THREE.OrthographicCamera());
    expect(drawRange.count).toBe(index.count);
  }
});
