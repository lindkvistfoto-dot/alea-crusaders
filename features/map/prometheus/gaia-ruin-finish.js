// Sample the unscaled masonry, so lowering a wall or panning the board
// never moves its lichen. Vertex colours already carry mortar and contact
// shading. Keep them in linear light and leave illumination to the scene.
const grain=`
float gaiaStoneNoise(vec3 p){
  vec3 cell=floor(p);
  vec3 t=fract(p);
  vec3 w=t*t*(vec3(3.0)-2.0*t);
  vec4 a=fract(vec4(dot(cell,vec3(0.1031,0.2719,0.4177)))+vec4(0.0,0.1031,0.2719,0.3750));
  vec4 b=fract(a+vec4(0.4177));
  vec4 h=mix(fract(a*(a+vec4(1.0))*79.71),fract(b*(b+vec4(1.0))*79.71),w.z);
  return mix(mix(h.x,h.y,w.x),mix(h.z,h.w,w.x),w.y)-0.5;
}
`;

const surface=`{
  vec3 p=vGaiaStone;
  float pixel=max(length(dFdx(p)),length(dFdy(p)));
  vec3 q=p+material.ruinPhase*vec3(6.7,1.3,4.9);
  float patchiness=gaiaStoneNoise(q*4.6)*(1.0-smoothstep(0.055,0.20,pixel));
  float grit=gaiaStoneNoise(q.zxy*23.0)*(1.0-smoothstep(0.012,0.043,pixel));
  float sand=gaiaStoneNoise(q.yzx*87.0)*(1.0-smoothstep(0.003,0.011,pixel));
  float chip=gaiaStoneNoise(q*285.0)*(1.0-smoothstep(0.0008,0.0035,pixel));
  float wet=1.0-smoothstep(0.01,0.49,p.y+patchiness*0.32);
  float up=max(normal.y,0.0);
  float colony=patchiness+0.57*grit+0.31*sand+0.12*chip+0.10*up+0.07*wet;
  float moss=smoothstep(0.22,0.43,colony);
  float lichen=smoothstep(0.34,0.51,colony)*smoothstep(-0.02,0.29,sand+0.65*chip);
  float stone=1.0-smoothstep(0.0,0.035,albedo.g-albedo.r);
  float pits=smoothstep(0.17,0.48,sand-0.72*chip);
  float weather=0.98+0.38*patchiness+0.55*grit+0.47*sand+0.48*chip-0.33*pits-0.19*wet;
  vec3 tint=mix(vec3(1.0),vec3(0.42,0.70,0.31),moss*stone);
  albedo*=mix(1.0,max(0.32,weather),0.38+0.62*stone)*mix(tint,vec3(1.21,1.47,0.87),lichen*stone);
  normal=normalize(normal+0.17*vec3(grit+sand,chip-sand,sand-0.62*grit+chip));
  specularNormal=normal;
  roughness=clamp(roughness+0.12*grit+0.07*moss-0.15*wet,0.61,0.99);
  fresnelF0*=0.66+0.25*wet;
}`;

// Keep the two backends on the same sampling arithmetic. All derivatives
// are evaluated outside any conditional code, including at grazing angles.
function wgsl(code){
  return code.replace('float gaiaStoneNoise(vec3 p)','fn gaiaStoneNoise(p:vec3f) -> f32')
    .replace(/\b(?:vec[34]|float) (\w+)=/g,'let $1=')
    .replace(/\bvec([34])\(/g,'vec$1f(')
    .replace(/dFdx/g,'dpdx').replace(/dFdy/g,'dpdy')
    .replace('=vGaiaStone;','=input.vGaiaStone;');
}

export const ruinStone={
  name:'gaiaRuinStone140',
  bindings:{material:{ruinPhase:'f32'}},
  interStage:{vGaiaStone:'vec3<f32>'},
  gl:{header:grain,vertex:{end:'vGaiaStone=aPosition.xyz;'},fragment:{material:surface}},
  gpu:{header:wgsl(grain),vertex:{end:'output.vGaiaStone=input.aPosition.xyz;'},fragment:{material:wgsl(surface)}}
};
