// A single mesh samples a fire field in Lyra's local coordinates. Stack
// the samples on the dominant viewing axis for the current camera. Each
// sample tests against the live depth buffer, including the caster's hands.
// All distances in the shader are in dm, Z up as in the authored motion.
import {FlatMaterial,Geometry3D,Mesh3D} from '@pixi/3d';

const vertex=`{
  vec3 dir=vec3(uViewMatrix[0][2],uViewMatrix[1][2],uViewMatrix[2][2]);
  vec3 ray=vec3(dot(dir,modelMatrix[0].xyz),dot(dir,modelMatrix[1].xyz),dot(dir,modelMatrix[2].xyz));
  vec3 eye=vec3(ray.x,-ray.z,ray.y);
  vec3 axis=abs(eye);
  vec3 radius=vec3(material.extentX,material.extentY,material.extentZ);
  vec3 sampleAt=position.xyz;
  if(axis.x>=max(axis.y,axis.z)){
    sampleAt=vec3(position.z*sign(eye.x),position.x,position.y);
  }else if(axis.y>axis.z){
    sampleAt=vec3(position.x,position.z*sign(eye.y),position.y);
  }else{
    sampleAt=vec3(position.x,position.y,position.z*sign(eye.z));
  }
  vec3 place=sampleAt*radius;
  position=vec4(vec3(place.x,place.z,-place.y)*0.096,1.0);
  vField=place;
}`;

