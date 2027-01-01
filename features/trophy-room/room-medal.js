import * as THREE from 'three';

const TAU = Math.PI * 2;
const ranks = new Map([['bronze','BRONS'],['silver','SILVER'],['gold','GULD']]);
const alloys = {
  pewter: { metal: 0x8e8984, bright: '#eddac0', mid: '#998573', shade: '#342820' },
  bronze: { metal: 0xcd7945, bright: '#ffcb8e', mid: '#ad5b2b', shade: '#421e10' },
  silver: { metal: 0xd7e2ee, bright: '#f4f6ff', mid: '#9ea7b8', shade: '#343442' },
  gold: { metal: 0xffc064, bright: '#fff3b1', mid: '#dfa343', shade: '#643812' },
};

// Front & reverse are drawn in the same 1000-unit die, with (0,0) at its centre.
function die(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.setTransform(size / 1000, 0, 0, size / 1000, size / 2, size / 2);
  return c;
}

function gradient(c, y, end, ...colors) {
  const g = c.createLinearGradient(0, y, 0, end);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}

function path(c, d, fill, stroke = '', width = 1) {
  const p = new Path2D(d);
  if (fill) { c.fillStyle = fill; c.fill(p,'evenodd'); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(p); }
}

function circle(c, x, y, r, fill, stroke = '', width = 1) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
}

function repeat(c, n, draw) {
  c.save();
  for (let i = 0; i < n; i++) {
    draw(i);
    c.rotate(TAU / n);
  }
  c.restore();
}

function star(c, x, y, r, n, color, inner = .44) {
  c.save();
  c.translate(x, y);
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = i * Math.PI / n, d = r * (i % 2 ? inner : 1);
    c.lineTo(Math.sin(a) * d, -Math.cos(a) * d);
  }
  c.closePath();
  c.fillStyle = color;
  c.fill();
  c.restore();
}

function lettering(c, text, y, size, width, color) {
  c.font = 'bold ' + size + 'px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#09060a';
  c.fillText(text, 0, y + 4, width);
  c.fillStyle = color;
  c.fillText(text, 0, y, width);
}

function inscription(c, text, tint) {
  const letters = Array.from(text.toLocaleUpperCase('sv-SE'));
  if (letters.length > 32) letters.splice(31, letters.length, '…');
  const step = Math.min(.156, 3.84 / Math.max(1, letters.length));
  c.save();
  c.rotate(-step * (letters.length - 1) / 2);
  for (const letter of letters) {
    lettering(c, letter, -415, 58, step * 365, tint);
    c.rotate(step);
  }
  c.restore();
}

// The chapel's lancets, rose window and spires are struck directly into the field.
function chapel(c) {
  circle(c, 0, -104, 189, '#b8c5cb', '#fdfbf1', 4);
  circle(c, 0, -104, 206, '', '#b8995e', 3);
  c.save();
  c.translate(0, -104);
  repeat(c, 88, i => path(c, 'M0 -196 L0 ' + (i % 4 ? -210 : -230), '', '#e5c27c', 2));
  c.restore();
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(sign, 1);
    for (let j = 0; j < 5; j++) {
      const x = 138 + j * 47;
      c.save();
      c.translate(x, -100 + (j % 2) * 55 + j * 22);
      c.scale(1 - .08 * j, 1 - .08 * j);
      path(c, 'M-72 340L-72 -18L-54 -18L-54 -89L-39 -84L-39 -32L0 -92L39 -32L39 -82L54 -94L54 -18L72 -18L72 340Z', '#323a44', '#e4dac3', 4);
      path(c, 'M-39 155V-32L0 -92L39 -32V155ZM-58 -98L-47 -192L-35 -98ZM35 -98L47 -192L58 -98Z', '#555660', '#d2ccc3', 3);
      path(c, 'M-16 124L-16 3Q-16 -23 0 -39Q16 -23 16 3V124Z', '#16151f', '#c7ced9', 5);
      c.restore();
    }
    c.restore();
  }
  path(c, 'M-102 -14V-162H-86V-208L-76 -286L-62 -202L-53 -218L-53 -268L-37 -282L0 -389L37 -282L53 -268V-218L62 -202L76 -286L86 -208V-162H102V-14Z', '#171828', '#e9e9dc', 5);
  path(c, 'M-53 -267L0 -293L53 -267M-55 -217L0 -270L55 -217M-76 -185L0 -260L76 -185M0 -357V-294', '', '#918679', 6);
  circle(c, 0, -195, 32, '#30364d', '#ddd6cc', 4);
  c.save();
  c.translate(0, -195);
  repeat(c, 8, () => circle(c, 0, -16, 8, '#b8d7e5'));
  circle(c, 0, 0, 7, '#ecdb9a');
  c.restore();
  for (const x of [-66,-43,-21,0,21,43,66]) {
    c.save();
    c.translate(x, -112);
    path(c, 'M-7 47V-17L0 -32L7 -17V47Z', '#baa780', '#c9c4c1', 2);
    c.restore();
  }
}

