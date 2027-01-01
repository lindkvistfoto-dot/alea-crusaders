import { CanvasSource, Texture } from 'pixi.js';
import { FlatMaterial, Geometry3D, Mesh3D, PhongMaterial, srgbToLinear } from '@pixi/3d';

// Static park scenery. Local x follows the wall, local +z faces the playing field.
// The seating and advertising are fictional. All distances are in metres.
export function addPark(scene) {
  let seed = 1932;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const choose = list => list[Math.floor(random() * list.length)];
  const { cos, sin, PI } = Math;
  const navy = 0x162f40, pine = 0x174439, trim = 0xfff1cf, gold = 0xffbf25, steel = 0x899496;
  const white = 0xffffff;

  function texture(w, h, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const source = new CanvasSource({
      resource: canvas, width: w, height: h, resolution: 1,
      autoGenerateMipmaps: true, maxAnisotropy: 4,
    });
    return new Texture({ source });
  }

  // Group static geometry by surface, with one separately cullable mesh per
  // grandstand. The centre-field telephoto shot only needs the backstop crowd.
  function batch(textured = false) {
    return { position: [], color: [], index: [], uv: textured ? [] : null,
      normal: textured ? null : [] };
  }
  const solid = batch(), signs = batch(true), leaves = batch(true), net = batch(true);
  const crowdMaterial = new PhongMaterial({ vertexColors: true, specularStrength: 0 });
  function flush(data, material, label) {
    const geometry = new Geometry3D({
      positions: new Float32Array(data.position),
      normals: data.normal ? new Float32Array(data.normal) : undefined,
      uvs: data.uv ? new Float32Array(data.uv) : undefined,
      colors: new Uint16Array(data.color),
      indices: data.position.length / 3 <= 65535
        ? new Uint16Array(data.index) : new Uint32Array(data.index),
    });
    // Packed vertex colours hold linear-light values, including for the atlases.
    material.colorSpace = 'linear';
    scene.addChild(new Mesh3D({
      label, geometry, material, castShadow: false, receiveShadow: false,
    }));
  }
  const colors = new Map();
  function rgb(value) {
    if (!colors.has(value)) {
      const component = shift => 65535 * srgbToLinear(((value >> shift) & 255) / 255);
      colors.set(value, { r: component(16), g: component(8), b: component(0) });
    }
    return colors.get(value);
  }
  function quad(data, a, b, c, d, color, bottom = 1, uv = [0, 0, 1, 1]) {
    const i = data.position.length / 3;
    const { r, g, b: blue } = rgb(color);
    data.position.push(...a, ...b, ...c, ...d);
    data.index.push(i, i+1, i+2, i, i+2, i+3);
    for (const m of [bottom, bottom, 1, 1]) data.color.push(r*m, g*m, blue*m, 65535);
    if (data.uv) {
      // Canvas textures have their origin in the upper left. The park atlas
      // rectangles are measured from the bottom.
      const [u,v,s,t] = uv;
      data.uv.push(u,1-v, s,1-v, s,1-t, u,1-t);
    } else {
      const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2];
      const ex=c[0]-a[0], ey=c[1]-a[1], ez=c[2]-a[2];
      const x=dy*ez-dz*ey, y=dz*ex-dx*ez, z=dx*ey-dy*ex;
      const length = Math.hypot(x,y,z) || 1;
      for (let j=0;j<4;j++) data.normal.push(x/length, y/length, z/length);
    }
  }
  function frame(cx, cz, angle = 0, surface = solid) {
    const dx = cos(angle), dz = sin(angle);
    const p = (x,y,z) => [cx + dx*x - dz*z, y, cz + dz*x + dx*z];
    function block(x,y,z,w,h,d,color,shade = 0.82) {
      const a = x-w/2, b = x+w/2, c = z-d/2, f = z+d/2, l = y-h/2, u = y+h/2;
      const A = p(a,l,f), B = p(b,l,f), C = p(b,u,f), D = p(a,u,f);
      const E = p(b,l,c), F = p(a,l,c), G = p(a,u,c), H = p(b,u,c);
      quad(surface,A,B,C,D,color,shade);
      quad(surface,E,F,G,H,color,shade);
      quad(surface,F,A,D,G,color,shade);
      quad(surface,B,E,H,C,color,shade);
      quad(surface,D,C,H,G,color);
      if (l > 0) quad(surface,F,E,B,A,color);
    }
    const panel = (data,x,y,z,w,h,color,uv,shade) => quad(data,
      p(x-w/2,y,z), p(x+w/2,y,z), p(x+w/2,y+h,z), p(x-w/2,y+h,z), color,shade,uv);
    function ad(x,y,z,width,height,id) {
      panel(signs,x,y,z,width,height,white,[0.002,1-(id+1)/8+0.002,0.998,1-id/8-0.002],0.8);
    }
    return { p, block, panel, ad, inBatch: data => frame(cx,cz,angle,data) };
  }

  const sponsors = [
    ['NORDVERK', '#13483e', '#e7eddc'], ['FJORD', '#183847', '#fdf9e6'],
    ['MALM  &  EK', '#ab4330', '#ffffdc'], ['KRONVIK', '#ffe1a0', '#173339'],
    ['Bergslaget', '#233843', '#f6f1db'], ['VINDKRAFT', '#205c60', '#f6faf1'],
    ['VÄNERSPORT', '#224c76', '#f5edd3'], ['B A T S', '#192d3e', '#ffcd53']
  ];
  const ads = texture(1024, 2048, c => {
    sponsors.forEach(([name,bg,ink], i) => {
      c.save();
      c.translate(0,i*256);
      c.fillStyle = bg;
      c.fillRect(0,0,1024,256);
      c.strokeStyle = ink;
      c.fillStyle = ink;
      c.textBaseline = 'middle';
      c.textAlign = 'center';
      c.font = ['900 116px sans-serif','bold 150px serif','bold 109px serif',
        'bold 123px sans-serif','italic bold 123px serif','bold 115px sans-serif',
        'italic 900 106px sans-serif','bold 140px serif'][i];
      const icon = i === 0 || i === 1 || i === 5;
      c.fillText(name,icon ? 601 : 512,136,icon ? 738 : 884);
      if (icon) {
        c.lineWidth = 13;
        c.lineJoin = 'round';
        for (let k=0;k<2;k++) {
          const y = 93 + 42*k;
          c.beginPath();
          c.moveTo(53,y+47);
          if (i===0) c.lineTo(121,y-16);
          else c.bezierCurveTo(121,y-40,136,y+86,196,y+12);
          if (i===0) c.lineTo(193,y+47);
          c.stroke();
        }
      }
      c.restore();
    });
  });
  const world = frame(0,0);
  // Continue the terrain below and beyond the regulation field mesh.
  quad(solid,[-240,-0.045,180],[240,-0.045,180],[240,-0.045,-300],[-240,-0.045,-300],0x526540);
  world.block(0,0.008,20.5,31,0.021,12,0x928670);
  const outfield = a => {
    const r = 98 + 23.92*cos(2*a);
    return [sin(a)*r,-cos(a)*r];
  };
  function span([x,z],[endX,endZ]) {
    const angle = Math.atan2(endZ-z,endX-x);
    return { ...frame((x+endX)/2,(z+endZ)/2,angle), width: Math.hypot(endX-x,endZ-z) };
  }

  // Padded perimeter. The centre section remains dark as a batter's eye.
  function wall(f, height, yellow) {
    const count = Math.ceil(f.width/1.35);
    const size = f.width/count;
    f.block(0,height/2,-0.23,f.width+0.06,height,0.32,0x0e2e2f);
    for (let k=0;k<count;k++) {
      f.block(-f.width/2+(k+0.5)*size,height/2,-0.076,size-0.015,height,0.15,
        choose([pine,0x164537,0x164637]),0.57);
    }
    f.block(0,height,-0.12,f.width+0.07,0.095,0.32,yellow ? gold : 0x376557);
    f.block(0,0.053,-0.04,f.width,0.106,0.15,0x122925);
  }
  const sectors = 28;
  for (let i=0;i<sectors;i++) {
    const a = (i/sectors - 0.5)*PI/2;
    const f = span(outfield(a),outfield(a + PI/2/sectors));
    f.block(0,0.008,-1.7,f.width+0.4,0.02,3.3,0x7d7a57);
    wall(f,2.7,true);
    if ((i<12 || i>=16) && i%5 !== 2) f.ad(0,0.32,0.06,f.width-0.18,2.08,(i*3+2)%8);
  }

  function grandstand(section, width, rows, sheltered) {
    const crowd = batch();
    const f = section.inBatch(crowd);
    const { block } = f;
    const people = [0x234059,0x0f294f,0x575955,0x6481a0,0x902d2b,0xb64430,
      0xf6e8cb,0xe3c6a9,0x345071,0x213447,0xf2bc42,0xd7d8cb];
    const skin = [0xd1936a,0xd2a384,0xe5b38a,0xab6949,0xe6b889,0xb78260,0x774632];
    const hair = [0x42322b,0x50372b,0x252326,0x685338,0xbc8e5c,0x392b24];
    for (let row=0;row<rows;row++) {
      const z = -1.65-row*0.88, y = 1.08+row*0.46;
      block(0,y/2-0.06,z,width,y,0.89,0x756f61,0.31);
      block(0,y+0.39,z-0.1,width,0.09,0.46,0x976440);
      block(0,y+0.58,z-0.36,width,0.37,0.06,0x90664c);
      for (let x=-width/2+0.5;x<width/2-0.35;x+=0.71) {
        if (random() < 0.48 || Math.abs(x) < 0.58) continue;
        const size = 0.81+random()*0.26, lean = random()*0.14;
        const top = y+0.45+size*0.52, face = z+lean+0.04;
        const complexion=choose(skin), shirt=choose(people), pants=choose([0x233349,0x776f5e,0x3c4755]);
        const cap=random()<0.45, hairColor=cap ? choose(people) : choose(hair);
        // Tapered bands form distant spectators' silhouettes with no extra materials.
        function band(cx,cz,yy,dy,bottom,upper,depth,color,segments=6) {
          const point=(j,r,y)=>f.p(cx+r*sin(j*2*PI/segments),y,cz+r*depth*cos(j*2*PI/segments));
          for (let j=0;j<segments;j++) {
            quad(crowd,point(j,bottom,yy),point(j+1,bottom,yy),
              point(j+1,upper,yy+dy),point(j,upper,yy+dy),color,0.68);
          }
        }
        band(x,z+0.05,y+0.37,top-y-0.46,0.185*size,0.247*size,0.71,shirt);
        band(x,z+0.05,top-0.09,0.13,0.247*size,0.074,0.71,shirt);
        band(x,face,top+0.016,0.123,0.055,0.111,1.1,complexion,8);
        band(x,face,top+0.139,0.082,0.111,0.109,1.1,complexion,8);
        band(x,face-0.015,top+0.194,0.055,0.124,0.108,1.13,hairColor,8);
        band(x,face-0.015,top+0.249,0.051,0.108,0,1.13,hairColor,8);
        if (cap) block(x,top+0.196,face+0.13,0.19,0.022,0.122,hairColor);
        const turn=(random()-0.5)*0.065;
        for (const sign of [-1,1]) {
          block(x+sign*0.102,y+0.26,z+0.29,0.135,0.41,0.158,pants);
          block(x+sign*0.102,y+0.444,z+0.097,0.145,0.134,0.51,pants);
          const sleeve=x+sign*size*0.208;
          band(sleeve,z+0.08,top-0.239,0.184,0.062,0.071,1.13,shirt,5);
          band(sleeve,z+0.106,top-0.392,0.161,0.052,0.057,1.04,complexion,5);
          block(sleeve,top-0.388,z+0.215,0.09,0.083,0.262,complexion);
          block(x+sign*0.04+turn,top+0.144,face+0.114,0.036,0.02,0.016,0x554330);
        }
      }
    }
    const rear = -1.3-rows*0.88;
    for (const i of [-1,1]) {
      block(i*(width/2-0.1),1.55+rows*0.25,rear/2-0.44,0.07,0.065,-rear-0.72,steel);
      block(i*(width/2-0.1),1.2,-1.23,0.068,2.4,0.067,steel);
    }
    if (sheltered) {
      const roof = 3.5+rows*0.46;
      for (const i of [-1,0,1]) {
        const x = i*(width/2-0.2);
        block(x,roof/2,rear,0.2,roof,0.2,pine);
        block(x,roof-0.24,rear/2,0.14,0.27,-rear,navy);
      }
      block(0,roof,rear/2,width+0.6,0.17,-rear+0.85,0x244b45);
      block(0,roof,0.4,width+0.65,0.38,0.08,0x315548);
      block(0,roof-0.13,0.45,width+0.65,0.047,0.03,trim);
    }
    flush(crowd, crowdMaterial, 'Grandstand');
  }
  const back = frame(0,14,PI);
  wall({...back,width:22},1.63,false);
  grandstand(back,21.8,5,false);
  for (let i=-1;i<=1;i++) back.ad(6.65*i,0.14,0.07,6.34,1.34,[1,0,5][i+1]);
  for (const x of [-11,-5.7,5.7,11]) back.block(x,4.24,-0.33,0.095,8.48,0.096,steel);
  back.block(0,8.33,-0.33,22,0.046,0.05,steel);
  back.panel(net,0,1.62,-0.31,22,6.7,white,[0,0,21,6.4]);

  // A red timber clubhouse and white window frames behind home plate.
  function clubhouse(f) {
    const { block,p } = f;
    const red = 0xa73928;
    block(0,3.8,0,15,7.6,7.5,red);
    for (let x=-7.45;x<7.5;x+=0.3) block(x,3.8,3.765,0.04,7.6,0.056,0xba4b37);
    for (const x of [-7.43,7.43]) block(x,3.8,3.78,0.21,7.6,0.1,trim);
    for (const x of [-5.7,-3.3,0,3.3,5.7]) {
      block(x,5.8,3.82,1.78,1.81,0.12,trim);
      block(x,5.8,3.9,1.57,1.61,0.05,0x25445a);
      block(x,5.8,3.94,1.64,0.065,0.05,trim);
      block(x,5.8,3.94,0.063,1.69,0.05,trim);
    }
    for (const s of [-1,1]) {
      quad(solid,p(-7.5,7.6,s*3.75),p(7.5,7.6,s*3.75),p(0,10.7,s*3.75),p(0,10.7,s*3.75),red);
      quad(solid,p(s*8,7.49,-4.18),p(s*8,7.49,4.18),p(0,10.86,4.18),p(0,10.86,-4.18),0x34414b);
      quad(solid,p(s*8,7.31,4.19),p(0,10.69,4.19),p(0,10.89,4.19),p(s*8,7.52,4.19),trim);
    }
    block(0,8.57,3.82,1.56,0.8,0.08,trim);
    block(0,8.57,3.89,1.38,0.64,0.04,0x203345);
    block(0,7.46,3.99,15.2,0.13,0.12,trim);
  }
  clubhouse(frame(-4.3,25.9,PI));
  for (const s of [-1,1]) {
    const [x,z] = outfield(s*PI/4);
    const side = (a,b) => s===1 ? span(b,a) : span(a,b);
    // Keep foul territory open along both base paths.
    const a = [11*s,14], b = [x,25-Math.abs(x)];
    const fence = side(a,b);
    wall(fence,1.18,false);
    wall(side(b,[x,z]),2.7,true);
    for (let k=0;k<5;k++) {
      const t = 0.09+0.197*k;
      const f = frame(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,s*3*PI/4);
      f.block(0,0.006,-4.58,16.3,0.017,8.52,0x9e8d77);
      if (k===1) {
        f.block(0,1.38,-4.5,15,2.76,0.2,pine);
        f.block(0,2.77,-2.61,15.3,0.2,5.05,0x254237);
        f.block(0,2.76,-0.091,15.35,0.37,0.05,navy);
        f.block(0,2.6,-0.058,15.35,0.046,0.03,gold);
        f.block(0,0.55,-3.55,14.4,0.12,0.58,0xb3764b);
        for (const x of [-7.4,-3.7,0,3.7,7.4]) f.block(x,1.35,-0.56,0.13,2.7,0.13,pine);
      } else grandstand(f,14.5,k===0 ? 5 : 4,k===0 || k===2);
      f.ad(0,0.135,0.05,5.25,0.91,(s===1 ? k+2 : k+3)%8);
    }
    world.block(x,8.25,z,0.17,16.5,0.17,gold);
    world.block(x-s*0.45,12.3,z,0.075,8.4,0.075,gold);
    for (let y=8.1;y<=16.5;y+=0.4) world.block(x-s*0.25,y,z,0.46,0.043,0.056,gold);
  }

  const board = batch(true);
  const crest = texture(1024,512,c=>{
    c.fillStyle = '#0c2529';
    c.fillRect(0,0,1024,512);
    c.fillStyle = '#20474a';
    for (let i=0;i<512;i+=5) c.fillRect(0,i,1024,1);
    c.textAlign='center';
    c.fillStyle = '#ffcb52';
    c.font='900 72px sans-serif';
    c.fillText('K A R L S K O G A',512,102);
    c.fillRect(44,134,936,7);
    c.fillRect(44,393,936,7);
    c.fillStyle='#ffefd2';
    c.font='italic 900 252px serif';
    c.fillText('BATS',510,354,735);
    c.fillStyle='#ffcb52';
    c.font='bold 54px sans-serif';
    c.fillText('B A S E B A L L    C L U B',512,476);
    for (const x of [92,932]) {
      c.beginPath();
      for (let i=0;i<=10;i++) {
        const a=i*PI/5, r=i%2 ? 19 : 49;
        c.lineTo(x+r*sin(a),261-r*cos(a));
      }
      c.fill();
    }
  });
  const scoreboard = frame(0,-129);
  for (const x of [-6.9,-2.3,2.3,6.9]) scoreboard.block(x,6,0,0.42,12,0.6,navy);
  scoreboard.block(0,8.75,0,19,10.6,0.76,navy);
  scoreboard.block(0,8.75,0.42,18.3,9.85,0.1,gold);
  scoreboard.panel(board,0,4.14,0.52,17.92,9.3,white);
  scoreboard.block(0,14.2,0,19.65,0.29,1.58,pine);
  scoreboard.block(0,3.54,0.64,19.4,0.18,1.44,pine);

  function flag(f,x,y,z) {
    f.block(x,y/2,z,0.088,y+0.39,0.088,steel);
    const point = (u,v) => f.p(x+3.1*u, y-1.94*v+0.16*sin(u*6), z+0.32*sin(u*8));
    for (let i=0;i<16;i++) {
      const u=i/16, v=u+1/16;
      for (const [low,high] of [[0,0.4],[0.4,0.6],[0.6,1]]) {
        const yellow = low===0.4 || i===5 || i===6;
        quad(solid,point(u,high),point(v,high),point(v,low),point(u,low),yellow ? gold : 0x1671ae);
      }
    }
  }
  flag(back,-9.6,10.6,-6.7);
  flag(scoreboard,-15.7,14,0);
  flag(scoreboard,12.6,14,0);
  for (const x of [-1,1]) {
    for (const [r,z,height] of [[36,-125,25],[75,-88,27],[45,3,22]]) {
      const angle = Math.atan2(x*r, -z-34);
      const f=frame(x*r,z,angle);
      f.block(0,height/2,0,0.4,height,0.39,steel);
      f.block(0,height-1.7,0,5.9,0.22,0.84,navy);
      f.block(0,height,-0.21,5.5,2.54,0.49,0x66767b);
      for (let y=-1;y<=1;y++) for (let k=-3;k<=3;k++) {
        f.block(0.761*k,height+0.8*y,0.14,0.688,0.704,0.36,0x192f3b);
        f.block(0.761*k,height+0.8*y,0.34,0.534,0.52,0.08,0xfffae7);
      }
    }
  }

  // Seeded foliage atlas. Masked cards give each tree a fine silhouette
  // without hundreds of thousands of individual leaf triangles.
  const forest = texture(1024,1024,c=>{
    for (let s=0;s<4;s++) {
      c.save();
      c.translate(128+256*s,0);
      c.fillStyle='#544d38';
      c.fillRect(-6,204,12,820);
      const spruce = s<2;
      for (let i=0;i<560;i++) {
        const v=1-(i+random())/560;
        const y=70+v*(spruce ? 840 : 699);
        const width=spruce ? ((70-16*sin(113*v)) * Math.pow(v,0.74)+6) : (79+12*cos(36*v))*Math.sqrt(1-(2*v-1)**2);
        const x=(random()*2-1)*width;
        const sun = 0.21+random()*0.43-x*0.0024-(v-0.5)*0.23;
        const hue=[121,99,81,93][s]+random()*10;
        const l=(spruce ? 46 : 57)*sun;
        if (spruce) {
          c.strokeStyle='hsl('+hue+',33%,'+l+'%)';
          c.lineWidth=6;
          c.beginPath();
          c.moveTo(0,y);
          c.lineTo(x,y+0.53*Math.abs(x));
          c.stroke();
        }
        for (let j=0;j<22;j++) {
          const u=random()*2-1, r=1.6+random()*4.6;
          c.fillStyle='hsl('+hue+', '+(19+random()*24)+'%, '+(l+u*5)+'%)';
          c.beginPath();
          c.ellipse(x+u*27, y+random()*46+(spruce ? Math.abs(x)*0.52 : 0), r, r*1.38, 0, 0, 2*PI);
          c.fill();
        }
      }
      c.restore();
    }
  });

  // Fan of trees and ridges beyond the stands, centred on shallow outfield.
  for (let tier=0;tier<3;tier++) {
    const n=104+tier*54;
    for (let j=0;j<n;j++) {
      const a=2*PI*(j+random()*0.64)/n;
      const r=96+random()*13+tier*21;
      const f=frame(sin(a)*r,-39-cos(a)*r,a);
      const h=9+random()*14+tier*6+2*sin(a*7);
      const type=Math.floor(4*random());
      const tint=choose([0xf6fff3,white,0xaec9b6,0xcddecc,0xffeed3]);
      f.panel(leaves,0,-0.5,0,h*(type<2 ? 0.38 : 0.59),h,tint,
        [type/4+0.002,0,(type+1)/4-0.002,1],0.44);
    }
  }
  for (let ring=0;ring<3;ring++) {
    const r=111+ring*61;
    function point(a,top) {
      const h=11+ring*15+4*sin(5*a+ring)+2.4*sin(14*a)+1.2*sin(31*a);
      return [r*sin(a),top ? h : -4,-39-r*cos(a)];
    }
    for (let i=0;i<256;i++) {
      const a=PI*i/128, b=PI*(i+1)/128;
      quad(solid,point(a,false),point(b,false),point(b,true),point(a,true),
        [0x385d3f,0x4a7264,0x678884][ring],0.55);
    }
  }
  const mesh = texture(256,256,c=>{
    c.strokeStyle='#263039';
    c.lineWidth=1.5;
    c.beginPath();
    for (let i=0;i<256;i+=16) {
      c.moveTo(i+1,0); c.lineTo(i+1,256);
      c.moveTo(0,i+1); c.lineTo(256,i+1);
    }
    c.stroke();
  });
  mesh.source.addressMode = 'repeat';
  const shared = { vertexColors: true, doubleSided: true };
  flush(solid, new PhongMaterial({ ...shared, specularStrength: 0 }), 'Ballpark');
  flush(signs, new FlatMaterial({ ...shared, baseColorTexture: ads }), 'Sponsor boards');
  flush(board, new FlatMaterial({ ...shared, baseColorTexture: crest }), 'Centre field');
  flush(leaves, new FlatMaterial({
    ...shared, baseColorTexture: forest, alphaMode: 'mask', alphaCutoff: .47,
  }), 'Tree line');
  flush(net, new FlatMaterial({
    vertexColors: true, baseColorTexture: mesh, alphaMode: 'blend', alpha: .16,
  }), 'Backstop net');
}