// A periodic lattice lets the rising gas complete a full 32-cell cycle in
// exactly six seconds. No texture reads, per-frame uploads or random seeds.
const noise=`
float turbulence(vec3 p){
  vec3 c=floor(p);
  vec3 f=fract(p);
  vec3 w=f*f*(vec3(3.0)-2.0*f);
  vec3 cell=c-floor(c/32.0)*32.0;
  float up=1.0-32.0*step(31.0,cell.z);
  vec2 stepXY=vec2(1.0)-32.0*step(vec2(31.0),cell.xy);
  vec2 offsetXY=stepXY*vec2(105.0,389.0);
  vec4 h=fract((vec4(dot(cell,vec3(105.0,389.0,639.0)))+vec4(0.0,offsetXY.x,offsetXY.y,offsetXY.x+offsetXY.y))/1024.0);
  vec4 k=fract(h+vec4(up*639.0/1024.0));
  vec4 v=mix(fract(h*(h+vec4(1.0))*79.97),fract(k*(k+vec4(1.0))*79.97),w.z);
  return 2.0*mix(mix(v.x,v.y,w.x),mix(v.z,v.w,w.x),w.y)-1.0;
}
`;
const orb=`
  vec3 sphere=p/(0.735+0.28*material.opened);
  float dist=length(sphere);
  float lift=smoothstep(0.12,1.3,sphere.z);
  float spin=2.0*angle+1.24*length(sphere.xz)-0.19*lift;
  float xx=sphere.x+lift*(0.12*sin(3.0*sphere.z-5.0*angle)+0.075*sin(4.0*angle+0.4*sphere.z));
  float zz=sphere.z-0.2*lift;
  vec3 whorl=vec3(1.65*(xx*cos(spin)+zz*sin(spin)),2.22*sphere.y-0.89*length(sphere.xz),
                  1.49*(zz*cos(spin)-xx*sin(spin))+0.61*cos(angle));
  float vortex=turbulence(whorl);
  float eddy=turbulence(whorl*2.7+vec3(vortex*1.79));
  float gas=mix(vortex,wind,smoothstep(0.52,1.28,dist)*(0.30+0.7*lift))+0.39*eddy+0.18*curl;
  float shell=1.0-dist+0.196*gas;
  float taper=0.93-length(vec2(xx,sphere.y))-0.415*max(sphere.z,0.0)-1.47*max(0.19-sphere.z,0.0)+0.52*flow;
  float edge=max(shell,taper);
  float arc=exp(-abs(edge-0.016)*14.0);
  float molten=exp(-abs(eddy+0.4*gas+0.1)*7.0);
  density=(smoothstep(-0.085,0.28,edge)*(0.40+1.37*molten)+arc*1.43+2.9*exp(-5.4*dist*dist))
    *(1.0-smoothstep(1.48,2.38,sphere.z));
  heat=0.26+0.64*molten+0.31*arc+1.5*exp(-3.2*dist*dist)+0.19*flow;
`;
const wall=`
  float gate=smoothstep(0.09,0.95,material.reach);
  float width=1.02+1.92*smoothstep(0.03,0.99,material.reach);
  float u=p.x/width;
  float z=p.z-u*material.tilt;
  float bend=0.62*u*u-0.22*gate+0.06*p.x*sin(2.0*angle)+0.18*sin(1.6*p.x+1.3*p.z-3.0*angle)+0.08*p.z;
  float xx=abs(p.x+0.15*flow+0.04*sin(3.4*p.x+2.7*z-7.0*angle));
  float arch=length(vec2(xx+0.195,1.32*max(0.0,z+0.09)))-1.51*gate+0.03+0.031*z+0.1*curl;
  float foot=z+1.05+0.77*gate-0.41*u*u-0.14*cos(5.7*p.x+3.0*angle)+0.23*flow;
  float top=0.93+0.13*gate-z-0.45*u*u+0.46*gate*exp(-0.54*xx*xx)+0.94*flow;
  float rim=exp(-abs(arch-0.11)*4.1)*gate;
  float lobe=exp(-11.0*(xx/width-0.72)*(xx/width-0.72));
  float sheet=(p.y-bend+0.18*wind-0.11*curl)/(0.42+0.18*lobe+0.085*rim);
  float body=smoothstep(-0.05,0.18,arch)*smoothstep(-0.18,0.34,foot)
    *smoothstep(-0.17,0.39,width-xx+0.22*flow)*smoothstep(-0.26,0.37,top);
  float blaze=exp(-abs(flow-0.22)*6.8)+0.51*exp(-abs(curl-0.12)*9.0);
  density=body*exp(-1.54*sheet*sheet)*(0.41+1.36*blaze+0.78*rim+0.54*lobe);
  heat=0.18+0.45*rim+0.40*lobe+0.39*blaze+0.29*flow-0.11*z;
`;
const spirit=`
  float size=material.rise;
  float seed=length(p+vec3(0.08*sin(angle*2.0),0.0,2.02*size))/(0.67-0.32*size);
  float heart=exp(-seed*seed*2.32);
  vec3 hood=(p+vec3(0.0,-0.14*size,0.16*size))/(0.31+0.621*sqrt(size));
  float fringe=length(vec3(0.88*hood.x,0.90*hood.y,0.84-hood.z))-0.91-0.38*flow;
  float skirt=length(hood.xy)-0.73-0.32*wind;
  float mantle=exp(-3.3*fringe*fringe)+exp(-4.3*skirt*skirt-0.77*(hood.z+0.39)*(hood.z+0.39));
  float coal=exp(-abs(flow+0.12)*6.1)+0.43*exp(-abs(curl-0.1)*13.0);
  float trail=smoothstep(-3.04,-2.07,hood.z+0.25*wind)*(1.0-smoothstep(1.48,2.62,hood.z));
  density=heart*(1.9+0.81*wind)+material.appear*trail*mantle*(0.075+0.52*coal+0.18*flow);
  heat=0.23+0.39*flow+0.28*coal+heart*0.92;
`;
const sample=`{
  vec3 p=vField;
  float angle=material.phase*6.28318530718;
  float t=material.phase*32.0;
  vec3 q=p*vec3(1.92,2.43,1.23)-vec3(0.0,0.0,t);
  float wind=turbulence(q);
  float curl=turbulence(2.46*p*vec3(1.82,1.74,1.12)+vec3(1.67*wind,0.97*wind,-2.0*t+0.41*wind));
  float fine=turbulence(6.7*p+vec3(2.1*wind+curl,curl-0.78*wind,-4.0*t+1.17*curl));
  float flow=wind+0.42*curl+0.23*fine;
  float density=0.0;
  float heat=0.0;
  if(material.spell<0.5){${orb}}
  else if(material.spell<1.5){${spirit}}
  else{${wall}}
  float distanceFromAxis=length(p*vec3(1.0-0.46*step(1.5,material.spell),1.0,0.94));
  float halo=0.11*exp(-0.88*distanceFromAxis*distanceFromAxis);
  vec3 border=abs(p)/vec3(material.extentX,material.extentY,material.extentZ);
  float gateEdge=1.0-smoothstep(0.73,0.995,max(border.x,max(border.y,border.z)));
  float power=(max(0.0,density)+halo)*material.energy*gateEdge;
  float flame=clamp(heat+fine*0.15,0.0,1.6);
  float gold=flame*flame;
  float spark=gold*gold;
  float hot=smoothstep(0.52,1.52,flame);
  albedo=vec3(1.02+0.67*flame+2.55*hot,0.043+0.41*gold+0.97*spark,0.002+0.19*spark*gold);
  alpha=1.0-exp(-power);
}`;

