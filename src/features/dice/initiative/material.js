import {Material3D} from '@pixi/3d';

// The GLB is untextured. Keep the mineral and its flaws in the *object's*
// coordinates, but let reflections sweep across them as the stone turns.
const surface={
  interStage:{vStone118:'vec3<f32>',vEye118:'vec3<f32>',vCut118:'vec3<f32>'},
  vertex:{afterTransform:`
    vStone118 = position.xyz;
    vCut118 = normal;
    vEye118 = transpose(modelMatrix3) * (uCameraPosition - worldPosition.xyz);
  `},
  header:`
    float seed118(vec3 p) {
      p = fract(p * vec3(0.1031,0.11369,0.13787));
      p += dot(p,p.yzx+19.19);
      return fract((p.x+p.y)*p.z);
    }
    float grain118(vec3 p) {
      vec3 cell=floor(p);
      vec3 f=fract(p);
      f=f*f*(3.0-2.0*f);
      vec3 i=vec3(1.,0.,0.);
      vec3 j=i.yxz, k=i.yzx;
      vec4 a=vec4(seed118(cell),seed118(cell+i),seed118(cell+j),seed118(cell+j+i));
      vec4 b=vec4(seed118(cell+k),seed118(cell+i+k),seed118(cell+j+k),seed118(cell+j+i+k));
      vec4 z=mix(a,b,f.z);
      return mix(mix(z.x,z.y,f.x),mix(z.z,z.w,f.x),f.y);
    }

    // Broad silk, a cool vertical strip and the small warm kicker reflected
    // in the hand-polished surface. No environment capture or scene copy.
    vec3 studio118(vec3 r) {
      float silk=smoothstep(.72,.99,dot(r,normalize(vec3(-.72,.92,.6))));
      float strip=smoothstep(.86,.99,dot(normalize(r.xz),normalize(vec2(.95,.12))))
                  * (1.-smoothstep(.42,.8,abs(r.y)));
      float spot=smoothstep(.88,.996,dot(r,normalize(vec3(.32,.44,-.92))));
      return vec3(1.,.98,.88)*silk*1.4 + vec3(.6,.9,1.)*strip*1.35 + vec3(1.,.79,.44)*spot*2.;
    }
  `
};

// Specialise the same mineral shader for each stone. Only these fixed
// constants are emitted in GLSL, never values from the page URL.
const gems={
  emerald:{
    base:0x03794c,groove:0x091c16,ior:1.58,
    core:'.001,.012,.009',body:'.003,.146,.069',vein:'.010,.086,.041',
    fleck:'.42,.47,.21',field:'2.4,6.1,3.8'
  },
  sapphire:{
    base:0x124bb5,groove:0x070e24,ior:1.76,
    core:'.001,.004,.027',body:'.004,.067,.354',vein:'.021,.112,.25',
    fleck:'.42,.65,.90',field:'2.1,7.2,3.4'
  },
  ruby:{
    base:0xab102c,groove:0x230710,ior:1.76,
    core:'.023,.0007,.003',body:'.348,.004,.022',vein:'.23,.019,.027',
    fleck:'.92,.48,.21',field:'3.1,5.3,4.2'
  }
};