// Sculpted planes across the forehead, temporal bones and upper jaw also
// drive the 3D die height, including the branching crack across the brow.
function skull(c) {
  c.save();
  c.translate(0, 66);
  c.scale(1.15,1.15);
  const bone = c.createRadialGradient(-51, -82, 16, -24, -45, 202);
  ['#fffdf3','#e8e4d7','#9ea2a8','#585968','#191726'].forEach((col, i) => bone.addColorStop(i / 4, col));
  path(c, 'M-134 31Q-176 -37 -167 -88C-156 -169 -82 -205 5 -204C111 -201 172 -140 169 -65Q168 -10 137 29L151 57L135 88L92 95L78 155Q0 198 -78 155L-92 95L-135 88L-151 57Z', bone, '#171421', 17);
  for (const sign of [1,-1]) {
    c.save();
    c.scale(sign, 1);
    path(c, 'M10 15C24 -53 124 -79 129 -8Q129 50 69 55Q13 53 10 15Z', '#15121b', '#a8a7a5', 5);
    path(c, 'M23 27Q58 75 110 25Q75 65 23 27M17 -13Q48 -78 121 -52Q67 -62 17 -13', '#dfdccd');
    path(c, 'M130 -69Q172 -38 132 6Q148 -26 130 -69', '#505161');
    path(c, 'M53 62Q113 57 131 15L150 49L131 77L88 89L73 126L54 116L29 90Z', gradient(c, 40, 113, '#fdf6e3','#848693','#393642'), '#24202c', 3);
    path(c, 'M0 15C34 57 45 64 59 72L67 125L0 140Z', gradient(c, 15, 140, '#efe9db','#b6b8bf','#7a7881','#e6e1d7'));
    path(c, 'M0 33C16 39 34 88 23 96Q13 102 0 84Z', '#161822');
    for (let j = 0; j < 4; j++) {
      c.save();
      c.translate(21 * j, 122 - j * j * 1.4);
      c.scale(1 - j * .055, 1 - j * .038);
      path(c, 'M1 43Q-1 -23 22 3V36L18 45Z', gradient(c, 0, 42, '#817d83','#f8f6dd','#bab6b5'), '#2d2424', 3);
      c.restore();
    }
    c.restore();
  }
  const split = 'M-57 -192L-25 -157L-30 -146L-5 -118L-19 -100L4 -74L-4 -65L6 -34M-7 -117L23 -132L30 -152L40 -160M-24 -156L-62 -146L-70 -122L-90 -117';
  c.translate(4,0);
  path(c, split,'','#fff8dd',5);
  c.translate(-4,0);
  path(c, split,'','#24212e',5);
  c.restore();
}

