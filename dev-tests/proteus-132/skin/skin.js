// Attach skin.png as a non-color RGBA8-unorm texture with linear interpolation.
// P0, N0 and C0: position and normal in Pixi world, linear vertex pigment.
// skinRGB is the result. The original vertex color remains in undercuts.
export function skinChart(wgsl=false,outer=false){
 const chart=`
 vec2 radialSkin=normalize(P0.xz+vec2(0.,0.000001));
 vec2 skinUV=vec2(0.5+${wgsl?'atan2':'atan'}(radialSkin.x,radialSkin.y)/6.4,0.375-0.25*P0.y);
 vec3 rootSkin=sampleSkinMap(skinUV).rgb;
 vec3 atlasSkin=rootSkin*rootSkin;
 float outerSkin=smoothstep(.25,.62,dot(N0.xz,radialSkin));
 float frontSkin=smoothstep(.1,.45,radialSkin.y);
 float neckSkin=smoothstep(-2.28,-2.05,P0.y)*(1.-smoothstep(-1.04,-.96,P0.y));
 float weightSkin=outerSkin*frontSkin*${outer?'mix(1.-smoothstep(.050,.120,length(atlasSkin-C0)),1.,neckSkin)':'neckSkin'};
 vec3 skinRGB=mix(C0,atlasSkin,weightSkin);
 `
 return wgsl?chart.replace(/\b(vec[234]|float) (\w+)=/g,'let $2=').replace(/vec([234])\(/g,'vec$1<f32>('):chart
}
