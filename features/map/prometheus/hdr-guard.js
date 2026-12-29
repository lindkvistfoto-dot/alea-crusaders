import {PostEffect} from '@pixi/3d';

// A single non-finite RGB value can contaminate all five levels of bloom
// on float targets. Fetch the exact source texel (linear filtering spreads
// NaNs even at zero weight). Test exponent bits before doing arithmetic.
// Only broken pixels sample neighbours. Retain the original coverage at
// silhouettes and stay inside the active image of Pixi's pooled texture.
export const hdrRead={
  gpu:`
fn finiteHDR(c:vec4f)->bool{
  return all((bitcast<vec4u>(c)&vec4u(0x7f800000u))!=vec4u(0x7f800000u));
}
fn safeColor(uv:vec2f)->vec4f{
  let stepUV=inputTexel();
  let p=vec2i(uv/stepUV);
  let c=textureLoad(uTexture,p,0);
  if(finiteHDR(c)){return c;}
  let hi=vec2i(round(vec2f(1.0)/stepUV))-vec2i(1);
  let offsets=array<vec2i,4>(vec2i(1,0),vec2i(-1,0),vec2i(0,1),vec2i(0,-1));
  var sum=vec4f(0.0);
  var count=0.0;
  for(var i=0;i<4;i++){
    let q=textureLoad(uTexture,clamp(p+offsets[i],vec2i(0),hi),0);
    if(finiteHDR(q)){sum+=q;count+=1.0;}
  }
  let mean=sum/max(count,1.0);
  let a=select(mean.a,c.a,finiteHDR(vec4f(c.a)));
  if(mean.a>0.0){return vec4f(clamp(mean.rgb*(a/mean.a),vec3f(0.0),vec3f(4096.0)),a);}
  return vec4f(vec3f(0.18*a),a);
}`,
  gl:`
bool finiteHDR(vec4 c){
  return all(notEqual(floatBitsToUint(c)&uvec4(0x7f800000u),uvec4(0x7f800000u)));
}
vec4 safeColor(vec2 uv){
  vec2 stepUV=inputTexel();
  ivec2 p=ivec2(uv/stepUV);
  vec4 c=texelFetch(uTexture,p,0);
  if(finiteHDR(c))return c;
  ivec2 hi=ivec2(round(1.0/stepUV))-ivec2(1);
  const ivec2 offsets[4]=ivec2[4](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1));
  vec4 sum=vec4(0.0);
  float count=0.0;
  for(int i=0;i<4;i++){
    vec4 q=texelFetch(uTexture,clamp(p+offsets[i],ivec2(0),hi),0);
    if(finiteHDR(q)){sum+=q;count+=1.0;}
  }
  vec4 mean=sum/max(count,1.0);
  float a=finiteHDR(vec4(c.a))?c.a:mean.a;
  if(mean.a>0.0)return vec4(clamp(mean.rgb*(a/mean.a),0.0,4096.0),a);
  return vec4(vec3(0.18*a),a);
}`
};

const fragment={
  gpu:hdrRead.gpu+'\nfn effect(uv:vec2f)->vec4f{return safeColor(uv);}',
  gl:hdrRead.gl+'\nvec4 effect(vec2 uv){return safeColor(uv);}'
};

export class HdrGuard extends PostEffect{
  constructor(){
    super();
    this.fragment=fragment;
  }
}

export const mobileHDR=()=>globalThis.matchMedia?.('(pointer: coarse)')?.matches===true;