// These are fallback dies. A published ARCANE motif always takes precedence.
const charges = [
  [/första blodet/i,'M0 -155C-36 -60 -96 -28 -96 28C-96 147 96 147 96 28C96 -28 42 -69 0 -155Z M-62 4Q-81 67 -24 72Q-61 50 -62 4Z','#d8172b'],
  [/sköld/i,'M-94 86V-96H-52V-55H-22V-96H22V-55H52V-96H94V86H31V28A31 31 0 0 0 -31 28V86Z'],
  [/livrädd/i,'M0 108C-120 -11 -131 -81 -71 -98Q-25 -108 0 -66Q25 -108 71 -98C131 -81 120 -11 0 108Z M-13 30H13V-1H45V-29H13V-59H-13V-29H-45V-1H-13Z','#cd1d37'],
  [/riddar/i,'M-78 -29Q-75 -121 0 -118Q75 -121 78 -29V78L0 125L-78 78Z M-57 -32V-12L-11 0V88H11V0L57 -12V-32L0 -16Z'],
  [/siste på benen/i,'M-93 57L-114 -69L-57 -11L0 -99L57 -11L114 -69L93 57Z M-86 94V73H86V94Z'],
  [/svärd|fint/i,'M0 -157L24 -104L15 51L85 42L92 69L15 68L11 126H-11L-15 68L-92 69L-85 42L-15 51L-24 -104Z'],
  [/obeveklig/i,'M-9 -115L-91 22L-21 7L-42 121L101 -44L28 -26L87 -115Z'],
  [/alkemist/i,'M-45 -134H45V-107H31V-46L93 72Q106 113 69 113H-69Q-106 113 -93 72L-31 -46V-107H-45Z M-6 -107V-40L-31 6H31L6 -40V-107Z','#38c98b'],
  [/skatt/i,'M-108 -53Q-107 -91 -70 -91H70Q107 -91 108 -53V-20H19V-37H-19V-20H-108Z M-108 -2H-19V26H19V-2H108V90H-108Z'],
  [/drak/i,'M-89 111Q7 82 -49 21L-76 38L-121 13L-70 -44L-49 -101L-26 -80L69 -139L24 -87L119 -64L69 -39L136 -2L85 14L124 87L53 64L61 120Q-9 74 -89 111Z M-51 -31L-8 -47L-29 -22Z'],
];

function charge(c, item, a, glint) {
  const name = item.name;
  if (/skelett/i.test(name)) {
    c.save();
    c.scale(.72,.72);
    c.translate(0,-29);
    skull(c);
    c.restore();
    return;
  }
  if (/vargöga/i.test(name)) {
    path(c,'M-132 0Q0 -154 132 0Q0 154 -132 0Z',glint);
    circle(c,0,0,63,'#ef9004',a.shade,5);
    path(c,'M0 -57Q-36 0 0 57Q36 0 0 -57','#170e1b');
    circle(c,-24,-21,11,'#fff2c7');
    return;
  }
  if (/båg|plymen/i.test(name)) {
    path(c,'M-113 19Q0 -119 113 19Q0 -76 -113 19Z',glint,a.bright,4);
    path(c,'M-113 19L0 89L113 19','',a.bright,6);
    path(c,'M0 -138L36 -68L9 -79V70L29 90V136L0 111L-29 136V90L-9 70V-79L-36 -68Z',glint,a.shade,4);
    return;
  }
  if (/vidstige/i.test(name)) {
    for (const sign of [-1,1]) {
      c.save();
      c.scale(sign,1);
      c.translate(52,42*sign);
      c.rotate(.23);
      path(c,'M-28 25Q-57 -64 -29 -80Q26 -108 36 -53Q40 -2 23 25Z M-27 44H24Q30 92 0 92Q-30 92 -27 44Z',glint,a.bright,4);
      c.restore();
    }
    return;
  }
  if (/elementärt/i.test(name)) {
    const colors = ['#d33812','#e6cb81','#1499dc','#32b181'];
    repeat(c,4,i => path(c,'M-56 -119H56L0 -10Z',colors[i],a.bright,5));
    return;
  }
  if (/vägvisare/i.test(name)) {
    star(c,0,0,161,8,a.mid,.35);
    star(c,0,0,143,4,a.bright,.22);
    circle(c,0,0,25,'#4e8d95',a.shade,5);
    return;
  }
  const found = charges.find(([pattern]) => pattern.test(name));
  if (found) {
    c.save();
    if (/finthugg/i.test(name)) c.rotate(Math.PI/4);
    path(c,found[1],found[2] || glint,a.bright,4);
    c.restore();
    return;
  }
  lettering(c, Array.from(name || 'A')[0].toLocaleUpperCase('sv-SE'), 3, 198, 180, glint);
}

