import * as T from 'three';

export const tau = 2 * Math.PI;
export function randomSource(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export function paint(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new T.CanvasTexture(canvas);
  texture.encoding = T.sRGBEncoding;
  texture.anisotropy = 4;
  return texture;
}

// Layer the same octaves at different resolutions so even small chips have
// a corresponding change in the surface normal when the camera moves in.
function grain(ctx, w, h, seed, strength, stretch = 1) {
  const noise = document.createElement('canvas');
  const rng = randomSource(seed);
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  for (let k = 8; k <= w; k *= 2) {
    noise.width = k;
    noise.height = Math.ceil(k * stretch);
    const c = noise.getContext('2d');
    const data = c.createImageData(noise.width, noise.height);
    for (let p = 0; p < data.data.length; p += 4) {
      data.data[p] = data.data[p + 1] = data.data[p + 2] = rng() * 255;
      data.data[p + 3] = 255;
    }
    c.putImageData(data, 0, 0);
    ctx.globalAlpha = strength * (k === w ? 1.7 : 1);
    ctx.drawImage(noise, 0, 0, w, h);
  }
  ctx.restore();
}

function stone(ctx, w, h, blocks) {
  ctx.fillStyle = '#77736e';
  ctx.fillRect(0, 0, w, h);
  const rng = randomSource(2297);
  const rows = blocks ? 14 : 4;
  const cols = blocks ? 7 : 4;
  for (let j = 0; j < rows; j++) {
    for (let i = -1; i < cols; i++) {
      const x = (i + (blocks ? (j % 2) * 0.5 : 0)) * w / cols;
      const y = j * h / rows;
      const a = w / cols;
      const b = h / rows;
      const n = Math.round(rng() * 24);
      const gradient = ctx.createLinearGradient(x, y, x + a / 3, y + b);
      gradient.addColorStop(0, 'rgb(' + [n + 126, n + 122, n + 118] + ')');
      gradient.addColorStop(1, 'rgb(' + [n + 76, n + 77, n + 84] + ')');
      ctx.fillStyle = gradient;
      ctx.fillRect(x, y, a, b);
      for (const [offset, color] of [[1,'#11101b'], [3,'#ccc3aa'], [5,'#443933']]) {
        ctx.lineWidth = 2;
        ctx.strokeStyle = color;
        ctx.strokeRect(x + offset, y + offset, a - 2*offset, b - 2*offset);
      }
    }
  }
  grain(ctx, w, h, 202, .18);
  if (!blocks) {
    for (let i = 0; i < 80; i++) {
      ctx.strokeStyle = 'rgba(230,216,190,' + (.08 + rng() * .28) + ')';
      ctx.beginPath();
      const x = rng() * w;
      const y = rng() * h;
      ctx.moveTo(x, y);
      for (let k=1; k<50; k++) ctx.lineTo(x + k * 3, y + 4*Math.sin(k*.21) + k*1.7 + rng()*5);
      ctx.stroke();
    }
  }
}

export function star(ctx, n, r, inner, fill) {
  ctx.beginPath();
  for (let i = 0; i < 2*n; i++) {
    const a = i * Math.PI / n;
    const d = i % 2 ? inner : r;
    ctx.lineTo(Math.sin(a)*d, -Math.cos(a)*d);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function rosette(ctx, w) {
  const r = w / 2;
  const rand = randomSource(73);
  ctx.translate(r,r);
  ctx.fillStyle = '#182130';
  ctx.fillRect(-r,-r,w,w);
  ctx.strokeStyle = '#142635';
  ctx.lineWidth = 6;
  for (const [d, count] of [[.98, 36], [.84, 18], [.54, 18]]) {
    for (let i=0; i<count; i++) {
      ctx.rotate(tau/count);
      const y = -r*d;
      const color = ['#7df6ff','#d6ffff','#fbdda0','#3694c8','#39bbe1'][Math.floor(rand()*5)];
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.quadraticCurveTo(-r*d*5/count, y*.86, 0, y);
      ctx.quadraticCurveTo(r*d*5/count, y*.86, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, y*.83, r*d*.99/count, 0, tau);
      ctx.fillStyle = '#faffff';
      ctx.fill();
      ctx.stroke();
    }
  }
  for (const d of [.98, .94, .72, .49, .3, .25]) {
    ctx.beginPath(); ctx.arc(0,0,r*d,0,tau); ctx.stroke();
  }
  star(ctx,12,.42*r,.2*r,'#5d4031');
  star(ctx,12,.37*r,.19*r,'#ffe7a9');
  star(ctx,8,.29*r,.12*r,'white');
  ctx.resetTransform();
  grain(ctx,w,w,413,.34);
}

function tapestry(ctx,w,h,side) {
  ctx.fillStyle = side ? '#143348' : '#80142a';
  ctx.fillRect(0,0,w,h);
  const stroke = (c, l) => {ctx.strokeStyle=c;ctx.lineWidth=l;ctx.stroke()};
  for (let y=-48; y<h+48; y+=48) {
    for(let x=(y%96 ? 48 : 0); x<w+48; x+=96) {
      ctx.save();
      ctx.translate(x,y);
      ctx.beginPath();
      ctx.moveTo(0,-48);
      for (let k=0;k<4;k++) {
        ctx.bezierCurveTo(6,-16,16,-6,48,0);
        ctx.rotate(Math.PI/2);
      }
      stroke('#fbc15a37',2);
      star(ctx,4,19,4,'#ffb86336');
      ctx.restore();
    }
  }
  for (const m of [10,18,24,46,54,60]) {
    ctx.beginPath();ctx.rect(m,m,w-2*m,h-2*m);
    stroke('#ebbe74',m===18||m===54 ? 5 : 2);
  }
  for(let i=0;i<4;i++) {
    for(let x=36;x<w-20;x+=26) {
      ctx.save();ctx.translate(x,36);
      star(ctx,4,11,5,'#f6c880');
      ctx.restore();
    }
    ctx.translate(w,0);ctx.rotate(Math.PI/2);
  }
  ctx.translate(w/2,h/2);
  ctx.globalAlpha=.38;
  for(const d of [382,376,361,353,316,230,212]) {
    ctx.beginPath();ctx.arc(0,0,d,0,tau);stroke('#e6ac59',3);
  }
  for(let i=0;i<48;i++){
    ctx.rotate(tau/48);
    ctx.save();ctx.translate(0,-337);
    star(ctx,4,16,6,'#efc787');
    ctx.restore();
    ctx.beginPath();ctx.moveTo(-44,-216);ctx.lineTo(0,-315);ctx.lineTo(44,-216);stroke('#ffe2a1',3);
  }
  ctx.globalAlpha=1;
  ctx.resetTransform();
  for(let x=0;x<w;x++){
    const a = 0.45*(1-Math.cos(29*x/w + .61*Math.sin(61*x/w)))**2;
    ctx.fillStyle='rgba(6,1,6,'+Math.min(.66, a*.42)+')';
    ctx.fillRect(x,0,1,h);
  }
  const shade=ctx.createRadialGradient(w/2,h*.46,0,w/2,h*.5,w*.68);
  shade.addColorStop(0,'rgba(255,157,92,.07)');
  shade.addColorStop(1,'rgba(7,2,12,.83)');
  ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
  grain(ctx,w,h,830,.13);
}

export function hallMaterials() {
  const lit = (color, metalness, roughness, map=null, bumpScale=0) =>
    new T.MeshStandardMaterial({color:new T.Color(color).convertSRGBToLinear(),roughness,metalness,map,envMapIntensity:metalness>.45?.28:.055,bumpMap:bumpScale ? map : null,bumpScale:bumpScale*.18});
  const brick = paint(1024,1024,(c,w,h)=>stone(c,w,h,true));
  const tile = paint(1024,1024,(c,w,h)=>stone(c,w,h,false));
  tile.wrapS = tile.wrapT = T.RepeatWrapping;
  tile.repeat.set(3.2,3.2);
  const patina = paint(256,256,(c,w,h)=>{
    c.fillStyle='#cec8b9';c.fillRect(0,0,w,h);grain(c,w,h,77,.27);
  });
  const windowMap=paint(768,768,rosette);
  const red=paint(1024,1024,(c,w,h)=>tapestry(c,w,h,false));
  const blue=paint(1024,1024,(c,w,h)=>tapestry(c,w,h,true));
  const drapes = map => {
    const m=lit(0xffffff,.07,.87,map,.014);
    m.emissiveMap=map;m.emissive.set(0xffffff);m.emissiveIntensity=.12;
    return m;
  };
  return {
    wall:lit(0x414255,.03,.87,brick,.055),
    stone:lit(0x303141,.19,.65,patina,.025),
    pale:lit(0x575250,.22,.52,patina,.02),
    black:lit(0x101018,.1,.76,patina,.019),
    step:lit(0x454451,.24,.46,tile,.019),
    brass:lit(0x93511e,.76,.35,patina,.012),
    gold:lit(0xd6983f,.72,.24,patina,.008),
    copper:lit(0x88451b,.71,.46,patina,.009),
    velvet:drapes(red),satin:drapes(blue),
    glass:new T.MeshBasicMaterial({map:windowMap, color:new T.Color(.48,1.,1.4),side:T.DoubleSide}),
    wick:new T.MeshBasicMaterial({color:new T.Color(6,2.8,.65)}),
  };
}

// A small light studio is also reflected in the reliefs in inspection mode.
export function lightProbe(renderer) {
  const studio = new T.Scene();
  studio.background = new T.Color(.085,.089,.129);
  const panel=new T.PlaneGeometry(1,1);
  for (const [x,y,z,w,h,r,g,b] of [
    [-4,3,3,2,6,6,4,2],[4,2,1,1.6,6,2.1,3.7,5.9],[1,5,0,6,1.5,4,4,4],
    [-2,1,-4,1,4,4,1.6,.4],[0,-3,3,6,.45,2,1.3,.8],[1,1,5,.65,4,1,.77,.53],
  ]) {
    const p=new T.Mesh(panel,new T.MeshBasicMaterial({color:new T.Color(r,g,b)}));
    p.position.set(x,y,z);p.scale.set(w,h,1);p.lookAt(0,0,0);studio.add(p);
  }
  const pmrem=new T.PMREMGenerator(renderer);
  const target=pmrem.fromScene(studio,.04);
  pmrem.dispose();panel.dispose();studio.children.forEach(p=>p.material.dispose());
  return target;
}
