import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { createRoomHero } from '../features/trophy-room/room-hero.js';

it.each([
  ['Astrid Eldhjärta', 'astrid-86-film.bin', 76],
  ['Lyra Gråväv', 'lyra-40.bin', 160],
  ['Evalin Hugger från Caddo', 'evalin-42.bin', 68],
])('animates %s from one local model, shares a skeleton and releases its resources', async (name, file, count) => {
  const read = vi.fn(async path => new Response(await readFile('.' + path)));
  const actor = await createRoomHero({identity: {namn: name}}, {read, quality:'max'});
  expect(read.mock.calls.map(([path]) => path)).toEqual(['/features/map/prometheus/' + file]);
  const meshes = actor.group.children[0].children;
  expect(actor.group.children[0].scale.x < 0).toBe(name.startsWith('Astrid'));
  const {skeleton} = meshes[0];
  expect(skeleton.bones.length).toBe(count);
  expect(meshes.every(m => m.isSkinnedMesh && m.skeleton === skeleton)).toBe(true);
  skeleton.update();
  const start = skeleton.boneMatrices.slice();
  actor.update(1.6, 'badge');
  skeleton.update();
  expect(skeleton.boneMatrices.every(Number.isFinite)).toBe(true);
  expect(skeleton.boneMatrices.some((v,i) => Math.abs(v - start[i]) > .01)).toBe(true);
  if (name.startsWith('Astrid')) {
    const blade = actor.group.getObjectByName('blade');
    const point = new Vector3();
    const positions = blade.geometry.attributes.position;
    for (let i=0; i<positions.count; i++) {
      blade.boneTransform(i, point.fromBufferAttribute(positions, i));
      if (point.y < .1 || point.y > 1.15) throw Error('Sword must clear the dais and the central medal');
    }
  }
  const release = vi.spyOn(skeleton, 'dispose');
  actor.dispose();
  expect(release).toHaveBeenCalledOnce();
});

it('does not request another character’s model or trust an arbitrary cutout URL', async () => {
  const read = vi.fn();
  const cutoutUrl = 'https://example.org/hero.png';
  for (const character of [{name:'Astrid'}, {name:'Lyra Gråväv', isNpc:true}, {name:'Evalin Hugger II'}, null]) {
    expect(await createRoomHero(character, {read,cutoutUrl})).toBeNull();
  }
  expect(await createRoomHero({name:'Astrid Eldhjärta'}, {read,signal:AbortSignal.abort()})).toBeNull();
  expect(read).not.toHaveBeenCalled();
});

it.each([
  ['Lyra Gråväv', 'lining'],
  ['Evalin Hugger', 'featherCoverts'],
])('resolves %s studio surfaces from the bundled assets in MAX', async (name, detail) => {
  const read = vi.fn(async path => new Response(await readFile('.' + path)));
  vi.stubGlobal('fetch', read);
  try {
    const actor = await createRoomHero({name}, {quality:'max'});
    expect(actor.group.getObjectByName(detail)?.isSkinnedMesh).toBe(true);
    expect(read.mock.calls.every(([url]) => url.startsWith('/features/map/prometheus/'))).toBe(true);
    actor.dispose();
  } finally {
    vi.unstubAllGlobals();
  }
}, 20000);

it('uses only the selected character’s own cutout and cancels stale selections', async () => {
  const armored = 'data:image/webp;base64,QQ==';
  const base = 'data:image/png;base64,Qg==';
  const character = {name:'Yrsa', data:{figureImages:{armored,base}}};
  const read = vi.fn();
  const sources = [];
  vi.stubGlobal('Image', class {
    naturalWidth = 100;
    naturalHeight = 200;
    async decode() {
      sources.push(this.src);
      if (this.src === armored) throw Error('decode');
    }
  });
  try {
    const actor = await createRoomHero(character, {read});
    expect(sources).toEqual([armored,base]);
    expect(actor.group.children[0].material.map.image.src).toBe(base);
    actor.dispose();
    const controller = new AbortController();
    const pending = createRoomHero(character, {read, signal:controller.signal});
    controller.abort();
    expect(await pending).toBeNull();
    expect(read).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