function insignia(c, item, a, special) {
  const glint = gradient(c, -310, 310, a.bright, a.mid, '#fff0bd', a.mid, a.bright);
  if (special) {
    chapel(c);
    skull(c);
    return;
  }
  circle(c, 0, 0, 295, '', a.mid, 4);
  circle(c, 0, 0, 265, '', a.shade, 3);
  repeat(c, 64, i => path(c, 'M0 -281L0 ' + (i % 4 ? -308 : -326),'', a.bright, 4));
  if (item.kind === 'adventure') {
    repeat(c, 8, () => {
      path(c, 'M-49 -63L0 -258L49 -63L0 -15Z', a.mid, a.bright, 4);
      path(c, 'M0 -252L0 -25L43 -64Z', a.shade);
    });
    circle(c, 0, 0, 76, '#131827', a.bright, 9);
    lettering(c, Array.from(item.name || 'A')[0].toLocaleUpperCase('sv-SE'), 3, 100, 120, glint);
    return;
  }
  if (item.kind === 'badge') {
    // Coloured enamel divided by the raised cloisons of the setting.
    const color = '#' + gemColor(item, false).toString(16).padStart(6,'0');
    repeat(c, 12, () => {
      path(c, 'M0 -292L61 -228L0 -164L-61 -228Z',color,a.bright,4);
      path(c, 'M0 -292L0 -164L-61 -228Z', '#0d0e288a');
      circle(c,0,-253,10,a.bright);
    });
    circle(c, 0, 0, 214, '#0c1021', a.mid, 12);
    circle(c, 0, 0, 197, '', a.bright, 3);
    c.scale(1.25,1.25);
  } else {
    for (const sign of [-1, 1]) {
      c.save();
      c.rotate(sign * .76);
      path(c, 'M-26 135V-215L0 -292L26 -215V135ZM-10 130H10V255H-10Z', glint, a.shade, 6);
      path(c, 'M0 110V-280L21 -213V110Z', a.mid);
      path(c, 'M-93 148Q0 94 93 148L76 163Q0 137 -76 163Z', a.mid, a.bright, 5);
      circle(c, 0, 246, 21, a.mid, a.bright, 5);
      c.restore();
    }
    path(c, 'M0 -207Q56 -148 170 -136Q180 123 0 220Q-180 123 -170 -136Q-56 -148 0 -207Z', glint, '#120f13', 9);
    path(c, 'M0 -169Q51 -128 135 -111Q139 94 0 178Q-139 94 -135 -111Q-51 -128 0 -169Z', '#151928', a.shade, 6);
  }
  charge(c,item,a,glint);
}

function laurel(c, a, inset) {
  for (const sign of [1,-1]) {
    c.save();
    c.scale(sign, 1);
    c.rotate(-inset);
    for (let i = 0; i < (inset > .45 ? 7 : 9); i++) {
      const x = 9 - i;
      path(c, 'M0 420L-49 417', '', a.mid, 4);
      c.save();
      c.translate(0,420);
      c.scale(.78 + x / 25,.69 + x / 28);
      path(c, 'M0 0Q-16 0 -51 -22Q-27 -25 0 0M0 0Q-30 4 -46 18Q-22 26 0 0', a.mid);
      path(c, 'M-47 -21L-9 -5M-43 18L-16 9', '', a.bright, 2.4);
      c.restore();
      c.rotate(-.099);
    }
    c.restore();
  }
}

function engravedDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('sv-SE') : '';
}

function reverse(c, item, a, hero, event) {
  c.fillStyle = gradient(c, -300, 340, a.shade, '#201720', '#090811', a.shade);
  c.fillRect(-385,-385,770,770);
  circle(c, 0, 0, 335, '', a.mid, 3);
  circle(c, 0, 0, 325, '', a.shade, 3);
  repeat(c, 8, () => path(c, 'M-130 -310Q-30 -310 0 -266Q30 -310 130 -310', '', a.mid, 3));
  star(c, 0, -185, 57, 8, a.mid);
  star(c, 0, -185, 53, 4, a.bright);
  lettering(c, hero || 'ALEA CRUSADERS', -61, 58, 555, a.bright);
  path(c, 'M-216 0H-20M20 0H216','', a.mid, 3);
  star(c, 0, 0, 12, 4, a.bright);
  const record = event?.title || item.name;
  lettering(c, record.length > 31 ? record.slice(0,30) + '…' : record, 59, 43, 510, a.bright);
  lettering(c, engravedDate(event?.date), 129, 42, 390, a.bright);
  lettering(c, ranks.get(event?.tier) || 'A  ·  C', 208, 32, 176, a.bright);
}

