import {SPEED} from './life.js';

// Z up in the flame volume. Its board palette reflects X.
const zones={
  head:[13,0,.07,1.76],chest:[10,0,.08,1.45],abdomen:[6,0,.08,1.02],
  left_arm:[37,-.19,0,1.35],right_arm:[16,.19,0,1.35],
  left_leg:[3,-.07,0,.46],right_leg:[3,.07,0,.46]
};
export const flameZone=key=>Object.hasOwn(zones,key)?key:'chest';
export const flameAnchor=key=>zones[flameZone(key)];
const clamp=x=>Math.min(1,Math.max(0,x));
const ease=x=>clamp(x)**2*(3-2*clamp(x));

// A cut through the bind volume, including both faces. Keep the two
// lips moving apart while the core is visible through the slit.
const split=`
if(material.split166>0.0){
  float dx166=aPosition.x-material.cutX166;
  float dz166=aPosition.z-material.cutZ166+0.29*dx166;
  float local166=material.split166*(1.0-smoothstep(0.10,0.37,length(vec2(dx166,dz166))));
  position+=vec4(0.0,0.11*sign(dz166)*local166,0.0,0.0);
}`;
const slit=`
if(material.split166>0.0){
  float offset166=vCut166.x-material.cutX166;
  float line166=vCut166.y-material.cutZ166+0.29*offset166;
  float gap166=material.split166*0.055*(1.0-smoothstep(0.09,0.32,abs(offset166)));
  if(abs(line166)<gap166){discard;}
  emissive+=vec3(2.4,1.3,0.36)*material.split166*(1.0-smoothstep(0.0,0.04,abs(line166)-gap166))*(1.0-smoothstep(0.14,0.34,abs(offset166)));
}`;
const gpu=s=>s.replaceAll('float ','let ').replaceAll('vec2(','vec2f(').replaceAll('vec3(','vec3f(')
  .replaceAll('vec4(','vec4f(').replaceAll('aPosition','input.aPosition').replaceAll('vCut166','input.vCut166');
export const breachBit={
  name:'prometheusBreach166',interStage:{vCut166:'vec2<f32>'},
  bindings:{material:{split166:'f32',cutX166:'f32',cutZ166:'f32'}},
  gl:{vertex:{beforeTransform:split,end:'vCut166=aPosition.xz;'},fragment:{material:slit}},
  gpu:{vertex:{beforeTransform:gpu(split),end:'output.vCut166=input.aPosition.xz;'},fragment:{material:gpu(slit)}}
};

export function openFlame(form,plume,m,breach){
  const [,x,,z]=flameAnchor(breach?.zone);
  const t=breach?.t;
  const split=t>=0?breach.power*ease(t/.044)*ease((.49-t)/.37):0;
  for(const mesh of [form,plume]){
    const data=mesh.material.data;
    data.split166=split;data.cutX166=x;data.cutZ166=z;
  }
  if(!breach?.lethal||!(t>0))return 1;
  // The defeated token can take over at .48 rig seconds. Collapse
  // around a stationary ignition point before the terminal flare.
  const scale=1-.999*ease(t/.116);
  for(let i=0;i<m.length;i+=16){
    for(let k=0;k<15;k++)m[i+k]*=scale;
    m[i+13]+=(1-scale)*1.04;
  }
  return scale;
}

export function burst(p,screen,size,flash){
  const t=(p.t-p.beat)/SPEED,hit=p.contact;
  const {power,lethal}=p.impact;
  const end=lethal?.29:.52;
  if(!hit||!(t>=0&&t<end))return;
  const [u,v]=screen(hit.x,hit.y,hit.z);
  const delay=lethal?.091:.028,dt=t-delay,life=clamp(dt/(end-delay));
  const strength=power*(lethal?1.55:1),radius=strength*size;
  const heat=ease(dt/.055)*ease((1-life)*1.4);
  const span=radius*(.37+1.6*ease(life*3));
  flash.put(u,v,span,span,0xff530b,heat*.93);
  flash.put(u,v,radius*.98,radius*.98,0xfff8ba,Math.max(1-t/.044,heat*(1-life)**4));
  if(dt<=0)return;
  const reach=strength*(p.scale||1)*(1-(1-life)**3);
  const c=Math.cos(p.angle),s=Math.sin(p.angle);
  for(let i=0;i<(lethal?42:25);i++){
    const a=2.39996*i,r=reach*(.32+.52*(i%7)/6);
    const across=Math.sin(a)*r,forward=(lethal?Math.cos(3*a):-.64+.4*Math.cos(3*a))*r;
    const [x,y]=screen(hit.x+c*across+s*forward,hit.y+Math.cos(a)*r+dt*(1.2-2*dt),
      hit.z-s*across+c*forward);
    const hot=i%3===0;
    flash.put(x,y,radius*(hot?.21:.12),radius*(hot?.11:.036),hot?0xff7011:0xffdf75,
      (1-life)**1.4,Math.atan2(y-v,x-u));
  }
}
