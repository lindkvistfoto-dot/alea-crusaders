// Luftväg. Follow a sheet of rising air from the dust at the ankles to
// the eye between the palms. Local Y is up. Nothing is pinned to the lens.
import {Container3D,FlatMaterial,Geometry3D,Mesh3D,PointLight} from '@pixi/3d';

const curve=(a,b,t)=>{
  const u=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return u*u*(3-2*u);
};

export function airState(seconds,[x,y,z]){
  const t=Math.max(0,seconds);
  return {clock:t%24,reach:curve(.12,2.1,t),gather:curve(1.12,2.68,t),wind:curve(.06,.68,t),x,y,z};
}

// Ribbons, droplets and clouds have different lifetimes, but the same
// velocity field. Each trace follows its head through the helix. The two
// ends fade before a particle recirculates. Whole cycles over 24 seconds.
const field=`{
  float k=uv.x;
  float n=fract(k*13.817);
  float q=fract(k*41.571);
  float b=fract(k*54.35);
  float tick=material.clock/24.0;
  float center=step(0.5,uv.y);
  float fleck=step(1.5,uv.y);
  float core=center-fleck;
  float angle=6.28318530718*(k*0.389+tick*(3.0+floor(3.0*b)));
  float tail=position.z;
  float u=fract(tick*(11.0+floor(6.0*n)+core*13.0)+q);
  float v=max(0.0,u-tail*(0.12+0.13*n+0.18*core));
  float rise=smoothstep(0.22,1.04,v);
  float lift=smoothstep(0.1,0.82,rise);
  float radius=0.28+0.17*n+(0.78+0.46*q)*(1.0-smoothstep(0.01,0.4,v));
  float theta=angle+v*8.6+rise*1.2+0.31*sin(angle*2.0+9.3*v);
  float height=0.024+0.025*b+0.052*v+rise*(1.12+0.52*b);
  float lean=smoothstep(0.53,1.0,rise);
  vec3 focus=vec3(material.x,material.y,material.z);
  vec3 trail=vec3(radius*cos(theta),height,(radius+0.06)*sin(theta));
  vec3 drift=mix(trail,focus+vec3(0.12*cos(theta),0.04*sin(theta*2.0),0.12*sin(theta)),lean*material.gather);
  float spin=angle+9.6*v+6.28318530718*tick*16.0;
  float breadth=0.077+0.093*b+0.014*sin(3.0*spin);
  float rho=breadth*(1.0+0.27*cos(6.28318530718*v));
  float slope=(n-0.5)*1.44;
  float across=rho*cos(spin);
  float depth=rho*sin(spin);
  float altitude=(v-0.52)*(0.13+0.15*q);
  vec3 spiral=focus+vec3(across*cos(slope)-altitude*sin(slope),altitude*cos(slope)+across*sin(slope),depth);
  vec3 at=mix(drift,spiral,core);
  vec3 east=vec3(uViewMatrix[0][0],uViewMatrix[1][0],uViewMatrix[2][0]);
  vec3 north=vec3(uViewMatrix[0][1],uViewMatrix[1][1],uViewMatrix[2][1]);
  vec3 right=vec3(dot(east,modelMatrix[0].xyz),dot(east,modelMatrix[1].xyz),dot(east,modelMatrix[2].xyz));
  vec3 up=vec3(dot(north,modelMatrix[0].xyz),dot(north,modelMatrix[1].xyz),dot(north,modelMatrix[2].xyz));
  float onset=1.0-smoothstep(material.reach,material.reach+0.24,v);
  float energy=mix(onset*material.wind,material.gather,core)*sin(3.14159265*u)*smoothstep(0.0,0.09,v);
  float fade=(1.0-tail)*energy;
  vec3 local=position.xyz;
  RENDER
  uv=local.xy;
}`;

// Both UV components span -1..1 on camera-facing clouds. Swirl the fine
// density inside the soft envelope so the fog stays porous in close-up.
const fog=`
  float size=(0.125+0.17*q)*(1.0-0.6*core);
  float flatten=0.26+0.59*lift+0.44*core;
  position=vec4(at+size*(local.x*right+local.y*up*flatten),1.0);
  vWind=vec3(fade*(0.44+0.56*n),theta,core);`;
