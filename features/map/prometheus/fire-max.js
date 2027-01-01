import {FlatMaterial,Geometry3D,Mesh3D} from '@pixi/3d';

// 126C. The source rig is Z up with +Y forward. Use the undeformed volume
// so both cameras see the same currents wrapping around the moving actor.
// Smooth value noise, no texture allocation or randomness per frame.
const noise=`
float fireNoise(vec3 p){
  vec3 cell=floor(p);
  vec3 f=fract(p);
  vec3 w=f*f*(vec3(3.0)-2.0*f);
  // Quantize the hash increments to multiples of 1/1024 for matching
  // corners on both sides of each cell, even after long sessions.
  vec3 tile=cell-floor(cell/1024.0)*1024.0;
  vec4 h=fract((vec4(dot(tile,vec3(105.0,389.0,639.0)))+vec4(0.0,105.0,389.0,494.0))/1024.0);
  vec4 k=fract(h+vec4(639.0/1024.0));
  vec4 v=mix(fract(h*(h+vec4(1.0))*79.97),fract(k*(k+vec4(1.0))*79.97),w.z);
  return mix(mix(v.x,v.y,w.x),mix(v.z,v.w,w.x),w.y)-0.5;
}
`;

// Only skip an octave once its antialias weight has fully dropped to
// zero. Derivatives stay outside this branch for both WebGPU and WebGL.
const band=`
float fireBand(vec3 p,float weight){
  if(weight<=0.0){return 0.0;}
  return fireNoise(p)*weight;
}
`;

// UV.x identifies the original surface. UV.y runs from root to tip of
// each lock. Low-contrast facial currents leave the brows and
// animated expressions legible next to the much hotter crown.
const skin=(max=false)=>`{
  vec3 p=vFireBind;
  float zone=vUV.x;
  float face=(1.0-smoothstep(0.07,0.12,abs(p.x)))*smoothstep(1.58,1.67,p.z)*(1.0-step(0.5,zone));
  float eye=1.0-step(0.5,abs(zone-1.0));
  float mouth=1.0-step(0.5,abs(zone-2.0));
  float crown=step(3.5,zone);
  float wick=step(4.5,zone);
  float under=1.0-smoothstep(0.32,1.31,p.z);
  float hand=(1.0-step(0.5,zone))*(1.0-smoothstep(0.87,1.12,p.z));
  float power=material.flamePower;
  float t=material.flameTime;
  float z=p.z-0.39*t;
  float spin=under*(p.z*3.1+0.29*sin(7.0*z));
  vec2 rot=vec2(cos(spin),sin(spin));
  vec3 q=vec3(dot(p.xy,rot),dot(p.yx,rot*vec2(1.0,-1.0)),z);
  float pixel=max(length(dFdx(p)),length(dFdy(p)));
  float broad=1.0-smoothstep(0.01,0.048,pixel);
  float detail=1.0-smoothstep(0.002,0.012,pixel);
  float micro=1.0-smoothstep(0.00055,0.004,pixel);
  float draft=fireNoise(q*vec3(7.0,8.0,3.8)+vec3(0.0,0.0,t*0.49));
  float eddy=fireNoise(q*vec3(9.0,6.0,5.5)+vec3(1.0,3.0,-0.62*t));
  vec3 path=q+vec3(draft,eddy,0.37*eddy)*0.064;
  float current=fireNoise(path*vec3(21.0,19.0,6.3));
  float curl=fireNoise(path*vec3(42.0,36.0,14.0)+vec3(eddy,current,-t*1.41));
  ${max?`float fine=fireBand(path*vec3(89.0,78.0,35.0)+vec3(curl,current,draft),detail);
  float ash=fireBand(path*vec3(212.0,174.0,90.0)+vec3(fine,curl,eddy),micro);`:
  `float fine=fireNoise(path*vec3(89.0,78.0,35.0)+vec3(curl,current,draft))*detail;
  float ash=fireNoise(path*vec3(212.0,174.0,90.0)+vec3(fine,curl,eddy))*micro;`}
  float stream=current+0.39*curl+0.15*fine+0.07*ash+0.27*eddy;
  float tongue=1.0-smoothstep(0.01,0.077+1.6*pixel,abs(stream-0.085));
  float thread=1.0-smoothstep(0.001,0.041,abs(curl+0.4*fine+0.18*ash));
  float convection=mix(0.09+0.3*draft,0.68*stream+0.38*tongue+0.18*thread*detail+0.12*fine+0.08*ash,broad);
  float along=sin(28.0*vUV.y-5.3*t+5.0*current);
  float edge=1.0-clamp(abs(dot(viewDir,normal)),0.0,1.0);
  float rim=edge*edge;
  float light=dot(normal,vec3(0.42,0.66,0.62));
  float shade=clamp(albedo.r,0.0,1.0);
  float hot=0.37+0.22*light+0.42*rim+convection+0.12*under+0.11*hand;
  float mane=0.14*crown+0.065*wick*along+0.12*step(5.5,zone);
  float eyes=length(vec2((abs(p.x)-0.034)*0.80,p.z-1.761));
  float halo=0.32*(1.0-smoothstep(0.002,0.027,eyes))*smoothstep(0.02,0.061,p.y);
  float portrait=0.25+0.23*light+0.21*rim+0.12*convection+halo+0.14*smoothstep(0.043,0.079,abs(p.x));
  float heat=mix(hot+mane,portrait,face)*(0.17+1.5*shade)+(0.17-0.16*face)*(power-1.0);
  vec3 ember=vec3(0.043,0.002,0.001)+vec3(0.42,0.019,0.001)*smoothstep(0.08,0.49,heat);
  vec3 red=ember+vec3(0.86,0.108,0.004)*smoothstep(0.38,0.70,heat);
  vec3 gold=red+vec3(0.88,0.46,0.028)*smoothstep(0.61,0.95,heat);
  vec3 core=gold+vec3(1.25,1.07,0.41)*smoothstep(0.91,1.37,heat);
  emissive=mix(core*(1.0-0.94*mouth),vec3(4.7,2.4,0.86)*(0.85+shade),eye)*(0.44+0.56*power);
  ${max?portraitFire:''}
  albedo*=vec3(0.085,0.015,0.004);
  fresnelF0*=0.17;
}`;

