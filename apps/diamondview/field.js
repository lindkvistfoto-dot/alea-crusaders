import {CanvasSource, Texture} from 'pixi.js';
import {CubeGeometry, Geometry3D, Material3D, Mesh3D, PlaneGeometry, buildCylinderBuffers} from '@pixi/3d';
import {fieldBit} from './field-shader.js';

export const BASE = 90 * .3048;
export const SIDE = BASE / Math.SQRT2;
export const RUBBER = 60.5 * .3048;
export const MOUND = .254;
const TAU = 2 * Math.PI;
const arc = (a, r) => [Math.sin(a) * r, -Math.cos(a) * r];
const fence = a => 98 + 23.92 * Math.cos(2 * a);

function seededRandom(seed) {
  return () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
}

function texture(canvas, repeat = false) {
  const source = new CanvasSource({
    resource: canvas, width: canvas.width, height: canvas.height, resolution: 1,
    autoGenerateMipmaps: true, maxAnisotropy: repeat ? 8 : 4,
    addressMode: repeat ? 'repeat' : 'clamp-to-edge',
  });
  return new Texture({source});
}

// The wide shot only needs the broad colours. Detail is added at world scale
// in the shader. The full-field colour map costs 12 MiB before mip levels.
function surface() {
  const c = document.createElement('canvas');
  const scale = 8;
  c.width = 256 * scale;
  c.height = 192 * scale;
  const g = c.getContext('2d');
  g.setTransform(scale, 0, 0, scale, c.width / 2, 154 * scale);
  let seed = 19;
  const rnd = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  function paint(color) { g.fillStyle = color; g.fill(); }
  function disk(x,z,r,color) {
    g.beginPath(); g.arc(x,z,r,0,TAU); paint(color);
  }
  function path(vertices) {
    g.beginPath();
    for (const [x,z] of vertices) g.lineTo(x,z);
  }
  function line(points, color, width) {
    path(points); g.strokeStyle = color; g.lineWidth = width; g.stroke();
  }
  const clay = '#b36d46';
  g.fillStyle = '#446e35'; g.fillRect(-128,-154,256,192);
  // Alternating mower passes. Keep the centre line visible in the long lens.
  for (const rotation of [Math.PI / 4, -Math.PI / 4]) {
    g.save(); g.rotate(rotation);
    g.fillStyle = 'rgba(171,218,101,.115)';
    for (let x = -180; x < 180; x += 11) {
      g.fillRect(x,-180,5.5,360);
      g.fillStyle = 'rgba(217,222,141,.068)';
      g.fillRect(x,-180,.13,360);
      g.fillStyle = 'rgba(171,218,101,.115)';
    }
    g.restore();
  }
  const warning = [];
  for (let i=0; i<=180; i++) {
    const a = i * Math.PI / 360 - Math.PI / 4;
    warning.push(arc(a,fence(a)-1.5));
  }
  line(warning, '#ac6846', 6.1);
  line([warning[0],[-68,-45],[-10,12.9],[10,12.9],[68,-45],warning.at(-1)], '#a66643',3.5);
  const a = SIDE;
  // Raked infield with an arc around the pitching rubber and grass cutout.
  const x = RUBBER / 2 + Math.sqrt((29.1**2 - RUBBER**2 / 2) / 2);
  const t = Math.atan2(x, x - RUBBER);
  const clayEdge = [[-a,-a],[-x,-x]];
  for(let i=0;i<=120;i++){
    const [dx,dz] = arc(t*(i/60-1),29.1);
    clayEdge.push([dx,dz-RUBBER]);
  }
  clayEdge.push([a,-a],[a-2,-a-1.6],[0,-a*2+3],[-a+2,-a-1.6]);
  paintPath(clayEdge,clay);
  function paintPath(points, color){path(points);paint(color);}
  for(const sign of [-1,1]){
    const end=[sign*a,-a];
    line([[0,0],end],clay,1.55);
    line([end,[0,-2*a]],clay,4.35);
    disk(...end,3.8,clay);
    disk(sign*11,2,1.53,clay);
    line([[0,0],end],'rgba(240,181,125,.22)',.84);
    line([end,[0,-2*a]],'rgba(240,181,125,.20)',1.55);
  }
  disk(0,-2*a,3.5,clay);
  disk(0,-RUBBER,2.94,clay);
  disk(0,-.1,3.96,clay);
  for (let i=0;i<14500;i++){
    let [x,z] = i%2?[rnd()*88-44,rnd()*43-45]:[rnd()*80-40,rnd()*70-92];
    disk(x,z,rnd()*.85, i%3?'rgba(248,216,122,.022)':'rgba(34,54,30,.035)');
  }
  for(const [x,z] of [[a,-a],[-a,-a],[0,-2*a],[0,0]]){
    const haze=g.createRadialGradient(x,z,.1,x,z,2.3);
    haze.addColorStop(0,'rgba(122,50,24,.4)'); haze.addColorStop(1,'rgba(139,53,32,0)');
    disk(x,z,2.3,haze);
    for(let i=0;i<130;i++){
      const dx=x+(rnd()-.5)*2.1,dz=z+(rnd()-.5)*2.5;
      line([[dx,dz],[dx+rnd()*.25,dz-rnd()*.22]],i%2?'#96523545':'#f3bf8540',rnd()*.11);
    }
  }
  return texture(c);
}

