import {
  Bone, BufferAttribute, BufferGeometry, DoubleSide, Group, InterleavedBuffer, InterleavedBufferAttribute,
  Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, Skeleton, SkinnedMesh, Texture, sRGBEncoding,
} from 'three';
import { JOINTS, decodeAstrid86, layers, pose86, sampleAstrid86 } from '../map/prometheus/astrid-86-data.js';
import { applySwordPose } from '../map/prometheus/sword-body.js';
import { turn } from '../map/prometheus/rig-turn.js';
import { evalinModel } from '../map/prometheus/evalin-42.js';
import { lyraModel } from '../map/prometheus/lyra-40.js';
import { buildSurfaces } from '../map/prometheus/ally-surface.js';
import { evalinSurfaces } from '../map/prometheus/evalin-max.js';
import { lyraSurfaces } from '../map/prometheus/lyra-max.js';

// Match the same named player characters as PROMETHEUS exploration. A different
// character can use only its own already-authorized figure, never another hero.
function modelFor(character) {
  if (!character || character.isNpc || character.data?.isNpc) return null;
  const name = String(character.identity?.namn || character.name || character.data?.identity?.namn || '')
    .normalize('NFC').trim();
  if (/^Astrid Eldhjärta$/iu.test(name)) return 'astrid';
  if (/^Lyra Gråväv$/iu.test(name)) return 'lyra';
  if (/^Evalin Hugger(?: från Caddo)?$/iu.test(name)) return 'evalin';
  return null;
}

// The combat guard holds the sword high across the middle wall. Lower
// the whole sword arm with the same wrist and shoulder solver as on the
// map. The point stays off the floor and the original grip remains intact.
const zero = [0,0,0];
const atRest = {
  weight:1, upper:[-.52,-.89,-.1], forearm:[-.24,-.85,.56],
  pitch:2.45, roll:-.56, chest:zero, shift:zero, cover:zero, shield:zero, look:zero,
};

// Film export: same 76-joint palette, sword, shield and neutral loop as the
// map. The hall never loads combat, a second renderer or a second animation loop.
async function loadRig(key, quality, signal, read, compact) {
  const file = key === 'astrid' ? (quality === 'max' ? 'astrid-86-film.bin' : 'astrid-86.bin')
    : key === 'lyra' ? 'lyra-40.bin' : 'evalin-42.bin';
  const response = await read('/features/map/prometheus/' + file, {signal});
  if (!response.ok || !response.body) throw Error('PROMETHEUS · ' + key);
  const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'), {signal})).arrayBuffer();
  signal?.throwIfAborted();
  if (key === 'astrid') {
    const {motion, groups} = decodeAstrid86(bytes);
    return {
      count: JOINTS,
      parts: Array.from(groups, ([name, data]) => ({ name, data })),
      sample(palette, time) {
        sampleAstrid86(motion, pose86(0, {time}), palette);
        applySwordPose(palette, atRest);
      },
    };
  }
  const lyra = key === 'lyra';
  const rig = lyra ? lyraModel(bytes) : evalinModel(bytes);
  let surfaces;
  // Reuse the studio surface decoders and worker. The standalone compact
  // edition needs only the base skin and motion tracks above.
  if (!compact && quality === 'max') {
    try {
      surfaces = lyra ? await lyraSurfaces(signal, undefined, read)
        : await evalinSurfaces(signal, undefined, rig, 'boardReal');
    } catch (error) {
      signal.throwIfAborted();
      console.warn('Använder figurens kompakta modell.', error);
    }
  }
  const evalin = surfaces && !lyra ? {evalin134:true, evalin136:true} : undefined;
  return {
    count: rig.info.n,
    parts: surfaces || buildSurfaces(key, rig, quality === 'max'),
    sample(palette, time) {
      // Original three-row Z-up transforms -> Y up, +Z forward.
      const rows = lyra ? rig.sample('idle', time % rig.info.loops.idle[2]) : rig.sample(0, time, evalin);
      for (let k = 0, j = 0; k < rows.length; k += 12, j += 16) {
        for (let n = 0; n < 4; n++) {
          const i = j + 4*n;
          palette[i] = rows[k+n];
          palette[i+1] = rows[k+n+8];
          palette[i+2] = -rows[k+n+4];
        }
        palette[j+15] = 1;
      }
    },
  };
}