const crystalBit=(stone,{ior,field,core,body,vein,fleck})=>({
  name:stone+'Crystal118',
  interStage:surface.interStage,
  gl:{vertex:surface.vertex,fragment:{header:surface.header,material:`
    // Two internal layers move at different depths according to Snell's law.
    // Opaque PBR output keeps the back-face numbers from showing through.
    vec3 ray118=refract(-normalize(vEye118),normalize(vCut118),1./${ior});
    vec3 p118=vStone118 + .082*ray118;
    vec3 q118=vStone118 + .38*ray118;
    float deep118=grain118(q118*3.9);
    vec3 field118=vec3(dot(p118,vec3(1.,.7,-.02)),dot(p118,vec3(-.5,.9,.42)),p118.z);
    field118*=vec3(${field});
    float warp118=grain118(field118*1.73)+.35*grain118(field118*4.3);
    float cloud118=grain118(field118+warp118*.88);
    float dust118=grain118(p118*115.);
    float fissure118=abs(cloud118-.52+.075*(dust118-.5));
    float vein118=1.-smoothstep(.003,.026,fissure118);
    float haze118=1.-smoothstep(.005,.15,fissure118);
    float garden118=smoothstep(.29,.83,deep118*.49+cloud118*.38+warp118*.13);
    vec3 jade118=mix(vec3(${core}),vec3(${body}),garden118);
    float fiber118=grain118(field118*vec3(5.,14.,7.)+warp118*.8);
    jade118*=.71+.36*fiber118+.21*dust118;
    jade118+=vec3(${vein})*(vein118+.58*haze118)*fiber118;
    jade118+=vec3(${fleck})*smoothstep(.84,.98,dust118)*haze118;
    albedo=jade118;
    // Edge illumination inside the gem, stronger through the shorter paths.
    float rim118=pow(1.-clamp(dot(viewDir,normal),0.,1.),3.);
    vec3 reflected118=reflect(-viewDir,normal);
    emissive+=jade118*(.09+deep118*.46+rim118*.95);
    emissive+=studio118(reflected118)*(.034+rim118*.21);
    roughness=.205+.035*dust118;
  `}}
});
// Gold lies .006 below each face. Default to the T20's inlay depth.
export const goldSurfaceDepth=.7981;
function goldBit(depth=goldSurfaceDepth){
  if(!Number.isFinite(depth)||depth<=0||depth>=1)throw new RangeError('Invalid inlay depth');
  // On the T10, some sloping cuts come within .00032 of the flat inlay
  // after normal packing. Its flat tops stay within .00005.
  return satinInlay(depth,depth===goldSurfaceDepth?'.001,.007':'.0001,.0002');
}
const satinInlay=(goldSurfaceDepth,band)=>({
  name:'satinInlay118_'+Math.round(goldSurfaceDepth*1e8),
  interStage:{vStone118:'vec3<f32>',vInlay118:'vec4<f32>'},
  gl:{vertex:{afterTransform:`
    // Keep patina on the bevels and in the recessed tips of the engraving.
    vStone118=position.xyz;
    float depth118=dot(position.xyz,normal);
    vec3 crown118=position.xyz-normal*depth118;
    float faceMask118=1.-smoothstep(${band},abs(depth118-${goldSurfaceDepth}));
    // Use the same crown for a full-size portrait and a tiny ranked die.
    vec3 crownWorld118=(modelMatrix3*crown118)/max(length(modelMatrix3[0]),.0001);
    vInlay118=vec4(crownWorld118,faceMask118);
  `},fragment:{header:surface.header,material:`
    // Filter the small grains out as their projected size falls below a
    // pixel. Their locations are fixed in the metal, even during a roll.
    float pixel118=length(fwidth(vStone118));
    float detail118=1.-smoothstep(.38,1.12,pixel118*120.);
    float brush118=mix(.5,grain118(vStone118*120.),detail118);
    float patina118=mix(.5,grain118(vStone118*21.),1.-smoothstep(.38,1.12,pixel118*21.));
    float forge118=mix(.5,grain118(vStone118*57.),1.-smoothstep(.38,1.12,pixel118*57.));
    float face118=vInlay118.w;
    float wear118=smoothstep(.22,.62,.75*patina118+.25*forge118);
    albedo*=mix(vec3(.55,.38,.22),vec3(1.,1.02,1.12),wear118);
    albedo*=mix(vec3(.45,.32,.21),vec3(1.),face118)*(.76+.46*brush118);
    roughness+=.085*(1.-wear118)+.09*(brush118-.5);
    fresnelF0=mix(vec3(.04),albedo,metallic);

    // A very shallow crown rolls the soft studio reflections across a digit.
    normal=normalize(normal+vInlay118.xyz*face118*(.51+.12*(forge118-.5)));
    specularNormal=normal;
    vec3 ray118=reflect(-viewDir,normal);
    float x118=dot(ray118,normalize(vec3(.84,.55,.09)));
    float y118=dot(ray118,normalize(vec3(-.44,.78,.26)));
    float band118=1.-smoothstep(.012,.29,abs(x118-.355));
    float bounce118=1.-smoothstep(.022,.23,abs(y118+.285));
    float wall118=1.-smoothstep(.07,.43,abs(x118+.54));
    vec3 silk118=.37*studio118(ray118)+.68*band118+.42*bounce118+.5*wall118;
    emissive+=albedo*(.09+silk118);

    // Only scattered flecks catch the narrow reflections. No time-based
    // noise or screen-space sparkle when the die comes to rest.
    float fleck118=smoothstep(.708,.918,brush118)*face118;
    float tilt118=(forge118-.5)*1.62;
    float flash118=1.-smoothstep(.015,.23,min(abs(x118-.31+tilt118),abs(y118+.32-tilt118)));
    emissive+=vec3(1.,.73,.34)*fleck118*(.13+2.6*flash118);
  `,lighting:`
    // Soften the broad highlight from the key light without dimming the
    // individual flecks or shifting the hue of the reflected light.
    float peak118=max(max(directLight.r,directLight.g),directLight.b);
    finalColor=ambient*occlusion+directLight/(1.+.87*peak118)+emissive;
  `}}
});

export function jewelMaterial(name,depth,stone='emerald'){
  if(!Object.hasOwn(gems,stone))throw new RangeError('Unknown gemstone');
  const gem=gems[stone];
  if(name.startsWith('Gold'))return new Material3D({
    baseColor:0xffc35d,roughness:.39,metallic:.915,extraBits:[goldBit(depth)]
  });
  if(name.startsWith('Groove'))return new Material3D({baseColor:gem.groove,roughness:.57,metallic:0});
  return new Material3D({baseColor:gem.base,roughness:.23,metallic:0,ior:gem.ior,extraBits:[crystalBit(stone,gem)]});
}