function mint(c, item, a, special, back, hero, event) {
  c.lineJoin = 'round';
  circle(c, 0, 0, 502, gradient(c, -475, 465, a.mid, a.shade, '#17131b', a.shade, a.mid));
  circle(c, 0, 0, 457, '#18151d', a.bright, 4);
  circle(c, 0, 0, 380, '', a.mid, 4);
  inscription(c, item.name, a.bright);
  laurel(c, a, !back && item.stars > 1 ? .53 : .311);
  c.save();
  circle(c, 0, 0, 367, gradient(c, -365, 365, '#090811', item.kind === 'badge' ? '#144974' : '#383644', '#080a16'));
  c.clip();
  if (back) reverse(c, item, a, hero, event);
  else insignia(c, item, a, special);
  c.restore();
  if (back) star(c,0,415,37,8,a.bright);
  if (c.canvas.width < 512) {
    setWallJewels(c,item,special);
    repeat(c, 94, () => circle(c,0,-474,10,a.bright));
    circle(c,0,0,369,'',a.bright,9);
  }
}

// A square grid bent onto a disk avoids the singularity of a radial mesh
// at the centre, where most of the fine modelling is visible.
function relief(context, special, back) {
  const size = back ? 84 : special ? 196 : 144;
  const samples = die(size + 1);
  samples.filter = 'blur(1.2px)';
  samples.imageSmoothingQuality = 'high';
  samples.drawImage(context.canvas, -500, -500, 1000, 1000);
  const bytes = samples.getImageData(0, 0, size + 1, size + 1).data;
  const level = index => {
    const pixel = index * 4;
    return (bytes[pixel] * .33 + bytes[pixel + 1] * .59 + bytes[pixel + 2] * .08) / 255;
  };
  const g = new THREE.PlaneGeometry(2, 2, size, size);
  const { position, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const s = position.getX(i), t = position.getY(i);
    const x = .985 * s * Math.sqrt(1 - t * t / 2);
    const y = .985 * t * Math.sqrt(1 - s * s / 2);
    const r = Math.hypot(x, y);
    const u = (x + 1) / 2, v = (1 - y) / 2;
    // Bilinear sampling prevents relief steps when viewed from the side.
    const tx = u * size, ty = v * size, x0 = Math.floor(tx), y0 = Math.floor(ty);
    const i0 = y0 * (size + 1) + x0, i1 = i0 + size + 1;
    const top = THREE.MathUtils.lerp(level(i0),level(i0 + 1), tx - x0);
    const bottom = THREE.MathUtils.lerp(level(i1),level(i1 + 1), tx - x0);
    const value = THREE.MathUtils.lerp(top,bottom,ty - y0);
    const dome = Math.max(0, 1 - r * r * 2);
    const forehead = Math.max(0, 1 - 8 * (x * x + (y + .045) ** 2));
    const height = back ? .009 : r > .72 ? .016 : special ? .029 + forehead * .054 : .033;
    position.setXYZ(i, x, y, value * height + dome * (back ? .008 : .044));
    uv.setXY(i, u, 1 - v);
  }
  g.computeVertexNormals();
  return g;
}

function finish(c) {
  // Seeded stippling and hairline wear are stable when switching detail views.
  let seed = 267;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  c.save();
  for (let i = 0; i < 4900; i++) {
    c.fillStyle = i % 2 ? '#0701102e' : '#f3e7d739';
    c.fillRect(random() * 1000 - 500, random() * 1000 - 500, random() * 3, 1.5);
  }
  for (let i = 0; i < 320; i++) {
    const x = random() * 1000 - 500, y = random() * 1000 - 500;
    c.rotate(random() * TAU);
    c.fillStyle = i % 2 ? '#0906134d' : '#fff1db30';
    c.fillRect(x, y, random() * 75, random() * 1.5);
  }
  c.restore();
}