// White-gold seams split as the mantle twists. The iris is evaluated
// on each eye's own bind surface, so it travels with the gaze and the
// existing morphs continue to close the eyelids over it.
const portraitFire=`
  if(zone>6.5){
    float seam=sin(12.0*vUV.y-5.3*t+5.0*current);
    float tongueHeat=0.11+0.75*shade+0.65*convection+0.063*seam-0.23*vUV.y;
    vec3 coal=vec3(0.32,0.008,0.001);
    vec3 lava=mix(coal,vec3(1.75,0.15,0.005),smoothstep(0.19,0.59,tongueHeat));
    vec3 bright=vec3(2.0,1.21,0.28)*smoothstep(0.48,1.02,tongueHeat);
    emissive=mix(emissive,(lava+bright)*power,smoothstep(0.04,0.45,vUV.y));
  }
  if(eye>0.5){
    vec2 iris=vec2(abs(p.x)-0.034,p.z-1.759);
    float ring=length(iris);
    float slit=length(iris*vec2(1.85,0.8));
    float pupil=(1.0-smoothstep(0.002,0.0038,slit))*detail;
    vec3 amber=mix(vec3(4.5,2.1,0.28),vec3(1.02,0.106,0.006),smoothstep(0.006,0.010,ring));
    emissive=mix(emissive,amber*(1.0-0.966*pupil)*power,detail);
  }
  if(face>0.0&&p.y>0.04){
    float xx=abs(p.x);
    float facet=abs(xx+abs(p.z-1.799)*0.46-0.0068);
    float rune=1.0-smoothstep(0.0007,0.0017+pixel,facet);
    float flare=abs(xx-(0.046+0.008*sin((p.z-1.728)*68.0)));
    float taper=smoothstep(1.7,1.735,p.z)*(1.0-smoothstep(1.746,1.753,p.z));
    float streak=(1.0-smoothstep(0.0004,0.003+pixel,flare))*taper;
    emissive+=vec3(2.1,0.62,0.08)*detail*(rune+streak)*(0.94+0.24*stream)*power;
  }
`;

// World-up flicker after skinning, anchored to the rail roots. Multiply
// the whole displacement by the summon envelope, including the last tip.
const flutter=`{
  if(uv.x>6.5){
    float tip=uv.y*uv.y*material.flameLife;
    float phase=uv.y*8.0-6.1*material.flameTime+dot(aPosition.xyz,vec3(17.0,9.0,7.0));
    position+=vec4(0.022*sin(phase),0.018*cos(phase*0.71),0.013*cos(phase),0.0)*tip;
  }
}`;

