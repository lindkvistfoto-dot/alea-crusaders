// Look up exact original Blender 66 • Reflex window radiance by world-space
// reflection, including its uneven edge, two panes and original noise.
// Pass a reflected UNIT vector (camera ray TOWARDS surface reflected about
// shading normal), default coordinates Pixi = (Blender.x, Blender.z, -Blender.y).
// Sample glintMap as linear unorm with bilinear filtering. The output glintRGB
// is a linear additive camera-ray radiance to combine before the AgX pass.
export function glintShader(wgsl=false, reflected='reflect(-viewDir, normal)', blenderCoords=false){
 const v=blenderCoords?'glintR':'vec3(glintR.x,-glintR.z,glintR.y)'
 const src=`
  vec3 glintR=normalize(${reflected});
  vec3 glintB=${v};
  vec2 glintXY=vec2(dot(glintB,vec3(0.97427237,-0.22537385,0.0)),-dot(glintB,vec3(0.11219528,0.48501086,0.86728120)));
  float glintZ=dot(glintB,vec3(-0.19546250,-0.84496808,0.49781856));
  vec2 glintUV=clamp(vec2(0.5)+0.8*glintXY,vec2(0.002),vec2(0.998));
  float glintPower=2.0*sampleGlintMap(glintUV).r*step(0.0,glintZ);
  vec3 glintRGB=vec3(0.589,0.776,1.0)*glintPower;
 `
 return wgsl?src.replace(/\b(vec[234]|float) (\w+)=/g,'let $2=').replace(/vec([234])\(/g,'vec$1<f32>('):src
}
