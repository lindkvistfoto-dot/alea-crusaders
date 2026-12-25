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

const emeraldBit={
  name:'emeraldCrystal118',
  interStage:surface.interStage,
  gl:{vertex:surface.vertex,fragment:{header:surface.header,material:`
    // Two internal layers move at different depths according to Snell's law.
    // Opaque PBR output keeps the back-face numbers from showing through.
    vec3 ray118=refract(-normalize(vEye118),normalize(vCut118),1./1.58);
    vec3 p118=vStone118 + .082*ray118;
    vec3 q118=vStone118 + .38*ray118;
    float deep118=grain118(q118*3.9);
    vec3 field118=vec3(dot(p118,vec3(1.,.7,-.02)),dot(p118,vec3(-.5,.9,.42)),p118.z);
    field118*=vec3(2.4,6.1,3.8);
    float warp118=grain118(field118*1.73)+.35*grain118(field118*4.3);
    float cloud118=grain118(field118+warp118*.88);
    float dust118=grain118(p118*115.);
    float fissure118=abs(cloud118-.52+.075*(dust118-.5));
    float vein118=1.-smoothstep(.003,.026,fissure118);
    float haze118=1.-smoothstep(.005,.15,fissure118);
    float garden118=smoothstep(.29,.83,deep118*.49+cloud118*.38+warp118*.13);
    vec3 jade118=mix(vec3(.001,.012,.009),vec3(.003,.146,.069),garden118);
    float fiber118=grain118(field118*vec3(5.,14.,7.)+warp118*.8);
    jade118*=.71+.36*fiber118+.21*dust118;
    jade118+=vec3(.010,.086,.041)*(vein118+.58*haze118)*fiber118;
    jade118+=vec3(.42,.47,.21)*smoothstep(.84,.98,dust118)*haze118;
    albedo=jade118;
    // Edge illumination inside the gem, stronger through the shorter paths.
    float rim118=pow(1.-clamp(dot(viewDir,normal),0.,1.),3.);
    vec3 reflected118=reflect(-viewDir,normal);
    emissive+=jade118*(.09+deep118*.46+rim118*.95);
    emissive+=studio118(reflected118)*(.034+rim118*.21);
    roughness=.205+.035*dust118;
  `}}
};
const goldBit={
  name:'champagneInlay118',
  interStage:surface.interStage,
  gl:{vertex:surface.vertex,fragment:{header:surface.header,material:`
    float brush118=grain118(vStone118*vec3(185.,510.,225.));
    float patina118=grain118(vStone118*18.);
    albedo*=.76+.18*patina118+.09*brush118;
    roughness=.26+.14*brush118;
    fresnelF0=mix(fresnelF0,albedo,metallic);
    vec3 glint118=studio118(reflect(-viewDir,normal));
    emissive+=albedo*(.34+glint118*1.18);
  `}}
};

export function jewelMaterial(name){
  if(name.startsWith('Gold'))return new Material3D({
    baseColor:0xffc15c,roughness:.32,metallic:.82,extraBits:[goldBit]
  });
  if(name.startsWith('Groove'))return new Material3D({baseColor:0x091c16,roughness:.57,metallic:0});
  return new Material3D({baseColor:0x03794c,roughness:.23,metallic:0,ior:1.58,extraBits:[emeraldBit]});
}
