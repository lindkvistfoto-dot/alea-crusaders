import {PostEffect} from '@pixi/3d';
import {hdrRead} from './hdr-guard.js';

// Pixi 3D 0.2's SsaoEffect divides by view Z when projecting and reconstructing
// samples. An orthographic lens instead has linear depth and constant pixel
// size. In both backends the depth texture spans near (0) to far (1).
//
// Sample opposite horizons. Their signed sines cancel on a sloping plane,
// even at grazing angles. Positive curvature darkens creases, never a clear
// edge or an unrelated surface beyond the contact range. Round the offsets
// symmetrically because Pixi's sampleDepth fetches *whole* depth texels.
function kernel(pairs,guard=false){
  // Fixed axes and radii in world units. No per-pixel or time-dependent
  // rotation, history buffers, normal attachments or full-screen blur.
  const taps=Array.from({length:pairs},(_,i)=>{
    const theta=i*2.39996323;
    const radius=.009+.112*((i+.5)/pairs)**1.55;
    const x=(radius*Math.cos(theta)).toFixed(7),y=(radius*Math.sin(theta)).toFixed(7);
    return `horizon(uv,depth,stepUV,metres,vec2(${x},${y}))`;
  }).join('+\n    ');
  const gl=`
float horizon(vec2 uv,float depth,vec2 stepUV,vec2 metres,vec2 axis){
  vec2 cells=round(axis/metres);
  vec2 offsetUV=cells*stepUV;
  vec2 offsetM=cells*metres;
  vec2 edge=min(uv,vec2(1.0)-uv)-abs(offsetUV);
  vec2 samplesZ=vec2(sampleDepth(uv+offsetUV),sampleDepth(uv-offsetUV));
  vec2 dz=(vec2(depth)-samplesZ)*(uNearFar.y-uNearFar.x);
  vec2 elevation=dz/sqrt(dz*dz+vec2(dot(offsetM,offsetM)+0.000009));
  float gate=1.0-smoothstep(0.055,0.19,max(abs(dz.x),abs(dz.y)));
  float valid=step(0.0,min(edge.x,edge.y))*(1.0-step(1.0,max(samplesZ.x,samplesZ.y)));
  return valid*gate*max(0.0,elevation.x+elevation.y-0.065);
}
vec4 effect(vec2 uv){
  vec4 base=${guard?'safeColor':'sampleColor'}(uv);
  float depth=sampleDepth(uv);
  if(depth>=1.0||base.a<=0.0){return base;}
  vec2 stepUV=depthTexel();
  vec2 metres=2.0*stepUV/projectionScale();
  float bent=${taps};
  float shade=min(0.42,bent*(0.47/${pairs}.0));
  vec4 shaded=vec4(base.rgb*(1.0-shade),base.a);
  ${guard?'if(!finiteHDR(shaded)){return base;}':''}
  return shaded;
}`;
  // Both shader languages use the same arithmetic and sampling pattern.
  const gpu=gl
    .replace(/float horizon\(.*\)/,'fn horizon(uv:vec2<f32>,depth:f32,stepUV:vec2<f32>,metres:vec2<f32>,axis:vec2<f32>)->f32')
    .replace('vec4 effect(vec2 uv)','fn effect(uv:vec2<f32>)->vec4<f32>')
    .replace(/\b(?:vec[24]|float) (\w+)=/g,'let $1=')
    .replace(/\bvec([24])\(/g,'vec$1<f32>(')
    .replaceAll('uNearFar','camera.uNearFar');
  // The orthographic pass reads and writes at full resolution. Repair
  // invalid source texels before shading and keep the result safe for
  // bloom without writing an intermediate HDR image.
  return guard?{gl:hdrRead.gl+gl,gpu:hdrRead.gpu+gpu}:{gl,gpu};
}

// FullscreenPass caches shader variants by fragment identity across views.
const high=kernel(6),ultra=kernel(12);
const safeHigh=kernel(6,true),safeUltra=kernel(12,true);
export class OrthoOcclusion extends PostEffect{
  constructor(full,guard=false){
    super({enabled:false});
    this.fragment=guard?(full?safeUltra:safeHigh):(full?ultra:high);
  }
}
