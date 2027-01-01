import * as T from 'three';
import { mergeBufferGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { hallMaterials, paint, randomSource, star, tau } from './hall-materials.js';
import { makeFirelight } from './hall-light.js';

export const bays = [
  {kind:'adventure', x:0, z:-6.5, angle:0, width:6.9, y:3.35},
  ...[-1,1].map(side=>({
    kind:side<0?'award':'badge', x:side*(3.45+2.95*Math.cos(.9)),
    z:-6.5+2.95*Math.sin(.9), angle:-side*.9, width:5.9, y:3.15,
  })),
];

export function bayPoint(bay,x,y,z) {
  return new T.Vector3(x,y,z).applyAxisAngle(new T.Vector3(0,1,0),bay.angle)
    .add(new T.Vector3(bay.x,0,bay.z));
}

function windRose(ctx,w) {
  ctx.translate(w/2,w/2);
  for (const [radius,thickness] of [[504,4],[495,2],[482,10],[461,2],[412,3],[405,8],[389,2],[293,6],[277,2],[135,4],[120,2]]) {
    ctx.beginPath();ctx.arc(0,0,radius,0,tau);
    ctx.strokeStyle='#e3ba76';ctx.lineWidth=thickness;ctx.stroke();
  }
  ctx.fillStyle = '#edca86';
  ctx.textAlign='center';ctx.font='bold 34px serif';
  for(let i=0;i<64;i++){
    ctx.rotate(tau/64);
    if(i%2) {
      ctx.save();ctx.translate(0,-438);star(ctx,4,10,5,'#e8c483');ctx.restore();
    } else ctx.fillText('ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊ'[(i/2)%16],0,-426);
    ctx.fillRect(-2,-491,4,23);
    if(i%4)continue;
    ctx.beginPath();
    ctx.moveTo(-44,-136);ctx.lineTo(0,i%8 ? -303 : -397);ctx.lineTo(44,-136);
    ctx.closePath();ctx.strokeStyle='#cf9d57';ctx.stroke();
    ctx.lineTo(0,i%8?-303:-397);ctx.lineTo(0,-158);ctx.fillStyle='#bd8539';ctx.fill();
  }
  star(ctx,8,121,54,'#daa951');
}

function batch(root) {
  // Bake architecture to one draw per finish, leaving movable objects separate.
  root.updateMatrixWorld(true);
  const byMaterial = new Map();
  root.traverse(node=>{
    if(!node.isMesh)return;
    const g = node.geometry;
    if(!byMaterial.has(node.material))byMaterial.set(node.material,[]);
    const geometries=byMaterial.get(node.material);
    const copy=g.index ? g.toNonIndexed() : g;
    geometries.push(copy.applyMatrix4(node.matrixWorld));
    if(g.index)g.dispose();
  });
  root.clear();
  for(const [material,geos] of byMaterial) {
    const merged = mergeBufferGeometries(geos);
    root.add(new T.Mesh(merged,material));
    geos.forEach(g=>g.dispose());
  }
}

export function buildHall(scene) {
  const stonework = new T.Group();
  scene.add(stonework);
  const m = hallMaterials();
  const random = randomSource(175);
  const fires=[], flames=[];
  let parent = stonework;
  function place(geometry,material,x,y,z) {
    const mesh=new T.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  }
  const box=(c,x,y,z,w,h,d)=>place(new T.BoxGeometry(w,h,d),c,x,y,z);
  const column=(c,x,y,z,rt,rb,h,s=24)=>place(new T.CylinderGeometry(rt,rb,h,s),c,x,y,z);
  const ring=(c,x,y,z,r,d,arc=tau)=>place(new T.TorusGeometry(r,d,6,64,arc),c,x,y,z);
  const gem=(c,x,y,z,r)=>place(new T.OctahedronGeometry(r),c,x,y,z);

  function candles(x,y,z,n) {
    for(let i=0;i<n;i++) {
      const px=x+(random()-.5)*.8, pz=z+random()*.45, length=.09+random()*.32;
      column(m.pale,px,y+length/2,pz,.042,.054,length,8);
      gem(m.wick,px,y+length+.036,pz,.026).scale.y=2.3;
      flames.push([px,y+length+.04,pz]);
    }
  }

  function pillar(x,z,r) {
    column(m.black,x,4.7,z,r*.81,r,9.4);
    for(let i=0;i<12;i++){
      const a=i*tau/12;
      column(i%3?m.stone:m.pale,x+r*.83*Math.sin(a),3.7,z+r*.83*Math.cos(a),r*.2,r*.27,5.6,10);
    }
    for (const y of [.5,6.8]) {
      const sign=y<1?1:-1;
      for(const [dy,w,h,material] of [
        [-.18,1.58,.4,m.black],[.025,1.6,.06,m.brass],[.18,1.47,.24,m.pale],[.32,1.49,.045,m.gold],
        [.4,1.32,.1,m.black],[.49,1.24,.07,m.copper],[.56,1.18,.065,m.brass],[.645,1.12,.09,m.stone],
      ]) column(material,x,y+dy*sign,z,r*w,r*w,h,12);
      for(let j=0;j<12;j++){
        const a=tau*j/12;
        gem(m.brass,x+r*1.41*Math.sin(a),y+sign*.17,z+r*1.41*Math.cos(a),r*.23).scale.y=1.6;
      }
    }
    for(const y of [1.32,1.42,5.87,5.97,7.23,7.3])column(m.gold,x,y,z,r*1.095,r*1.095,.035);
  }

  function arch(x,y,z,r) {
    for (let j=0;j<21;j++) {
      const a=(j+.5)*Math.PI/21;
      const voussoir = box(j===10?m.brass : (j%2?m.stone:m.black),
        x+r*Math.cos(a),y+r*Math.sin(a),z,.148*r,j===10?.59:.42,.29);
      voussoir.rotation.z=a-Math.PI/2;
    }
    for(const [dr,rd,c] of [[-.26,.05,m.brass],[-.2,.027,m.gold],[.23,.09,m.pale],[.34,.04,m.gold]]) {
      ring(c,x,y,z+.13,r+dr,rd,Math.PI);
      for(const s of [-1,1])column(c,x+s*(r+dr),y/2,z+.13,rd,rd,y,10);
    }
  }

  function windowRose(y,r) {
    const z=.365;
    place(new T.CircleGeometry(r,80),m.glass,0,y,z);
    for(const [dr,rd,c] of [[1.09,.12,m.black],[1,.064,m.brass],[.95,.022,m.gold],[.71,.03,m.black],[.43,.026,m.brass],[.19,.033,m.gold]]) {
      ring(c,0,y,z+.03,r*dr,rd);
    }
    for(let j=0;j<18;j++){
      const a=j*tau/18;
      box(m.black,Math.sin(a)*r*.695, y+Math.cos(a)*r*.695,z+.035,.035,r*.59,.06).rotation.z=-a;
      ring(m.black,Math.sin(a)*r*.846,y+Math.cos(a)*r*.846,z+.04,r*.14,.021);
      gem(m.gold,Math.sin(a)*r, y+Math.cos(a)*r,z+.08,.075);
    }
  }

  function display(bay) {
    const center = bay.kind==='adventure';
    const y=bay.y, w=center?4.5:3.73, h=center?3.9:3.58;
    box(m.black,0,y,.27,w+.47,h+.6,.3);
    const cloth = new T.PlaneGeometry(w,h,64,1);
    const p = cloth.attributes.position;
    for(let i=0;i<p.count;i++)p.setZ(i,.022*Math.cos(p.getX(i)*7));
    cloth.computeVertexNormals();
    place(cloth,center?m.velvet:m.satin,0,y,.464);
    for(const s of [-1,1]) {
      for(const [d,sz,c] of [[-.02,.036,m.gold],[.028,.034,m.black],[.092,.1,m.brass],[.155,.036,m.gold],[.222,.063,m.copper]]) {
        box(c,0,y+s*(h/2+d),.5,w+d*2+sz,sz,.093);
        box(c,s*(w/2+d),y,.5,sz,h+d*2,.093);
      }
      for(const sy of [-1,1]) {
        const x=s*(w/2+.065), py=y+sy*(h/2+.065);
        for(let i=0;i<2;i++)box(i?m.black:m.gold,x,py,.59,.35-i*.09,.35-i*.09,.05+i*.04).rotation.z=Math.PI/4;
        gem(m.gold,x,py,.68,.106);
        for(let j=0;j<5;j++) {
          const sz=.105-.015*j;
          gem(m.brass,x-s*(.33+j*.14),py,.565,sz);
          gem(m.brass,x,py-sy*(.33+j*.14),.565,sz);
        }
      }
      for(let j=0;j<19;j++) {
        const u=(j/18-.5)*.86;
        gem(m.gold,w*u,y+s*(h/2+.09),.562,.036);
        gem(m.gold,s*(w/2+.09),y+h*u,.562,.036);
      }
    }
    // Deep plinth and dentil cornice beneath the velvet.
    for(const [dy,d,c] of [[0,.89,m.black],[.12,.94,m.brass],[.21,.86,m.stone]]) {
      box(c,0,y-h/2-.49+dy,.25,w+.84,.105,d);
    }
    for(let i=-9;i<=9;i++)box(m.pale,i*w/19,y-h/2-.63,.48,.12,.17,.22);
  }

  for(const bay of bays) {
    parent=new T.Group();
    parent.position.set(bay.x,0,bay.z);parent.rotation.y=bay.angle;
    stonework.add(parent);
    const center=bay.kind==='adventure';
    box(m.wall,0,5,-.285,bay.width+.09,10,.56);
    box(m.black,0,.54,.06,bay.width,1.08,.7);
    for(const y of [.62,.81,5.7,5.81,8.94])box(m.brass,0,y,.08,bay.width,.06,.25);
    for(const y of [.48,5.98,9])box(m.stone,0,y,.09,bay.width,.23,.38);
    arch(0,5.65,.18,bay.width/2-.5);
    windowRose(center?7.04:6.64,center?1.38:1.04);
    display(bay);
    for(let i=0;i<3;i++) {
      const span=bay.width+.18+i*.9;
      box(m.step,0,.57-.21*i,.18+i*.61,span,.205,1.34);
      box(m.brass,0,.645-.21*i,.86+i*.61,span,.023,.02);
    }
    for(const side of [-1,1]){
      const x=side*bay.width/2;
      if(center||side*bay.x>0)pillar(x,.18,.38);
      // Vertical gilded lancets carry the same blue light down the aisles.
      const offset=side*(bay.width/2-.68);
      box(m.black,offset,3.54,.148,.49,5.6,.24);
      for(let j=-1;j<=1;j++){
        const px=offset+j*.125;
        box(m.gold,px,3.76,.28,.022,5,.06);
        for(let k=0;k<8;k++)gem(k%2 ? m.glass : m.gold,px,1.75+k*.59,.31,.053).scale.y=3;
      }
    }
  }
  parent=stonework;
  for(const s of [-1,1]){
    box(m.wall,s*7.32,5,3.1,.55,10,10.4);
    for(const z of [.19,3.3,6.3])pillar(s*6.86,z,.47);
    for(let j=0;j<12;j++){
      const x=s*(1.85+random()*.75);
      candles(x,[.675,.465,.255][j%3],[-5.58,-4.98,-4.37][j%3],2);
    }
    for(const [xx,z,base,height,r] of [[2.26,-4.13,.14,1.18,.37],[4.52,1.03,0,1.51,.49]]) {
      const x=s*xx, y=base+height;
      column(m.black,x,base+.14,z,.43,.5,.28,8);
      column(m.pale,x,base+height*.48,z,.18,.27,height*.75,10);
      for(let k=0;k<6;k++){
        const yy=base+.32+k*.16;
        column(k%2?m.copper:m.brass,x,yy,z,.29-.012*k,.31-.012*k,.064,10);
      }
      column(m.black,x,y-.26,z,r,r*.44,.44,16);
      for(let k=0;k<3;k++)column(m.brass,x,y-.24+k*.11,z,r*(.83+k*.15),r*(.78+k*.15),.067,16);
      for(let j=0;j<12;j++){
        const a=j*tau/12;
        gem(m.gold,x+r*Math.cos(a),y-.07,z+r*Math.sin(a),.063).scale.y=2.6;
      }
      column(m.wick,x,y,z,r*.88,r*.9,.032);
      fires.push([x,y,z,r]);
      candles(x-s*.56,0,z+.18,7);
    }
    for(let j=0;j<3;j++)candles(s*(3.92+j*.61),.675,-4.44+j*.78,6);
  }

  // The sigil and the marble are independent layers over the reflection.
  const floor = place(new T.PlaneGeometry(23,23),m.step,0,0,0);
  floor.rotation.x=-Math.PI/2;
  const compass=new T.MeshStandardMaterial({map:paint(1024,1024,windRose),metalness:.65,roughness:.45,envMapIntensity:.22,transparent:true,depthWrite:false});
  place(new T.PlaneGeometry(6.6,6.6),compass,0,.016,.32).rotation.x=-Math.PI/2;
  for(const s of [-1,1])for(const x of [3.42,3.51,3.78]){
    box(m.brass,s*x,.008,.21,.035,.01,8.9);
  }
  for(const y of [.045,.088,.15])column(y===.088?m.brass:m.black,0,y,1.21,1.08-y,1.11-y,.075,48);
  for(const r of [.88,.93])ring(m.gold,0,.199,1.21,r,.014).rotation.x=Math.PI/2;
  batch(stonework);

  const mirror = new Reflector(new T.PlaneGeometry(19,19),{
    color:0x9b816a,textureWidth:640,textureHeight:360,clipBias:.001,
  });
  mirror.position.y=.006;
  mirror.rotation.x=-Math.PI/2;
  mirror.material.fragmentShader=mirror.material.fragmentShader.replace(
    'color ), 1.0 );','color ), 0.126 );');
  mirror.material.transparent=true;mirror.material.depthWrite=false;
  mirror.renderOrder=-2;
  scene.add(mirror);
  const light=makeFirelight(scene,fires,flames);
  return {
    quality(mode){mirror.visible=mode==='max';light.quality(mode)},
    update(time){light.update(time)},
    dispose(){mirror.dispose();light.dispose()},
  };
}