const vapor=`{
  vec2 p=vUV;
  float a=vWind.y;
  float e=max(0.0,1.0-dot(p,p));
  float d=0.8*sin(4.0*p.x+a)+0.4*sin(7.0*p.y-a);
  float m=0.5+0.25*sin(8.0*p.y+2.3*d+a)+0.16*cos(7.0*p.x-3.1*d)+0.09*sin(17.0*p.x-12.0*p.y+5.0*d);
  alpha=vWind.x*e*e*(0.063+0.21*m);
  albedo=mix(vec3(0.43,0.77,0.91),vec3(0.81,1.34,1.57),vWind.z);
}`;
const line=`
  float size=mix(0.0028+0.0058*q,0.0028+0.0027*q,core);
  float side=mix(theta,spin,core);
  vec3 offset=mix((right*cos(side)+up*sin(side))*local.x*(0.16+0.84*fade),right*local.x+up*local.y,fleck);
  position=vec4(at+offset*size,1.0);
  vWind=vec3(fade*(0.39+0.61*n),fleck,core);`;
const streak=`{
  float edge=max(0.0,1.0-dot(vUV,vUV));
  alpha=edge*edge*vWind.x*(0.51+0.38*vWind.y+0.39*vWind.z);
  albedo=mix(vec3(0.50,0.92,1.24),vec3(1.54,2.15,2.52),max(vWind.y,vWind.z));
}`;

function gpu(src){
  return src.replace(/\b(?:vec[234]|float) (\w+)=/g,'let $1=')
    .replace(/\bvec([234])\(/g,'vec$1f(')
    .replace(/\buViewMatrix\b/g,'camera.uViewMatrix')
    .replace(/\bvWind=/g,'output.vWind=').replace(/\bvWind\./g,'input.vWind.')
    .replace(/\bvUV\b/g,'input.vUV');
}
function mesh(root,mist,full){
  const pos=[],uv=[],faces=[];
  function strand(i,kind,steps){
    const base=pos.length/3,seed=(i+1)*2.39996323;
    for(let j=0;j<=steps;j++){
      const a=base+j*2,t=j/steps;
      const y=steps===1?t*2-1:0,z=steps===1?0:t;
      pos.push(-1,y,z,1,y,z);
      uv.push(seed,kind,seed,kind);
      if(j<steps)faces.push(a,a+1,a+2,a+2,a+1,a+3);
    }
  }
  for(let i=0;i<(full?300:222);i++){
    if(mist)strand(i,i%5===0?1:0,1);
    else if(i%3===0)strand(i,i%9===0?1:0,full?42:32);
    else strand(i,2,1);
  }
  const code=field.replace('RENDER',mist?fog:line),shade=mist?vapor:streak;
  const bit={
    name:mist?'airMist149':'airTrail149',
    bindings:{material:{clock:'f32',reach:'f32',wind:'f32',gather:'f32',x:'f32',y:'f32',z:'f32'}},
    interStage:{vWind:'vec3<f32>'},
    gl:{vertex:{beforeTransform:code},fragment:{material:shade}},
    gpu:{vertex:{beforeTransform:gpu(code)},fragment:{material:gpu(shade)}}
  };
  const geometry=new Geometry3D({positions:new Float32Array(pos),indices:new Uint16Array(faces),
    uvs:new Float32Array(uv),interleave:false});
  const material=new FlatMaterial({extraBits:[bit],alphaMode:'blend',doubleSided:true});
  if(!mist)material.state.blendMode='add';
  const traces=root.addChild(new Mesh3D({geometry,material,castShadow:false,receiveShadow:false}));
  traces.label=bit.name;
  return material.data;
}

export function summonAir(node,profile){
  const root=node.addChild(new Container3D());
  root.label='Luftväg';
  const mist=mesh(root,true,!!profile.shadows),lines=mesh(root,false,!!profile.shadows);
  const lamp=root.addChild(new PointLight({color:0x9fe5ff,range:.85,radius:.12,intensity:0}));
  return state=>{
    root.visible=!!state;
    if(!state){lamp.intensity=0;return;}
    Object.assign(mist,state);
    Object.assign(lines,state);
    lamp.position.set(state.x,state.y,state.z);
    lamp.intensity=(.19+.023*Math.sin(state.clock*Math.PI*2))*state.gather;
  };
}
