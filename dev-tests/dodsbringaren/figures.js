import * as T from 'three';
const V=(...a)=>new T.Vector3(...a), Z=V(0,0,1), {PI,sin,cos}=Math, TAU=2*PI;
const gold=0xd19443,shine=0xffd789,bronze=0x875024,iron=0x484958,blue=0x204682,
  cobalt=0x3869a5,leather=0x4c281d,bone=0xe7d5ad,ivory=0xffefce,skin=0xd88254,
  black=0x21161b,steel=0xcadbf4;
let seed=798;
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const mat=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:27,specular:0x534343});
mat.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 objectLoc;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nobjectLoc=position;');
  s.fragmentShader='varying vec3 objectLoc;\n'+s.fragmentShader.replace('#include <color_fragment>',`
  #include <color_fragment>
  vec3 pat=fract(objectLoc*vec3(201.7,257.6,109.9));
  pat+=dot(pat,pat.yzx+33.33);
  float tooth=fract((pat.x+pat.y)*pat.z);
  diffuseColor.rgb*=.79+.32*tooth;
  `);
};
const shell=new T.SphereGeometry(1,14,10), bead=new T.SphereGeometry(1,7,5);
const cube=new T.BoxGeometry(1,1,1);
function part(parent,x=0,y=0,z=0){
  let g=new T.Group();g.position.set(x,y,z);parent.add(g);return g;
}
// One indexed mesh per rigid link. Accessories share the transform of their bone.
class Sculpt{
  constructor(){this.p=[];this.n=[];this.c=[];this.index=[];}
  add(geo,c,p=[0,0,0],scale=[1,1,1],rot=[0,0,0]){
    const q=rot.isQuaternion?rot:new T.Quaternion().setFromEuler(new T.Euler(...rot));
    const m=new T.Matrix4().compose(V(...p),q,V(...scale));
    const norm=new T.Matrix3().getNormalMatrix(m);
    let base=this.p.length/3, a=geo.attributes, color=new T.Color(c),v=V();
    for(let i=0;i<a.position.count;i++){
      v.fromBufferAttribute(a.position,i).applyMatrix4(m);this.p.push(v.x,v.y,v.z);
      v.fromBufferAttribute(a.normal,i).applyNormalMatrix(norm);this.n.push(v.x,v.y,v.z);
      this.c.push(color.r,color.g,color.b);
    }
    const idx=geo.index?.array;
    for(let i=0;i<(idx?.length||a.position.count);i++)this.index.push(base+(idx?idx[i]:i));
  }
  oval(c,p,s,r){this.add(Math.max(...s)<.04?bead:shell,c,p,s,r)}
  box(c,p,s,r){this.add(cube,c,p,s,r)}
  pin(c,p,s){this.add(bead,c,p,[s,s,s])}
  rod(c,a,b,r,r2=r,n=10){
    const u=V(...a),v=V(...b),dir=v.clone().sub(u);
    this.add(new T.CylinderGeometry(r2,r,dir.length(),n),c,u.lerp(v,.5).toArray(),[1,1,1],
       new T.Quaternion().setFromUnitVectors(V(0,1,0),dir.normalize()));
  }
  band(c,z,r,t,y=1){this.add(new T.TorusGeometry(r,t,5,32),c,[0,0,z],[1,y,1])}
  line(c,ps,r,n=ps.length*2,k=5){
    this.add(new T.TubeGeometry(new T.CatmullRomCurve3(ps.map(p=>V(...p))),n,r,k),c);
  }
  slab(c,points,depth,z=0){
    const shape=new T.Shape(points.map(p=>new T.Vector2(...p)));
    this.add(new T.ExtrudeGeometry(shape,{depth,bevelSegments:1,bevelThickness:.002,bevelSize:.001}),c,[0,0,z-depth/2]);
  }
  finish(parent,...offset){
    const g=new T.BufferGeometry();
    for(const [key,data] of [['position',this.p],['normal',this.n],['color',this.c]])
      g.setAttribute(key,new T.Float32BufferAttribute(data,3));
    g.setIndex(this.index);g.computeBoundingSphere();
    const m=new T.Mesh(g,mat);m.castShadow=m.receiveShadow=true;m.position.set(...(offset.length?offset:[0,0,0]));parent.add(m);return m;
  }
}
function shield(parent,hero){
  const s=new Sculpt(),r=hero?.416:.438,trim=hero?gold:0x9b8973;
  s.rod(leather,[0,0,-.045],[0,0,.005],r,r,44);
  const wood=hero?[0x69351d,0x995128,0x7d4122,0xa45b2a]:[0x581814,0x762222,0x902821,0x691811];
  for(let i=-5;i<=5;i++){
    const x=i*.072,l=Math.sqrt(r*r-(Math.abs(x)+.035)**2);
    s.box(wood[(i+8)%4],[x,0,.009],[.069,2*l,.025]);
    for(let j=0;j<4;j++)s.box(j===1?0x371b16:hero?0xb46a36:0xad4734,[x+(rand()-.5)*.064,0,.022],[.001+rand()*.003,2*l*rand(),.001]);
  }
  s.band(iron,.006,r-.021,.04);s.band(trim,.033,r-.048,.014);s.band(trim,.032,r+.002,.009);
  for(let i=0;i<24;i++){
    const a=TAU*i/24,x=cos(a),y=sin(a);
    s.pin(i%3?trim:shine,[x*(r-.021),y*(r-.021),.048],.012);
    if(i%6===0){
      const blade=[[.06,-.045],[.235,-.023],[r-.06,-.08],[r-.047,0],[r-.06,.08],[.235,.023],[.06,.045]];
      s.slab(hero?gold:iron,blade.map(([u,v])=>[x*u-y*v,y*u+x*v]),.021,.034);
      s.rod(trim,[.12*x,.12*y,.047],[.36*x,.36*y,.047],.01,.003);
      s.pin(shine,[.314*x,.314*y,.052],.014);
    }
    if(!hero&&i%3===0) s.line(0xe4c898,[[.19*x,.19*y,.033],[.308*x-.045*y,.308*y+.045*x,.033],[.29*x,.29*y,.034],[.33*x,.33*y,.034]],.007,5);
  }
  s.oval(hero?bronze:iron,[0,0,.04],[.14,.14,.083]);
  s.band(trim,.056,.145,.017);s.band(shine,.091,.11,.008);
  for(let i=0;i<10;i++)s.pin(trim,[.123*cos(i*TAU/10),.123*sin(i*TAU/10),.091],.011);
  s.oval(hero?shine:0xb1a69a,[0,0,.104],[.078,.078,.045]);
  return s.finish(parent);
}
// Positive local X follows the measured axis of the 720 × 900 override.
export const mount={grip:[.835,.178],tip:[.060,.988],size:[720,900],hand:'left'};
export const axis=mount.tip.map((p,i)=>(p-mount.grip[i])*mount.size[i]);
export const span=Math.hypot(...axis)*.00124;
function sword(parent,hero){
  const s=new Sculpt(),l=hero?span:.87, h=hero?.143:.127;
  s.rod(black,[-.17,0,0],[h,0,0],.033);
  for(let k=-6;k<6;k++)s.rod(k%2?bronze:leather,[k*.024,0,0],[k*.024+.009,0,0],.036);
  s.oval(gold,[-.182,0,0],[.052,.044,.044]);
  if(hero)for(const d of [-1,1])s.line(gold,[[-.17,d*.024,0],[-.21,d*.043,0],[-.254,0,0]],.011);
  const outline=[[h,0],[h+.055,.087],[h+.112,.065],[h+.161,.084],[h+.205,.061],[l-.158,.042],[l,0]];
  if(!hero)outline.splice(1,4,[.18,.06],[.24,.051]);
  for(const d of [-1,1]){
    let side=outline.map(([x,y])=>[x,d*y]);
    s.slab(d>0?0x889fbe:steel,side,.024);
    s.line(0xf1fbff,side.map(([x,y])=>[x,y,.013]),.006,16);
    if(hero){
      s.line(bronze,[[.16,d*.022,.022],[.33,d*.032,.022],[.46,d*.019,.022],[l-.19,0,.022]],.009);
      s.line(gold,[[.34,d*.036,.025],[.30,d*.053,.025],[.265,d*.084,.025],[.292,d*.10,.025]],.009,8);
      const swept=[[.103,0],[.175,0],[.205,.07],[.17,.145],[.2,.20],[.16,.19],[.138,.147],[.084,.173],[.132,.091]];
      s.slab(bronze,swept.map(([x,y])=>[x,y*d]),.066);
      s.line(shine,[[.15,0,.041],[.12,.106*d,.04],[.143,.156*d,.04],[.193,.197*d,.04]],.009);
      s.line(gold,[[.155,.10*d,.04],[.204,.152*d,.04],[.231,.12*d,.04],[.214,.102*d,.04]],.009);
      s.pin(gold,[.12,.112*d,.047],.016);
    }else s.rod(iron,[h,0,0],[h+.036,d*.156,0],.036,.022);
  }
  s.rod(hero?gold:iron,[h,0,.019],[l-.118,0,.019],hero?.022:.012,.003);
  if(hero){
    for(let i=0;i<8;i++){const x=.268+i*.072;s.box(shine,[x,0,.038],[.027,.027,.005],[0,0,PI/4])}
    s.oval(gold,[h,0,0],[.093,.082,.057]);
    s.oval(0x991005,[h,0,.05],[.058,.044,.036]);
    s.pin(0xff7a31,[h+.012,.014,.078],.014);
  }
  return s.finish(parent);
}
function face(parent,hero){
  const s=new Sculpt();
  if(hero){
    s.oval(skin,[.039,0,.004],[.133,.118,.165]);
    s.oval(skin,[.133,0,-.039],[.068,.022,.03],[0,.12,0]);
    s.oval(0x853229,[.154,0,-.078],[.018,.041,.013]);
    for(const d of [-1,1]){
      s.oval(0x34221c,[.16,d*.053,.002],[.011,.024,.009]);
      s.rod(leather,[.167,d*.026,.022],[.14,d*.088,.033],.009,.004);
    }
    s.oval(0x8c4b21,[-.02,0,.052],[.169,.154,.168]);
    const hair=[0xc88440,0xffdb8a,0xb06528,0xffbc5b,0xe79e48,0x9c5322];
    for(const d of [-1,1]){
      for(let i=0;i<18;i++){
        const a=i/17,x=.14-a*.289;
        s.line(hair[i%6],[[x,.009*d,.048+.17*Math.sqrt(1-((x+.02)/.175)**2)],
          [x-.014,d*.081,.14+.059*sin(a*PI)], [x-.045,d*(.122+.03*sin(a*PI)),.05+.053*sin(a*PI)],
          [-.146,d*.113,-.035-a*.107]],.009+rand()*.007,8);
      }
      for(let k=0;k<3;k++){
        let points=[];
        for(let i=0;i<=38;i++){
          const a=i/38,b=a*PI*.845+.32,t=a*TAU*5.5+k*TAU/3,r=.157+.019*sin(t);
          points.push([-.013+cos(b)*r,d*sin(b)*r,.119+.021*cos(t)-.033*a+.048*sin(b)]);
        }
        s.line([0xffcf78,0x7d3816,0xe79a39][k],points,.019,55);
      }
      s.pin(gold,[-.177,.053*d,.057],.033);
      s.line(shine,[[.13,d*.075,.11],[.099,d*.128,.058],[.093,d*.124,-.086],[.125,d*.141,-.19]],.012);
    }
  }else{
    s.oval(bone,[-.015,0,.059],[.173,.164,.174]);
    s.oval(bone,[.098,0,-.018],[.099,.129,.125]);
    for(const d of [-1,1]){
      s.oval(black,[.154,d*.071,.036],[.067,.06,.062],[0,-.5,0]);
      s.oval(0xff5115,[.208,d*.071,.052],[.012,.022,.016]);
      s.rod(ivory,[.209,d*.011,.099],[.149,d*.134,.121],.029,.015);
      s.oval(ivory,[.137,d*.112,-.028],[.053,.052,.041]);
      s.rod(bone,[.07,d*.109,-.041],[.157,d*.075,-.145],.026);
    }
    s.oval(black,[.2,0,-.014],[.027,.027,.041]);
    s.oval(black,[.17,0,-.101],[.056,.086,.051]);
    for(let j=-3;j<=3;j++)for(let d of [-1,1])s.box(ivory,[.223-j*j*.003,.021*j,-.102+d*.024],[.027,.017,.034]);
    s.oval(bone,[.145,0,-.157],[.064,.093,.027]);
    s.line(0x756049,[[-.133,0,.19],[-.065,.044,.22],[-.038,.017,.232],[.018,.065,.22],[.059,.041,.215]],.004);
  }
  return s.finish(parent);
}
function locks(parent){
  const s=new Sculpt();
  for(let i=0;i<27;i++){
    let y=(i-13)*.009,l=.38+rand()*.3,x=-.05-rand()*.08;
    s.line([0x804120,0xd78b35,0xfece72,0xbe712d,0xe69d47][i%5],[[0,y*.63,0],[x,y,-.134],[x-.06,y*1.25,-.257],
     [x-.1,y*1.3+.026,-l*.75],[x-.161,y*1.55,-l],[x-.18,y*1.68-.024,-l-.061]],.013+rand()*.013,16);
  }
  return s.finish(parent);
}
function trunk(parent,hero){
  const s=new Sculpt();
  if(hero){
    s.oval(blue,[0,0,.263],[.154,.218,.268]);
    s.rod(blue,[0,0,.13],[0,0,.377],.151,.185);
    for(let d of [-1,1]){
      s.oval(cobalt,[.089,d*.092,.371],[.126,.113,.121]);
      s.line(gold,[[.193,0,.36],[.18,d*.155,.32],[.062,d*.188,.331],[-.086,d*.186,.346]],.011);
      s.line(gold,[[.109,d*.041,.076],[.149,d*.061,.212],[.165,d*.087,.286]],.009);
      s.line(gold,[[.191,0,.387],[.19,d*.122,.457],[.096,d*.137,.497],[-.106,d*.146,.506]],.012);
      for(let i=0;i<4;i++){
        const a=i*.49,x=cos(a)*.21,y=sin(a)*.206;
        s.box(leather,[x,y*d,-.09],[.048,.116,.273],[0,-.35,a*d]);
        s.pin(bronze,[x*1.22,y*d*1.22,-.16],.015);
      }
    }
    s.box(blue,[.278,0,-.152],[.026,.156,.354],[0,-.25,0]);
    s.line(gold,[[.26,-.072,-.02],[.325,-.062,-.273],[.338,0,-.32],[.325,.062,-.273],[.26,.072,-.02]],.009);
    s.rod(skin,[0,0,.433],[.043,0,.637],.097,.084);
  }else{
    s.oval(bone,[0,0,.006],[.112,.185,.092]);
    s.rod(black,[-.059,0,.054],[-.059,0,.571],.051);
    for(let j=0;j<10;j++)s.oval(bone,[-.05,0,.08+.053*j],[.076,.074,.038]);
    for(let i=0;i<7;i++){
      const z=.172+i*.052,l=.138+.069*sin(i*.45);
      for(const d of [-1,1])s.line(bone,[[-.067,0,z+.061],[-.102,d*l*.7,z+.049],[.025,d*l,z],[.131,d*l*.59,z-.016],[.159,d*.013,z+.017]],.018,10);
    }
    s.rod(bone,[.151,0,.194],[.118,0,.49],.018,.036);
    s.rod(bone,[-.024,0,.542],[.073,0,.679],.044);
    for(let d of [-1,1])s.rod(ivory,[0,.24*d,.441],[.082,0,.481],.039);
    for(let i=0;i<9;i++){
      const a=i*TAU/9;
      s.box(i%2?0x5e1914:0x82251b,[.145*cos(a),.2*sin(a),-.116],[.033,.099,.156+rand()*.16],[0,-.25,a]);
    }
    s.line(0x711911,[[-.073,-.189,.433],[-.14,0,.508],[-.066,.225,.48],[.139,.165,.404],[.198,.011,.294],[.105,-.171,.119]],.036);
  }
  s.band(leather,.051,.157,.046,1.23);
  s.band(bronze,.086,.165,.012,1.24);
  s.oval(gold,[.202,0,.041],[.027,.058,.06]);
  s.pin(black,[.224,0,.041],.028);
  return s.finish(parent);
}
function pad(parent,hero,d){
  const s=new Sculpt(),x=hero?blue:0x482832;
  s.oval(leather,[0,0,-.042],[.164,.147,.117]);
  s.oval(x,[0,0,.012],[.173,.157,.119]);
  s.band(hero?gold:0x957666,.017,.17,.016,.92);
  s.band(hero?shine:bronze,-.063,.161,.011,.9);
  for(let i=0;i<12;i++){
    let a=TAU*i/12;
    s.pin(hero?shine:bronze,[.155*cos(a),.142*sin(a),.063],.011);
  }
  if(hero){
    s.line(gold,[[-.143,0,.083],[0,0,.134],[.146,0,.084]],.008);
    for(let k of [-1,1])s.line(shine,[[.083,0,.124],[-.029,.064*k,.119],[-.079,.044*k,.119],[-.051,.03*k,.124]],.007);
    s.oval(gold,[0,0,.133],[.041,.033,.012]);
    s.oval(blue,[0,0,.142],[.024,.018,.009]);
  }else{
    s.line(0x992d21,[[-.13,-.023,.085],[0,-.01,.138],[.134,.028,.088]],.02);
    for(let i=-1;i<=1;i++)s.rod(iron,[.065*i,.056*d,.094],[.09*i,.132*d,.172],.035,.001);
  }
  const m=s.finish(parent,0,.245*d,.458);m.rotation.x=-d*.38;return m;
}
function link(parent,hero,leg,upper){
  const s=new Sculpt(),l=leg?(upper?.458:.427):(upper?.344:.336),r=leg?.103:.077;
  if(hero){
    s.rod(leg||!upper?leather:skin,[0,0,0],[0,0,l],r*1.12,r*.8,14);
    s.oval(leg?leather:skin,[0,0,l],[r*.89,r*.89,r*.83]);
    if(!upper){
      for(let i=0;i<4;i++){
        let z=.047+l*.22*i,rr=r*(1.15-i*.082);
        s.rod(i%2?bronze:0x39211b,[0,0,z],[0,0,z+.031],rr,rr);
        s.band(i===3?gold:bronze,z,rr,.01);
        for(let j=0;j<7;j++)s.pin(gold,[rr*cos(j*.9),rr*sin(j*.9),z+.017],.009);
      }
      if(leg)for(let i=0;i<16;i++)s.oval(i%2?0xb58758:0x816249,[.109*cos(i*.393),.109*sin(i*.393),.114],[.032,.036,.055]);
    }
    if(leg&&upper){
      s.oval(iron,[.048,0,l],[.078,.104,.112]);s.band(gold,l,.101,.012);
    }
  }else{
    const w=leg?.037:.029;
    for(const j of upper?[0]:[-1,1]){
      const x=j*w*.84,a=[x,0,.036],b=[x,0,l-.018];
      s.rod(bone,a,b,w*(upper?1:.66),w*(upper?1.18:.82));
      for(const p of [a,b])s.oval(bone,p,[w*1.47,w*1.41,.054]);
    }
    if(!upper)for(let i of [.16,.65,.78])s.rod(i===.78?bronze:iron,[0,0,l*i],[0,0,l*i+.046],w*2.15);
  }
  return {mesh:s.finish(parent),length:l};
}
function foot(parent,hero){
  const s=new Sculpt();
  if(hero){
    s.oval(black,[.058,0,-.069],[.187,.093,.041]);
    s.oval(leather,[.059,0,-.032],[.181,.097,.083]);
    s.oval(iron,[.153,0,-.031],[.105,.096,.073]);
    s.rod(gold,[.111,.087,-.031],[.111,-.087,-.031],.015);
  }else{
    s.oval(iron,[.051,0,-.067],[.183,.092,.04]);
    for(let j=-2;j<=2;j++)s.rod(bone,[-.014,j*.025,0],[.214-Math.abs(j)*.022,j*.039,-.042],.021,.015);
    s.box(leather,[.105,0,-.014],[.041,.172,.051]);
  }
  return s.finish(parent);
}
function linkTo(link,a,b){
  const v=b.clone().sub(a);
  link.mesh.position.copy(a);link.mesh.scale.z=v.length()/link.length;
  link.mesh.quaternion.setFromUnitVectors(Z,v.normalize());
}
function chain(pair,a,b,hint){
  const v=b.clone().sub(a),d=Math.max(.001,v.length());v.divideScalar(d);
  const x=(d*d+pair[0].length**2-pair[1].length**2)/(2*d);
  const h=Math.sqrt(Math.max(.00006,pair[0].length**2-x*x));
  const bow=hint.addScaledVector(v,-hint.dot(v)).normalize();
  const joint=a.clone().addScaledVector(v,x).addScaledVector(bow,h);
  linkTo(pair[0],a,joint);linkTo(pair[1],joint,b);
}
export function actor(stage,hero) {
  const root=part(stage),body=part(root),head=part(body,.066,0,.668);
  trunk(body,hero);face(head,hero);
  const hair=hero?locks(head):null;
  const limbs=[1,-1].map(d=>{
    pad(body,hero,d);
    const hand=part(root),s=new Sculpt();
    s.oval(hero?leather:bone,[0,0,0],[.076,.065,.065]);
    for(let i=-1.5;i<2;i++)s.oval(hero?skin:ivory,[.03*i,.014,.028],[.015,.057,.037]);
    s.finish(hand);
    const pair=leg=>[link(root,hero,leg,true),link(root,hero,leg,false)];
    return {d,hand,arm:pair(false),leg:pair(true),foot:foot(root,hero)};
  });
  const swordHand=limbs[hero?0:1].hand,shieldHand=limbs[hero?1:0].hand;
  const blade=sword(swordHand,hero),disc=shield(root,hero);
  function pose(b,grip,guard,boots){
    // Local X forward, Y left, Z up. Knee and elbow poles stay in body space.
    const [x,y,z,twist,lean,roll,look,nod,flow]=b;
    body.position.set(x,y,z);body.rotation.set(roll,lean,twist,'ZYX');
    head.rotation.set(0,nod,look,'ZYX');
    if(hair){hair.position.set(-.158,0,.049);hair.rotation.set(flow,-.07-lean*.53,0)}
    const local=(x,y,z)=>V(x,y,z).applyQuaternion(body.quaternion).add(body.position);
    const [gx,gy,gz,az,el,bank]=grip;
    swordHand.position.set(gx,gy,gz);swordHand.rotation.set(bank,-el,az,'ZYX');
    disc.position.set(...guard.slice(0,3));
    const normal=V(...guard.slice(3,6)).normalize();
    disc.quaternion.setFromUnitVectors(Z,normal);
    disc.rotateZ(guard[6]||0);
    shieldHand.position.copy(disc.position).addScaledVector(normal,-.102);
    for(let i=0;i<2;i++){
      const {d,arm,leg,foot,hand}=limbs[i],boot=boots[i];
      foot.position.set(...boot.slice(0,3));foot.rotation.set(0,boot[4]||0,boot[3],'ZYX');
      chain(leg,local(0,.141*d,0),foot.position,V(1,d*.24,0).applyQuaternion(body.quaternion));
      chain(arm,local(0,.25*d,.445),hand.position,V(-.37,d*.69,-1).applyQuaternion(body.quaternion));
    }
  }
  return {root,body,head,disc,blade,swordHand,pose};
}