// A turned moulding and a reeded coin edge respond separately to raking light.
function bezel(add, metal, shadow) {
  const profile = [
    [.936,-.084],[.94,-.107],[.946,-.113],[.954,-.108],[.966,-.104],[.974,-.112],
    [.986,-.105],[1,-.078],[1,-.055],[.978,-.048],[.978,.048],[1,.055],
    [1,.078],[.986,.105],[.974,.112],[.966,.104],[.954,.108],[.946,.113],
    [.94,.107],[.936,.084]
  ].map(([x,y]) => new THREE.Vector2(x,y));
  add(new THREE.LatheGeometry(profile, 176),metal).rotation.x = Math.PI / 2;
  const edge = new THREE.CylinderGeometry(.995,.995,.102,384,1,true);
  const p = edge.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const s = (i % 385) % 2 ? 1 : .982;
    p.setXYZ(i, p.getX(i)*s, p.getY(i), p.getZ(i)*s);
  }
  edge.computeVertexNormals();
  add(edge,shadow).rotation.x = Math.PI / 2;
  for (const sign of [-1,1]) {
    for (const [r, tube, z] of [[.923,.011,.103],[.757,.009,.105],[.738,.013,.11]]) {
      add(new THREE.TorusGeometry(r,tube,10,160),metal,sign*z);
    }
  }
}