// Both renderers use the same immutable expressions and unconditional
// derivatives. This is the restricted GLSL subset used by pixi-surfaces.
function wgsl(code){
  return code.replace('float fireNoise(vec3 p)','fn fireNoise(p:vec3f) -> f32')
    .replace('float fireBand(vec3 p,float weight)','fn fireBand(p:vec3f,weight:f32) -> f32')
    .replace(/\b(?:vec[234]|float) (\w+)=/g,'let $1=')
    .replace(/\bvec([234])\(/g,'vec$1f(')
    .replace(/dFdx/g,'dpdx').replace(/dFdy/g,'dpdy')
    .replace(/\buCameraPosition\b/g,'camera.uCameraPosition')
    .replace(/\b(vFireBind|vUV|vPosition|aPosition)\b/g,'input.$1');
}

export const fireSkin={
  name:'prometheusFire126',
  interStage:{vFireBind:'vec3<f32>'},
  bindings:{material:{flameTime:'f32',flamePower:'f32'}},
  gl:{header:noise,vertex:{end:'vFireBind=aPosition.xyz;'},fragment:{material:skin()}},
  gpu:{header:wgsl(noise),vertex:{end:'output.vFireBind=input.aPosition.xyz;'},fragment:{material:wgsl(skin())}}
};

export const elementSkin={
  name:'prometheusElement163',
  interStage:fireSkin.interStage,
  bindings:{material:{...fireSkin.bindings.material,flameLife:'f32'}},
  gl:{header:noise+band,vertex:{...fireSkin.gl.vertex,beforeTransform:flutter},fragment:{material:skin(true)}},
  gpu:{header:wgsl(noise+band),vertex:{...fireSkin.gpu.vertex,beforeTransform:wgsl(flutter)},fragment:{material:wgsl(skin(true))}}
};

export function fireZone(name,eye){
  if(name==='Form')return 0;
  if(eye)return 1;
  if(name==='Mouth')return 2;
  if(name==='Crown')return 4;
  if(name.startsWith('lock'))return 5;
  return name.endsWith('.line')?6:3;
}

// A single additive mesh of tapered, depth-tested tubes. Skinning first
// anchors each ring to its parent, then buoyancy acts along the board's
// vertical axis even when an arm turns over. Scale with the summon/dissolve
// envelope so wisps cannot hang in the air after the body is gone.
const rise=`{
  float u=uv.x;
  vec3 root=aPosition.xyz;
  float seed=dot(root,vec3(83.7,51.9,67.1));
  float t=material.flameTime;
  float phase=seed-t*(5.2+1.6*sin(seed*4.85));
  float flicker=0.74+0.22*sin(phase)+0.13*sin(1.7*phase);
  float lower=1.0-smoothstep(0.82,1.48,root.z);
  float span=(0.16+0.13*lower+0.065*sin(seed*3.379))*material.flameLife*material.flamePower;
  float height=span*flicker*(u-0.09);
  float wave=phase+u*(8.4+1.93*sin(seed));
  vec2 sway=vec2(0.14*sin(wave)+0.055*cos(wave*1.72),0.14*cos(wave*0.83)+0.057*sin(wave*2.15));
  vec2 radial=position.xz/max(length(position.xz),0.0001);
  vec2 drift=sway+radial*(0.37-0.44*u)+vec2(radial.y,-radial.x)*0.43*lower;
  float width=span*(0.109+0.035*sin(wave*1.34))*(1.0-u)*(0.81+0.26*sin(seed));
  normal=vec3(cos(uv.y),0.19,sin(uv.y));
  uv=vec2(u,wave);
  position+=vec4(height*drift.x,height,height*drift.y,0.0)+vec4(normal*width,0.0);
}`;
const glow=`{
  float u=vUV.x;
  float depth=abs(dot(normal,normalize(uCameraPosition.xyz-vPosition)));
  float band=depth*depth;
  float pulse=0.76+0.24*sin(2.7*vUV.y+9.0*band);
  float tip=(1.0-smoothstep(0.09,0.93,u))*pulse;
  albedo=vec3(1.69,0.025+tip*tip*0.44,0.003+tip*0.024)*material.flamePower;
  alpha=0.48*band*tip*smoothstep(0.0,0.092,u);
}`;
const wispBit={
  name:'prometheusWisp126',
  bindings:{material:{flameTime:'f32',flamePower:'f32',flameLife:'f32'}},
  gl:{vertex:{beforeTransform:rise},fragment:{material:glow}},
  gpu:{vertex:{beforeTransform:wgsl(rise)},fragment:{material:wgsl(glow)}}
};

// Both cameras, the casting pose and subsequent summons reuse the same
// immutable bind data. Search the arm surfaces only on the first load.
const anchors=new WeakMap();
function findAnchors(V,spec){
  // Use the outermost vertex on selected rings of each authored arc and
  // the top edge of each lock, never the deforming facial surface.
  const roots=[],upper=[];
  for(const [name,start,count] of spec.ranges){
    const arc=name.startsWith('Arc.'),lock=name.startsWith('lock');
    if(name==='Form'){
      // Along the outer arm, wrist and fingers. Use the actual skin
      // coordinates instead of a fixed joint offset at the hand.
      for(const side of [-1,1]){
        for(const z of [0.83,0.88,0.96,1.06,1.24,1.43,1.51]){
          let vertex=-1,best=0;
          for(let j=start*17;j<(start+count)*17;j+=17){
            const score=side*V[j]-8*Math.abs(V[j+2]-z);
            if(score>best){best=score;vertex=j;}
          }
          if(vertex>=0){roots.push(vertex);upper.push(vertex);}
        }
      }
    }
    if(!arc&&!lock)continue;
    const sides=arc?13:18;
    for(let ring=arc?2:6;ring<count/sides;ring+=arc?10:12){
      let vertex=start+ring*sides,best=-Infinity;
      for(let k=0;k<sides;k++){
        const i=start+ring*sides+k,j=17*i;
        const score=arc?V[j]**2+V[j+1]**2:V[j+2];
        if(score>best){best=score;vertex=i;}
      }
      roots.push(17*vertex);
      if(lock)upper.push(17*vertex);
    }
  }
  const result={roots,upper};
  anchors.set(V,result);
  return result;
}

function wispData({V,spec},{elementMax,conjuring,board}){
  const found=anchors.get(V)??findAnchors(V,spec);
  // Ground-arc accents have no supporting body in the hand. Keep every
  // upper anchor and all its rings, including throughout a failed spell.
  const roots=conjuring?found.upper:found.roots;
  // The wisps are translucent accents around the solid flame silhouettes.
  // Keep their entire length, with fewer subdivisions in the map view.
  const rings=!elementMax?22:board?14:18,sides=elementMax&&board?6:8;
  const n=rings*sides*roots.length;
  const positions=new Float32Array(n*3),uvs=new Float32Array(n*2);
  const joints=new Uint8Array(n*4),weights=new Float32Array(n*4);
  const indices=new Uint16Array((rings-1)*sides*6*roots.length);
  let i=0,k=0;
  for(const root of roots){
    for(let u=0;u<rings;u++)for(let v=0;v<sides;v++,i++){
      for(let j=0;j<3;j++)positions[i*3+j]=V[root+j];
      for(let j=0;j<4;j++){
        joints[i*4+j]=V[root+9+j];
        weights[i*4+j]=V[root+13+j];
      }
      uvs[i*2]=u/(rings-1);uvs[i*2+1]=v*Math.PI*2/sides;
      if(u===0)continue;
      const next=v===sides-1?i-v:i+1;
      indices[k++]=i-sides;indices[k++]=i;indices[k++]=next;
      indices[k++]=i-sides;indices[k++]=next;indices[k++]=next-sides;
    }
  }
  return {positions,uvs,joints,weights,indices};
}

export function fireWisps(actor,rig,options={},packet={}){
  const variant=options.elementMax&&options.board?'boardWisps':'wisps';
  const data=packet[variant]??=wispData(rig,options);
  const geometry=new Geometry3D({...data,dynamic:true,interleave:false});
  const material=new FlatMaterial({extraBits:[wispBit],alphaMode:'blend',doubleSided:true});
  material.state.blendMode='add';
  return actor.node.addChild(new Mesh3D({geometry,material,skeleton:actor.skeleton,castShadow:false}));
}