function surface({name, data}, skeleton, key) {
  const geometry = new BufferGeometry();
  const packed = data.normals.format === 'snorm16x4';
  geometry.setAttribute('normal', packed
    ? new InterleavedBufferAttribute(new InterleavedBuffer(data.normals.buffer.data, 4), 3, 0, true)
    : new BufferAttribute(data.normals, 3));
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('color', new BufferAttribute(data.colors, 4));
  geometry.setAttribute('skinIndex', new BufferAttribute(data.joints, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(data.weights, 4, data.weights instanceof Uint8Array));
  if (name === 'grip' && data.morphTargets?.length) {
    // The hand remains closed over the spear during the entire idle loop.
    const delta = data.morphTargets[0].positions;
    for (let i=0; i<delta.length; i++) data.positions[i] += delta[i];
  }
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  const [roughness,metalness] = (key === 'astrid' && layers[name]) ||
    (['gold','brass','iron'].includes(name) ? [.33,.68] : [.62,0]);
  const material = new MeshStandardMaterial({
    vertexColors: true, side: DoubleSide, metalness,
    roughness: ['eyes','gem'].includes(name) ? .22 : roughness,
    emissive: name === 'gem' ? 0x1265bf : 0x000000,
    ...(name === 'cornea' ? {transparent:true, opacity:.055, depthWrite:false} : {}),
  });
  // Mixed winding on the original rig. Preserve the
  // authored normals on both sides, as on the PROMETHEUS board.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#undef DOUBLE_SIDED\n#include <normal_fragment_begin>');
  };
  const mesh = new SkinnedMesh(geometry, material);
  mesh.name = name;
  mesh.bindMode = 'detached';
  mesh.bind(skeleton, new Matrix4());
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const gaze = {
  astrid: [[5,6,67,68,69], [.006,1.454,.041]],
  lyra: [Array.from({length:21},(_,i) => 6+i), [-.0164,1.49,.0132]],
  evalin: [[3,4,5,6,7,8,24,25,41,42,43,44,45,46,47,48,49,50,62,63,64,65,66,67], [0,.9,.03]],
};

function mirrorFor(character, key) {
  // Astrid and Evalin's bind pose puts the weapon in the right hand.
  // The canonical Astrid exploration kit is left-handed. An authored kit
  // takes precedence, using the same role resolver as the character sheet.
  if (key === 'lyra') return false;
  const source = character.data?.currentEquipment && !character.currentEquipment ? character.data : character;
  const roles = globalThis.aleaArmRoles;
  const hand = roles?.explicit?.(source) || (source.currentEquipment && roles?.resolve?.(source));
  return hand ? hand === 'leftHand' : key === 'astrid';
}

// A single layer with vertex opacity anchors the feet on the dais
// even in the lower quality modes, without a shadow-map pass.
function contactShadow(key) {
  const size = key === 'evalin' ? .92 : 1.28;
  const geometry = new PlaneGeometry(size, size, 22, 22);
  const pos = geometry.attributes.position;
  const color = new Float32Array(pos.count*4);
  for (let i=0; i<pos.count; i++) {
    const x = pos.getX(i)/size, y = pos.getY(i)/size;
    const spread = x*x + 1.65*y*y;
    const foot = (Math.abs(x)-.17)**2 + .75*y*y;
    color[i*4+3] = .49*Math.exp(-19*spread) + .61*Math.exp(-117*foot);
  }
  geometry.setAttribute('color', new BufferAttribute(color, 4));
  const mesh = new Mesh(geometry, new MeshBasicMaterial({
    transparent:true, depthWrite:false, vertexColors:true, toneMapped:false,
  }));
  mesh.rotation.x = -Math.PI/2;
  mesh.position.y = .002;
  return mesh;
}

function actor(key, rig, mirror) {
  const group = new Group();
  group.name = 'PROMETHEUS · ' + key;
  // The animation already includes hierarchy and inverse bind. Use one
  // detached skeleton, shared by every material. Only joint matrices change.
  const bones = Array.from({length:rig.count}, () => new Bone());
  const skeleton = new Skeleton(bones);
  const palette = new Float32Array(16 * rig.count);
  const model = new Group();
  const shadow = contactShadow(key);
  group.add(model, shadow);
  for (const part of rig.parts) model.add(surface(part, skeleton, key));
  // Retain the trio's different heights and anchor the soles at floor level.
  model.scale.setScalar(key === 'astrid' ? 1.12 : key === 'lyra' ? 1.05 : 1);
  if (mirror) model.scale.x *= -1;
  if (key === 'astrid') model.position.y = .022;
  let previous, look = 0;
  function update(seconds, wallKind) {
    const goal = wallKind === 'award' ? -.31 : wallKind === 'badge' ? .31 : 0;
    const dt = previous == null ? 0 : Math.max(0, seconds - previous);
    previous = seconds;
    look += (goal - look) * (1 - Math.exp(-5*dt));
    rig.sample(palette, seconds * .74);
    const [chain, pivot] = gaze[key];
    // Wall signs are in room coordinates. Reverse the local angle for
    // both a mirrored kit and the over-the-shoulder view.
    const facingAway = Math.cos(group.rotation.y) < 0;
    const yaw = mirror !== facingAway ? -look : look;
    turn(palette, chain, pivot, [-.045, yaw, key === 'evalin' ? yaw * .32 : 0], 1);
    for (let i = 0; i < bones.length; i++) bones[i].matrixWorld.fromArray(palette, 16*i);
  }
  update(0, 'overview');
  return {
    group, update,
    dispose() {
      group.removeFromParent();
      for (const mesh of model.children) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      shadow.geometry.dispose();
      shadow.material.dispose();
      skeleton.dispose();
    },
  };
}

async function cutout(character, url, signal) {
  const images = character.figureImages || character.data?.figureImages;
  for (const src of new Set([url, images?.armored, images?.base])) {
    if (signal?.aborted) return null;
    if (typeof src !== 'string' || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(src)) continue;
    const image = new Image();
    image.src = src;
    try { await image.decode(); } catch { continue; }
    if (signal?.aborted || !image.naturalHeight) return null;
    const map = new Texture(image);
    map.encoding = sRGBEncoding;
    map.needsUpdate = true;
    const geometry = new PlaneGeometry(1.9 * image.naturalWidth / image.naturalHeight, 1.9);
    const material = new MeshBasicMaterial({map, transparent:true, alphaTest:.02, toneMapped:false});
    const group = new Group();
    const figure = new Mesh(geometry, material);
    figure.position.y = .95;
    group.add(figure);
    return {group, update() {}, dispose() {
      group.removeFromParent();
      map.dispose();
      material.dispose();
      geometry.dispose();
    }};
  }
  return null;
}

export async function createRoomHero(character, {
  cutoutUrl, quality='max', signal=new AbortController().signal, read=fetch, compact=read !== fetch,
} = {}) {
  if (!character || signal?.aborted) return null;
  const key = modelFor(character);
  if (key) {
    try {
      const rig = await loadRig(key, quality, signal, read, compact);
      return signal?.aborted ? null : actor(key, rig, mirrorFor(character, key));
    } catch (error) {
      if (signal?.aborted) return null;
      console.warn('Kunde inte läsa troférummets 3D-figur.', error);
    }
  }
  return cutout(character, cutoutUrl, signal);
}