function jewelGeometry() {
  const g = new THREE.BufferGeometry();
  const vertices = [], colors = [];
  const point = (r, i, z) => [r * Math.sin(i * TAU / 10), r * Math.cos(i * TAU / 10), z];
  for (let i = 0; i < 10; i++) {
    const a = point(.51,i,.59), b = point(.51,i+1,.59);
    const l = point(1,i-.5,.08), m = point(1,i+.5,.08);
    vertices.push(0,0,.59,...b,...a, ...a,...b,...m, ...a,...m,...l);
    // Alternating tones imitate the internal reflections of the lower facets.
    for (const v of [.69, i%2 ? .11 : .73, i%3 ? .38 : 1.4]) {
      for (let k=0;k<3;k++) colors.push(v,v,v);
    }
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  return g;
}

function starGeometry() {
  // A folded ridge down each ray catches the light on alternate faces.
  const vertices = [];
  function point(i,z) {
    const a = i * Math.PI / 5, r = i%2 ? .46 : 1;
    return [Math.sin(a) * r, Math.cos(a) * r, z];
  }
  for (let i = 0; i < 10; i++) {
    const a = point(i,.11), b = point(i+1,.11);
    const c = point(i,-.23), d = point(i+1,-.23);
    vertices.push(0,0,.61,...b,...a, ...a,...b,...c, ...c,...b,...d);
  }
  const star = new THREE.BufferGeometry();
  star.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  star.computeVertexNormals();
  return star;
}

const gemColors = [0x0598ff, 0x03c289, 0xce1634, 0xff6321, 0x8228ff];

function gemColor(item, special) {
  const seed = Array.from(item.name).reduce((sum,ch) => sum + ch.charCodeAt(0),0);
  return special ? gemColors[0] : gemColors[seed % gemColors.length];
}

function setWallJewels(c, item, special) {
  const stars = Math.max(0, Math.min(3, Math.trunc(item.stars || 0)));
  if (!stars) {
    circle(c,0,410,special ? 50 : 38,'#' + gemColor(item,special).toString(16).padStart(6,'0'),'#f7cf80',10);
    star(c,-9,398,21,4,'#d7f0ff');
    return;
  }
  for (let i=0; i<stars; i++) {
    const a = .26 * (i - (stars-1)/2);
    star(c, Math.sin(a) * 411,Math.cos(a) * 411,56,5,'#ffb700');
  }
}

function ornament(add, item, special) {
  const stars = Math.max(0, Math.min(3, Math.trunc(item.stars || 0)));
  const color = new THREE.Color(gemColor(item,special)).convertSRGBToLinear();
  const bright = new THREE.MeshStandardMaterial({ color:0xe98713, roughness:.29, metalness:.58, emissive:0xf9790a, envMapIntensity:.35 });
  const gems = [];
  const start = .12;
  if (stars) {
    for (let i = 0; i < stars; i++) {
      const star = add(starGeometry(),i === 0 ? bright : bright.clone(),start);
      const angle = .255 * (i - (stars-1) / 2);
      star.position.x = .813 * Math.sin(angle);
      star.position.y = -.813 * Math.cos(angle);
      star.rotation.z = angle;
      star.scale.setScalar(.102);
      gems.push(star);
    }
  } else {
    const radius = special ? .127 : .088;
    const bezel = add(new THREE.TorusGeometry(radius,.018,12,10),bright,start+.011);
    bezel.position.y = -.805;
    const stone = new THREE.MeshStandardMaterial({color,vertexColors:true,emissive:color,roughness:.14,metalness:.5,envMapIntensity:.45});
    const gem = add(jewelGeometry(),stone,start+.013);
    gem.position.y = bezel.position.y;
    gem.scale.setScalar(radius);
    gems.push(gem);
  }
  return (time,active) => {
    bright.emissiveIntensity = .16;
    gems.forEach((g,i) => {
      const wave = active ? Math.sin(time*3 - i*1.6) * .5 + .5 : 0;
      g.material.emissiveIntensity = (stars ? .12 : .08) + wave * .25;
      if (stars) g.scale.setScalar(.094 + wave * .012);
    });
  };
}

// Planar, depth-tested lights stay attached to the relief as the owner turns it.
function glimmers(add, textures, item, special) {
  const name = item.name;
  const eyes = /skelettbane/i.test(name);
  const steps = /vidstige/i.test(name);
  const arrow = /plymen/i.test(name);
  const elemental = /elementärt/i.test(name);
  const count = elemental ? 4 : eyes || steps ? 2 : 1;
  const c = die(128);
  const light = c.createRadialGradient(0,0,0,0,0,500);
  for (const [pos,alpha] of [[0,1],[.08,.94],[.19,.55],[.46,.21],[1,0]]) {
    light.addColorStop(pos,'rgba(255,255,255,' + alpha + ')');
  }
  circle(c,0,0,500,light);
  if (!eyes && !steps) star(c,0,0,454,4,'#ffffffaa',.076);
  const map = new THREE.CanvasTexture(c.canvas);
  textures.add(map);
  const glints = [];
  for (let i=0; i<count; i++) {
    const color = elemental ? [0xf25216,0xffd66c,0x0981ff,0x2cce99][i] :
      eyes ? 0x2db5ff : special ? 0x9fe5ff : 0xffda73;
    const material = new THREE.MeshBasicMaterial({
      map,color,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false,
    });
    const sprite = add(new THREE.PlaneGeometry(1,1),material,special ? .226 : .192);
    sprite.scale.setScalar(eyes ? .26 : steps ? .4 : .22);
    glints.push(sprite);
  }
  return (time,active,published) => {
    glints.forEach((g,i) => {
      g.visible = !!active;
      if (!active) return;
      const sign = i ? 1 : -1;
      g.material.opacity = .78;
      if (special) {
        g.position.set(-.04,-.76,.226);
        g.material.opacity = .34 + .5*Math.sin(time*1.6)**6;
      } else if (eyes && !published) {
        g.position.x = sign*.143;
        g.position.y = -.078;
        g.material.opacity = .62 + .29*Math.sin(time*2.7);
      } else if (steps && !published) {
        g.position.x = sign*.13;
        g.position.y = -sign*.105;
        g.material.opacity = .76*Math.max(0,sign*Math.sin(time*3.6));
      } else if (arrow && !published) {
        const t = Math.min(1,(time*.57 % 1)*2.5);
        g.position.y = -.332+.68*t;
        g.material.opacity = Math.sin(t*Math.PI);
      } else {
        const phase = i * TAU/count + time*(elemental ? 1.24 : .54);
        const r = published ? .732 : .502;
        g.position.x = r*Math.sin(phase);
        g.position.y = r*Math.cos(phase);
      }
    });
  };
}

function addImage(c, image) {
  // Fit the opaque silhouette inside the ring, without cropping corners of
  // a rectangular badge or erasing an adventure medal's original ribbon.
  const extent = Math.max(image.naturalWidth, image.naturalHeight);
  if (!extent) return false;
  const probe = die(48);
  const pw = 1000*image.naturalWidth/extent, ph = 1000*image.naturalHeight/extent;
  probe.drawImage(image,-pw/2,-ph/2,pw,ph);
  const pixels = probe.getImageData(0,0,48,48).data;
  let radius = 0;
  for (let i=0; i<pixels.length; i+=4) {
    if (pixels[i+3] < 12) continue;
    radius = Math.max(radius,Math.hypot((i/4) % 48 - 23.5, Math.floor(i/192) - 23.5));
  }
  if (!radius) return false;
  const size = extent * Math.max(.65,(radius + .5)/24);
  const w = 709 * image.naturalWidth / size, h = 709 * image.naturalHeight / size;
  c.save();
  circle(c, 0, 0, 363, gradient(c,-360,360,'#0e111c','#494757','#100f1b'));
  c.clip();
  c.drawImage(image,-w/2,-h/2,w,h);
  c.restore();
  return true;
}

export function createMedal(item, { detailed=true, hero='', event=null, onChange=null }={}) {
  const group = new THREE.Group();
  group.name = item.name;
  const special = item.kind === 'adventure' && /skelettby/i.test(item.name);
  const alloy = special ? alloys.silver : Object.hasOwn(alloys,item.tier) ? alloys[item.tier] : alloys.pewter;
  const geometries = new Set(), materials = new Set(), textures = new Set();
  let disposed = false, published = false, source = null;
  const add = (geometry,material,z=0) => {
    const mesh = new THREE.Mesh(geometry,material);
    mesh.position.z = z;
    group.add(mesh);
    geometries.add(geometry);
    materials.add(material);
    return mesh;
  };

  function plate(back) {
    const c = die(detailed ? 1024 : 256);
    mint(c,item,alloy,special,back,hero,event);
    if (detailed) finish(c);
    const texture = new THREE.CanvasTexture(c.canvas);
    textures.add(texture);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = detailed ? 4 : 2;
    const surface = new THREE.MeshStandardMaterial({
      map:texture, roughness:.4, metalness:.43, envMapIntensity:.45, emissiveMap:texture, emissive:0xffffff,
      emissiveIntensity: detailed ? .14 : .38,
    });
    if (detailed) {
      surface.bumpMap = texture;
      surface.bumpScale = .002;
    }
    const mesh = add(detailed ? relief(c,special,back) : new THREE.CircleGeometry(.99,48),surface,back ? -.09 : .09);
    if (back) mesh.rotation.y = Math.PI;
    if (item.image && !back) {
      // Only the already-resolved ARCANE motif is fetched. If access expires,
      // keep the struck design and never upload a tainted canvas to WebGL.
      source = new Image();
      source.crossOrigin = 'anonymous';
      source.onload = () => {
        if (disposed) return;
        // Only retain the 256px/1024px die, not every full-size source image.
        const image = source;
        source = null;
        try {
          if (!addImage(c,image)) return;
        } catch {
          // A blocked canvas read leaves the procedural fallback in place.
          return;
        }
        published = true;
        texture.needsUpdate = true;
        if (detailed) {
          geometries.delete(mesh.geometry);
          mesh.geometry.dispose();
          mesh.geometry = relief(c,false,false);
          geometries.add(mesh.geometry);
        }
        onChange?.();
      };
      source.onerror = () => { source = null; };
      source.src = item.image;
    }
    return surface;
  }

  const front = plate(false);
  const color = new THREE.Color(alloy.metal).convertSRGBToLinear();
  const metal = new THREE.MeshStandardMaterial({ color, metalness:.78, roughness:.27, envMapIntensity:.36 });
  if (detailed) {
    plate(true);
    bezel(add,metal,new THREE.MeshStandardMaterial({ color:color.clone().multiplyScalar(.45), metalness:.62, roughness:.42, envMapIntensity:.43 }));
  } else {
    const body = add(new THREE.CylinderGeometry(1,1,.16,48,1,true),metal);
    body.rotation.x = Math.PI / 2;
  }
  const glint = detailed && (item.kind === 'badge' || special)
    ? glimmers(add,textures,item,special) : null;
  const decorate = detailed ? ornament(add,item,special) : null;
  function update(time,active) {
    if (disposed) return;
    if (!detailed) front.emissiveIntensity = active ? .85 : .38;
    decorate?.(time,active);
    glint?.(time,active,published);
  }
  update(0,false);
  return {
    group,
    update,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (source) {
        source.onload = source.onerror = null;
        source.removeAttribute('src');
        source = null;
      }
      group.removeFromParent();
      for (const resource of [...geometries,...materials,...textures]) resource.dispose();
      group.clear();
    }
  };
}
