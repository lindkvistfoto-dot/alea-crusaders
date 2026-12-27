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

// The battle compositor applies Pixi 0.2 ACES once to the whole HDR image.
// Convert only this material's AgX target back to the corresponding linear
// input of that fit. Preserve bloom and allow the map and other actors to
// use their usual display transform.
export const battleLinear=`
 vec3 curve139=clamp(vec3(
  dot(finalColor,vec3(.6430382,.3111868,.0457755)),
  dot(finalColor,vec3(.0592687,.9314365,.0092949)),
  dot(finalColor,vec3(.0059619,.063929,.9301184))),vec3(0.),vec3(.996));
 vec3 a139=vec3(1.)-.983729*curve139;
 vec3 b139=.432951*curve139-vec3(.0245786);
 vec3 c139=.238081*curve139+vec3(.000090537);
 vec3 src139=.30*(b139+sqrt(b139*b139+4.*a139*c139))/a139;
 finalColor=max(vec3(.0),vec3(
  dot(src139,vec3(1.764741,-.6757777,-.0889633)),
  dot(src139,vec3(-.1470279,1.1602515,-.0132237)),
  dot(src139,vec3(-.0363368,-.1624364,1.1987733))));
`