// Same arithmetic in both backends. Translate only the declarations in
// this restricted subset, with a mutable binding for branch outputs.
function wgsl(src){
  return src.replace('float turbulence(vec3 p)','fn turbulence(p: vec3f) -> f32')
    .replace(/\b(?:vec[234]|float) (\w+)=/g,'let $1=')
    .replace(/let (density|heat|sampleAt)=/g,'var $1=')
    .replace(/\bvec([234])\(/g,'vec$1f(')
    .replace(/\buViewMatrix\b/g,'camera.uViewMatrix')
    .replace(/\bvField=/g,'output.vField=').replace('=vField;','=input.vField;')
    .replace(/\bvUV\b/g,'input.vUV');
}
const bit={
  name:'ma01cVolume',
  bindings:{material:{phase:'f32',opened:'f32',reach:'f32',tilt:'f32',rise:'f32',appear:'f32',
    spell:'f32',energy:'f32',extentX:'f32',extentY:'f32',extentZ:'f32'}},
  interStage:{vField:'vec3<f32>'},
  gl:{header:noise,vertex:{beforeTransform:vertex},fragment:{material:sample}},
  gpu:{header:wgsl(noise),vertex:{beforeTransform:wgsl(vertex)},fragment:{material:wgsl(sample)}}
};

function mesh(node,positions,indices,extra,uvs){
  const geometry=new Geometry3D({positions:new Float32Array(positions),indices:new Uint16Array(indices),
    ...(uvs?{uvs:new Float32Array(uvs)}:{}),interleave:false});
  const material=new FlatMaterial({extraBits:[extra],alphaMode:'blend',doubleSided:true});
  const m=new Mesh3D({geometry,material,castShadow:false,receiveShadow:false});
  m.label=extra.name;
  return node.addChild(m);
}

export function volume(node,layers){
  const positions=[],indices=[];
  for(let i=0;i<layers;i++){
    const j=i*4,t=(i+0.5)*2/layers-1;
    positions.push(-1,-1,t,1,-1,t,1,1,t,-1,1,t);
    indices.push(j,j+1,j+2,j,j+2,j+3);
  }
  return mesh(node,positions,indices,bit);
}

// Tiny octahedra in the same depth pass. Whole travel cycles over six
// seconds prevent a jump when the preparation continues into the next SR.
const drift=`{
  float seed=uv.x;
  float n=fract(seed*17.82);
  float span=2.0+floor(3.0*fract(seed*5.91));
  float u=fract(material.phase*span+uv.y);
  float whorl=seed+6.6*u;
  float side=2.0*step(0.5,fract(9.68*seed))-1.0;
  float distanceToCore=(1.0-0.83*u)*(0.16+0.27*n);
  vec3 gather=vec3(cos(whorl)*distanceToCore,sin(whorl)*distanceToCore*0.77+0.05*cos(seed),0.13*sin(whorl+seed));
  float edge=side*(material.width*(0.6+n)+0.04*u+0.034*cos(whorl));
  vec3 firefly=vec3(edge,0.07*cos(seed)-0.115+u*(0.23+0.31*n),0.135*sin(seed));
  vec3 center=mix(firefly,gather,step(0.64,fract(4.32*seed)));
  float life=sin(u*3.14159265);
  float r=(0.0008+0.0019*n)*life;
  position=vec4(center+position.xyz*vec3(r,r*(1.3+2.7*n),r),1.0);
  uv=vec2(life*(0.63+0.35*cos(whorl*3.0)),n);
}`;
const ember=`{
  alpha=material.strength*vUV.x;
  albedo=vec3(3.9,0.13+0.79*vUV.y,0.014+0.17*vUV.y);
}`;
const spark={
  name:'ma01cEmbers',
  bindings:{material:{phase:'f32',strength:'f32',width:'f32'}},
  gl:{vertex:{beforeTransform:drift},fragment:{material:ember}},
  gpu:{vertex:{beforeTransform:wgsl(drift)},fragment:{material:wgsl(ember)}}
};

export function embers(node,count){
  const pos=[],uv=[],faces=[];
  for(let i=0;i<count;i++){
    const a=6*i;
    pos.push(0,1,0,0,-1,0,1,0,0,0,0,1,-1,0,0,0,0,-1);
    for(let k=0;k<6;k++)uv.push(i*2.39996323,(i*.376931)%1);
    for(let k=0;k<4;k++){
      const b=a+2+k,c=a+2+(k+1)%4;
      faces.push(a,c,b,a+1,b,c);
    }
  }
  const m=mesh(node,pos,faces,spark,uv);
  m.material.state.blendMode='add';
  return m;
}