function grainMap() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const image = g.createImageData(c.width, c.height);
  const bytes = image.data;
  const stride = c.width * 4;
  const rnd = seededRandom(5);
  const randomByte = () => Math.floor(rnd() * 256);
  for (let i = 0; i < bytes.length; i += 4) {
    // Stretch the grass grain along the blades. Clay grains are isotropic.
    bytes[i] = i >= stride ? (randomByte() + bytes[i - stride]) / 2 : randomByte();
    bytes[i + 1] = randomByte();
    bytes[i + 2] = randomByte();
    bytes[i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  return texture(c, true);
}

function plateMap() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ece6d8';
  g.fillRect(0, 0, c.width, c.height);
  g.beginPath();
  for (const [x, y] of [[128,256], [256,128], [256,0], [0,0], [0,128]]) g.lineTo(x, y);
  g.closePath();
  // Dust catches in the rubber bevel around the white inset.
  for (const [size, colour] of [[22,'#d7c6af'], [12,'#ba9b7d'], [8,'#41362c']]) {
    g.lineWidth = size;
    g.strokeStyle = colour;
    g.stroke();
  }
  const rnd = seededRandom(92);
  g.fillStyle = 'rgba(136,76,41,.34)';
  for (let i = 0; i < 1450; i++) {
    const x = rnd() * c.width;
    const y = i % 2 ? rnd() * c.height : c.height - Math.abs(x - 128) - rnd() ** 2 * 53;
    g.fillRect(x, y, 1 + rnd() * 2, rnd() * 2);
  }
  return texture(c);
}

function chalkMap() {
  const c = document.createElement('canvas');
  c.width = c.height = 2048;
  const g = c.getContext('2d');
  const scale = c.width / 4; // 512 texels/metre, ~34 across a batter's-box line.
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(scale, 0, 0, scale, 2 * scale, 1.4 * scale);
  const rnd = seededRandom(132);
  g.strokeStyle = '#f00';
  g.lineWidth = .066;
  for (const s of [-1, 1]) g.strokeRect(s * .368, -1.13, s * 1.22, 1.83);
  g.beginPath();
  g.moveTo(-.55, .70);
  g.lineTo(-.55, 2.33);
  g.lineTo(.55, 2.33);
  g.lineTo(.55, .70);
  g.lineWidth = .062;
  g.stroke();

  // Light wear in the sixth inning, with crumbs along the inner edges.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 1100; i++) {
      const z = rnd() * 1.81 - 1.12;
      const x = s * (.368 + (rnd() - .5) * .104);
      g.fillStyle = i % 3 ? 'rgba(0,0,0,.32)' : 'rgba(255,0,0,.36)';
      g.fillRect(x, z, .002 + rnd() * .004, .002 + rnd() * .009);
    }
  }

  // One shoe drags across the inner edge of the right-handed batter's box.
  // Add green and blue without modifying the original red coverage.
  g.globalCompositeOperation = 'lighter';
  g.translate(-.368, -.64);
  g.rotate(-Math.PI / 4);
  g.lineCap = 'round';
  for (let i = 0; i < 65; i++) {
    const y = (rnd() + rnd() - 1) * .103;
    const x = -.16 + rnd() * .11;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + .10 + rnd() * .19, y + rnd() * .009);
    g.strokeStyle = 'rgba(0,255,0,.27)';
    g.lineWidth = .002 + rnd() * .009;
    g.stroke();
  }
  g.fillStyle = 'rgba(0,0,255,.32)';
  for (let i = 0; i < 320; i++) {
    const y = (rnd() + rnd() - 1) * .103;
    g.fillRect(.04 - y + rnd() ** 2 * .18, y, .002 + rnd() * .012, .003);
  }
  return texture(c);
}

