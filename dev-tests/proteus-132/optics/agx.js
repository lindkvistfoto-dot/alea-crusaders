// Display transform sampled in Blender 4.3.2. Input is scene-linear Rec.709,
// unexposed. Output is encoded sRGB. Load agx.png as ordinary rgba8unorm,
// linear filtering and no mipmaps. For @pixi/3d set toneMapping:'none',
// sampler 'agxMap' and use agxGL/agxGPU as the final fragment end hook.
// Set linearize=false for direct output into the browser's rgba8 framebuffer.
function shader(gpu,linearize=true){
 const s=`
  vec3 agxP=clamp(log2(vec3(1.0)+256.0*max(finalColor,vec3(0.0)))*4.5,vec3(0.0),vec3(63.0));
  float agxZ=floor(agxP.z);
  float agxNext=min(63.0,agxZ+1.0);
  vec2 agxA=vec2(8.0*fract(0.125*agxZ),floor(0.125*agxZ));
  vec2 agxB=vec2(8.0*fract(0.125*agxNext),floor(0.125*agxNext));
  vec2 agxUV=(agxP.xy+vec2(0.5))/512.0;
  vec3 agxLo=sampleAgxMap(agxUV+agxA*0.125).rgb;
  vec3 agxHi=sampleAgxMap(agxUV+agxB*0.125).rgb;
  vec3 agxSRGB=mix(agxLo,agxHi,fract(agxP.z));
  finalColor=${linearize?'pow(agxSRGB,vec3(2.2))':'agxSRGB'};
 `
 return gpu?s.replace(/\b(vec[234]|float) (\w+)=/g,'let $2=').replace(/vec([234])\(/g,'vec$1<f32>('):s
}
export const agxGL=shader(false)
export const agxGPU=shader(true)
export {shader as agxShader}