// The batter breaks for first 0.33 s after contact, then crosses the chalk.
// Replay time alone controls the imprint, including when seeking backwards.
export function exitWear(seconds, hitAt) {
  const u = Math.max(0, Math.min(1, (seconds - hitAt - .67) / .15));
  return u * u * (3 - 2 * u);
}

export function buildField(scene, hitAt) {
  const material = new Material3D({
    baseColorTexture: surface(), roughness: .96,
    textures: {groundGrain: grainMap(), plateChalk: chalkMap()},
    extraBits: [fieldBit],
  });
  const turf = new Mesh3D({
    parent: scene, label: 'Diamond', material, castShadow: false,
    geometry: new PlaneGeometry({width: 256, height: 192, flipV: true}),
  });
  turf.rotation.x = -Math.PI / 2;
  turf.position.z = -58;

  const rubber = new Material3D({baseColor: 0xfff9ea, roughness: .91});
  const bag = new CubeGeometry({width: .4572, height: .092, depth: .4572});
  for (const [x, z] of [[SIDE-.32, -SIDE], [0, -2*SIDE], [.32-SIDE, -SIDE]]) {
    const base = new Mesh3D({parent: scene, geometry: bag, material: rubber});
    base.position.set(x, .046, z);
    base.rotation.y = Math.PI / 4;
  }
  const plate = new Mesh3D({
    parent: scene, label: 'Home plate', castShadow: false,
    material: new Material3D({baseColorTexture: plateMap(), roughness: .88}),
    geometry: new Geometry3D({
      positions: new Float32Array([0,0,0, .216,0,-.216, .216,0,-.432, -.216,0,-.432, -.216,0,-.216]),
      normals: new Float32Array([0,1,0, 0,1,0, 0,1,0, 0,1,0, 0,1,0]),
      uvs: new Float32Array([.5,1, 1,.5, 1,0, 0,0, 0,.5]),
      indices: new Uint16Array([0,1,2, 0,2,3, 0,3,4]),
    }),
  });
  plate.position.y = .006;

  // Project the same colour map over the mound and the turf below it.
  const hill = buildCylinderBuffers(.76, 2.75, MOUND + .004, 72, 1, false);
  const moundZ = -RUBBER + .24;
  for (let i = 0; i < hill.positions.length / 3; i++) {
    hill.uvs[i * 2] = .5 + hill.positions[i * 3] / 256;
    hill.uvs[i * 2 + 1] = (154 + moundZ + hill.positions[i * 3 + 2]) / 192;
  }
  const mound = new Mesh3D({
    parent: scene, geometry: new Geometry3D(hill), material, castShadow: false,
  });
  mound.position.set(0, MOUND / 2 - .002, moundZ);
  const slab = new Mesh3D({
    parent: scene, material: rubber,
    geometry: new CubeGeometry({width: .61, height: .018, depth: .1524}),
  });
  slab.position.set(0, MOUND + .009, -RUBBER - .076);

  return {update(seconds) { material.data.exitWear = exitWear(seconds, hitAt); }};
}
