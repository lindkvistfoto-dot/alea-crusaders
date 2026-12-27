// A varying takes the original vertex coordinates through skinning. The
// material grain is attached to each surface, regardless of camera or pose.
// All derivative evaluations are unconditional, including the distance fades.
const glHeader=`
float aleaGrain(vec3 p) {
 vec3 i=floor(p);
 vec3 a=fract(p);
 a=a*a*(vec3(3.0)-2.0*a);
 vec4 d=vec4(0.0,0.0779,0.2681,0.3460)+vec4(dot(i,vec3(0.0779,0.2681,0.3987)));
 vec4 h=fract(d);
 vec4 k=fract(d+vec4(0.3987));
 vec4 v=mix(fract(h*(h+vec4(1.0))*87.71),fract(k*(k+vec4(1.0))*87.71),a.z);
 return mix(mix(v.x,v.y,a.x),mix(v.z,v.w,a.x),a.y)-0.5;
}
`;
const common=`
 vec3 p=vAleaBind;
 float footprint=max(length(dFdx(p)),length(dFdy(p)));
 float fineMask=1.0-smoothstep(0.0007,0.0039,footprint);
 float midMask=1.0-smoothstep(0.003,0.015,footprint);
 float coarse=aleaGrain(p*29.0)*(1.0-smoothstep(0.013,0.036,footprint));
 float mid=aleaGrain(p*101.0)*midMask;
 float fine=aleaGrain(p*420.0)*fineMask;
 float grazing=1.0-clamp(dot(normal,viewDir),0.0,1.0);
 float rim=grazing*grazing;
 vec3 bump=vec3(mid+fine,coarse*0.42-fine,fine*0.48-mid);
`;
const metal=`
 float cut=sin(p.x*421.0+p.y*1457.0+p.z*514.0+coarse*1.6);
 float scratch=smoothstep(0.74,0.97,cut)*fineMask*smoothstep(-0.2,0.38,mid);
 float stain=coarse*0.46+mid*0.31+fine*0.24-scratch*0.34;
 albedo=albedo*(1.04+stain);
 roughness=clamp(roughness*0.89+0.32*stain+0.14*scratch,0.21,0.96);
 normal=normalize(normal+0.10*bump+vec3(0.01,0.055,-0.01)*scratch);
 specularNormal=normal;
 fresnelF0=mix(fresnelF0,albedo,metallic*0.6);
 vec3 R=reflect(-viewDir,normal);
 float skyline=smoothstep(-0.25,0.36,R.y);
 float clouds=exp(-9.0*abs(R.y-0.31-0.12*R.x));
 float sun=exp(-7.0*abs(R.x+0.48))*smoothstep(-0.4,0.42,R.y);
 vec3 radiance=mix(vec3(0.117,0.078,0.045),vec3(0.245,0.372,0.56),skyline);
 vec3 highlight=radiance+vec3(1.09,1.12,1.15)*clouds+vec3(1.38,1.07,0.54)*sun;
 emissive+=highlight*mix(albedo,vec3(0.8),0.14*rim)*metallic*(1.18-roughness);
`;
const cloth=`
 float warp=sin(dot(p,vec3(1376.0,173.0,1621.0))+mid);
 float weft=sin(dot(p,vec3(98.0,1852.0,-135.0))+mid);
 float linen=(warp*0.64+weft*0.36)*fineMask;
 albedo=albedo*(1.08+0.27*coarse+0.34*mid+0.36*fine+0.20*linen);
 normal=normalize(normal+bump*0.14+vec3(0.07*warp,0.08*weft,-0.02*warp)*fineMask);
 specularNormal=normal;
 roughness=clamp(roughness+0.09+mid*0.18,0.43,0.97);
 fresnelF0=fresnelF0*0.55;
 emissive+=rim*(vec3(0.042,0.047,0.058)+albedo*0.21);
`;
const hair=`
 float phase=dot(p,vec3(1461.0,91.0,-1253.0))+1.8*mid;
 float strands=sin(phase)*fineMask+0.62*sin(phase*0.224+2.3*coarse)*midMask;
 albedo=albedo*(1.03+0.30*strands+0.29*mid+0.32*coarse);
 roughness=clamp(roughness*0.85+0.14*strands,0.33,0.82);
 normal=normalize(normal+0.12*bump+0.106*strands*vec3(0.43,0.78,-0.25));
 specularNormal=normal;
 float glint=exp(-10.0*abs(normal.y-0.39-0.19*normal.z));
 emissive+=(vec3(0.019,0.016,0.012)+0.4*albedo)*(rim+0.36*glint);
`;
const bone=`
 float mottling=0.28*coarse+0.21*mid+0.19*fine;
 float pore=smoothstep(0.19,0.48,mid+fine*0.75);
 albedo=albedo*(vec3(1.04,1.02,0.96)+vec3(0.82,1.0,1.12)*mottling-vec3(0.21,0.29,0.35)*pore);
 normal=normalize(normal+bump*0.096);
 specularNormal=normal;
 roughness=clamp(roughness+0.065+0.23*pore+0.17*fine,0.36,0.97);
 emissive+=vec3(0.062,0.029,0.013)*rim;
`;
const leather=`
 float wear=coarse*0.43+mid*0.56+fine*0.51;
 albedo=albedo*(1.00+wear);
 roughness=clamp(roughness-0.055+wear*0.32,0.32,0.91);
 normal=normalize(normal+0.148*bump);
 specularNormal=normal;
 emissive+=rim*0.17*albedo;
`;
const oak=`
 float rings=sin(dot(p,vec3(638.0,18.0,402.0))+3.1*coarse+mid);
 albedo=albedo*(1.05+0.39*coarse+0.27*mid+0.19*midMask*rings);
 roughness=clamp(roughness+0.09*mid-0.07*rings*midMask,0.35,0.91);
 normal=normalize(normal+0.17*bump);
 specularNormal=normal;
`;
const skin=`
 float grain=coarse*0.046+mid*0.087+fine*0.19;
 albedo=albedo*vec3(1.026,1.0,0.996)*(1.0+grain);
 normal=normalize(normal+0.046*bump);
 specularNormal=normal;
 roughness=clamp(roughness+grain*0.62,0.37,0.96);
 fresnelF0=fresnelF0*0.77;
 emissive+=vec3(0.19,0.073,0.045)*albedo*(rim+0.16);
`;
const eye=`
 vec3 reflection=reflect(-viewDir,normal);
 float pin=smoothstep(0.955,0.997,dot(reflection,vec3(-0.421,0.644,0.638)));
 roughness=clamp(roughness*0.59,0.14,0.43);
 emissive+=vec3(0.99,1.1,1.17)*pin+albedo*0.11;
`;
// Small shared subset of GLSL. Only immutable locals, never shadow uniforms.
function wgsl(s){
 return s.replace(/\b(?:vec[234]|float) (\w+)=/g,'let $1=')
 .replace(/\bvec([234])\(/g,'vec$1<f32>(').replace(/dFdx/g,'dpdx').replace(/dFdy/g,'dpdy')
 .replace(/\bvAleaBind\b/g,'input.vAleaBind')
 .replace('float aleaGrain(vec3 p)','fn aleaGrain(p:vec3<f32>) -> f32')
 .replace('let a=fract(p);','var a=fract(p);');
}
const bitCache=new Map();
export function finish(key,g,portrait=false){
 if(portrait)return portraitFinish(key,g);
 const name=g.name;
 const kind=({skin:'skin',eyes:'eye',gem:'eye',bone:'bone',oak:'oak',hair:'hair',fur:'hair',
  feather:'hair',leather:'leather',cloth:'cloth'})[name]||((g.metallic||0)>.3||/iron|gold|brass|steel/i.test(name)?'metal':'leather');
 if(bitCache.has(kind))return bitCache.get(kind);
 const code={skin,cloth,eye,hair,metal,bone,oak,leather}[kind];
 const material='{\n'+(kind==='eye'?'':common)+code+'\n}';
 const bit={name:'alea04'+kind,interStage:{vAleaBind:'vec3<f32>'},
 gl:{header:glHeader,vertex:{end:'vAleaBind=aPosition.xyz;'},fragment:{material}},
 gpu:{header:wgsl(glHeader),vertex:{end:'output.vAleaBind=input.aPosition.xyz;'},fragment:{material:wgsl(material)}}};
 bitCache.set(kind,bit);return bit;
}

// Film materials. Anchoring the pigmentation to the undeformed position
// keeps grain, tool marks and pores in register during animation. No
// derivative appears in a conditional branch.
const cinemaCommon=common+`
 float microMask=1.0-smoothstep(0.00024,0.0015,footprint);
 float micro=aleaGrain(p*955.0+vec3(3.0,2.1,1.3))*microMask;
 
 float luma05=dot(albedo,vec3(0.21,0.715,0.075));
 float exposed05=smoothstep(0.006,0.14,luma05);
 vec3 cold05=vec3(0.29,0.52,0.89);
 vec3 warm05=vec3(1.0,0.57,0.20);
 vec3 bounce05=mix(cold05,warm05,smoothstep(-0.49,0.63,normal.x));
`;
const human05=`
 float cellular=coarse*0.058+mid*0.078+fine*0.071+micro*0.17;
 float cranial=smoothstep(0.042,0.077,p.y)*(1.0-smoothstep(0.108,0.127,abs(p.z)));
 vec3 cheekP=(vec3(abs(p.x),p.y,p.z)-vec3(0.043,0.079,-0.032))*vec3(31.0,36.0,39.0);
 float cheek=exp(-dot(cheekP,cheekP))*cranial;
 vec3 lipP=(p-vec3(0.0,0.108,-0.072))*vec3(38.0,47.0,88.0);
 float lips=(1.0-smoothstep(0.47,1.25,dot(lipP,lipP)))*cranial;
 float freckles=smoothstep(0.264,0.415,aleaGrain(p*437.0+vec3(0.23,1.34,2.56)))*fineMask;
 float blush=cheek*(0.50+0.41*mid)+lips*0.84;
 vec3 dermis=vec3(1.033,1.035,1.046)+blush*vec3(0.082,-0.126,-0.040);
 albedo=albedo*dermis*(1.0+cellular)*(1.0-0.285*freckles*cheek);
 roughness=clamp(roughness+0.063+cellular*0.48-0.155*lips-0.07*cheek,0.39,0.86);
 normal=normalize(normal+0.066*bump+0.14*micro*vec3(-0.8,0.71,0.56));
 specularNormal=normal;
 fresnelF0=fresnelF0*0.74;
 emissive+=albedo*(vec3(0.072,0.025,0.016)+vec3(0.155,0.045,0.029)*rim);
`;
const skinLight05=`{
 float wrap05=clamp((dot(normal,lightDir)+0.4)/1.4,0.0,1.0);
 float lit05=max(0.0,wrap05-nDotL);
 directLight+=albedo*vec3(0.226,0.076,0.045)*lit05*light.color*attenuation*shadow;
}`;
const coat05=`
 vec3 axis05=vec3(p.x+0.009*sin(p.z*39.0)+0.0014*mid,p.y+0.007*sin(p.x*66.0-p.z*29.0),p.z);
 float lock05=aleaGrain(axis05*vec3(195.0,135.0,18.0))*midMask;
 float silks05=aleaGrain(axis05*vec3(970.0,815.0,101.0))*microMask+0.49*aleaGrain(axis05*vec3(437.0,260.0,38.0))*fineMask;
 float roots05=smoothstep(-0.08,0.11,p.z);
 float fibre05=lock05*0.29+silks05*0.60+mid*0.27;
 albedo=albedo*(0.92+fibre05-0.159*roots05)*vec3(1.045,0.91,0.77);
 roughness=clamp(roughness+0.13*fibre05,0.336,0.83);
 normal=normalize(normal+0.061*bump+0.143*silks05*vec3(0.75,0.47,0.07));
 specularNormal=normal;
 float glaze05=exp(-11.0*abs(normal.y-0.38+normal.z*0.25+0.09*lock05));
 emissive+=exposed05*(bounce05*rim*(vec3(0.024)+albedo*0.35)+glaze05*albedo*(0.27+0.17*silks05));
`;
const iron05=`
 float dent05=coarse*0.46+mid*0.37+fine*0.23;
 float cut05=aleaGrain(vec3(p.x*95.0,p.y*710.0+p.z*466.0,p.z*51.0));
 float scratch05=smoothstep(0.226,0.392,cut05)*microMask*smoothstep(-0.12,0.24,mid+coarse);
 float ox05=smoothstep(0.112,0.353,dent05)*0.43;
 vec3 polish05=vec3(0.51,0.56,0.64);
 vec3 alloy05=mix(albedo,polish05,0.46*scratch05);
 albedo=mix(alloy05,alloy05*0.61+vec3(0.056,0.018,0.006),ox05)*(0.86+0.68*dent05+0.19*micro);
 roughness=clamp(roughness*0.866+0.29*dent05+0.29*ox05+0.19*scratch05+0.088*micro,0.24,0.83);
 normal=normalize(normal+0.067*bump+vec3(0.011,0.117,-0.08)*scratch05);
 specularNormal=normal;
 fresnelF0=mix(fresnelF0,albedo,metallic*0.58);
 vec3 R05=reflect(-viewDir,normal);
 float skyline05=smoothstep(-0.36,0.45,R05.y);
 float blur05=roughness*roughness;
 float band05=exp(-abs(R05.y-0.36+0.114*R05.x+0.072*sin(5.2*R05.z))/(0.043+0.44*blur05));
 float cloud05=exp(-abs(R05.y-0.78+0.153*R05.x)/(0.02+0.41*blur05));
 float sun05=exp(-abs(R05.x+0.48)/(0.026+0.62*blur05))*smoothstep(-0.4,0.42,R05.y);
 float window05=exp(-abs(R05.x-0.415)/(0.042+0.58*blur05)-abs(R05.y+0.122)/(0.165+blur05));
 vec3 radiance05=mix(vec3(0.077,0.049,0.034),vec3(0.119,0.175,0.278),skyline05);
 vec3 panorama05=radiance05+cold05*(1.79*band05+1.39*cloud05)+warm05*(2.25*sun05+2.01*window05);
 vec3 spec05=mix(albedo,vec3(0.80,0.82,0.84),0.053+0.34*rim+0.12*band05);
 emissive+=panorama05*spec05*metallic*(1.25-roughness)*(0.52+0.48*exposed05);
`;
const feather05=`
 vec3 stem05=p*vec3(131.0,53.0,67.0);
 float quill05=aleaGrain(stem05)*midMask;
 float vane05=aleaGrain(vec3(p.x*292.0,p.y*423.0+p.z*198.0,p.z*84.0))*fineMask;
 float thread05=0.46*quill05+0.59*vane05+0.41*micro;
 albedo*=vec3(1.14,0.99,0.92)*(1.0+thread05);
 roughness=clamp(roughness*0.73-0.19*thread05,0.34,0.81);
 normal=normalize(normal+0.101*bump+vec3(0.02,0.1,0.031)*vane05);
 specularNormal=normal;
 emissive+=rim*bounce05*(vec3(0.062)+albedo*0.52);
`;
const horn05=`
 float chalk05=0.25*coarse+0.33*mid+0.25*fine+0.19*micro;
 float pores05=smoothstep(0.24,0.459,mid+fine*0.48+micro*0.47);
 float cavities05=1.0-smoothstep(0.092,0.41,luma05);
 albedo=albedo*mix(vec3(1.07,1.06,1.04),vec3(0.775,0.623,0.512),cavities05)*(1.0+chalk05-0.47*pores05);
 normal=normalize(normal+bump*0.095+micro*vec3(0.128,0.11,-0.069));
 specularNormal=normal;
 roughness=clamp(roughness+0.015+0.21*pores05+0.21*cavities05,0.42,0.93);
 emissive+=0.076*rim*bounce05*exposed05;
`;
const eye05=`
 vec3 R05=reflect(-viewDir,normal);
 float pin05=smoothstep(0.974,0.998,dot(R05,vec3(-0.421,0.644,0.638)));
 float sky05=smoothstep(0.33,0.80,R05.y);
 float iris05=smoothstep(0.008,0.091,albedo.b-albedo.r);
 albedo*=vec3(0.98,1.045,1.16);
 roughness=clamp(roughness*0.81,0.172,0.42);
 emissive+=vec3(0.96,1.06,1.30)*pin05+albedo*(0.112+0.72*iris05)+vec3(0.038,0.068,0.11)*sky05;
`;
const cloth05=cloth+`
 float lint05=smoothstep(0.17,0.43,micro+0.22*mid);
 albedo*=vec3(0.89,0.91,0.965)*(1.0+0.20*lint05+0.16*mid);
 emissive+=rim*0.072*bounce05*exposed05;
`;
const hide05=leather+`
 float broken05=smoothstep(0.16,0.39,mid*0.56+fine*0.81+micro*0.31);
 float worn05=smoothstep(0.06,0.33,coarse*0.59+fine*0.22);
 albedo=albedo*(0.883-0.281*broken05+0.38*worn05+0.16*micro);
 roughness=clamp(roughness+0.103*broken05-0.126*worn05,0.34,0.85);
 emissive+=rim*bounce05*exposed05*0.066;
`;
const timber05=`
 float rings05=aleaGrain(vec3(p.x*371.0+2.4*coarse,p.y*21.0,p.z*287.0))*fineMask;
 float grain05=aleaGrain(vec3(p.x*95.0+coarse,p.y*7.0,p.z*117.0))*midMask;
 albedo*=vec3(1.09,1.04,0.985)*(1.0+0.664*rings05+0.528*grain05+0.28*mid);
 normal=normalize(normal+vec3(rings05*0.19,0.02*mid,0.067*coarse));
 specularNormal=normal;
 roughness=clamp(roughness-0.12*rings05+0.08*grain05,0.4,0.90);
`;
// The portrait pigment comes from the actual Lyra 08 skin node graph.
// The head faces -Y in bind space. Preserve the baked cracks, brow and lip
// colour instead of applying the other portrait's local face coordinates.
const lyraSkin=`
 float face126=smoothstep(1.38,1.48,p.z)*(1.0-smoothstep(0.13,0.205,abs(p.x)));
 // Recover studio X/Z from the Lyra 40 bind frame (126/pack.py).
 float x127=abs(dot(p.xy+vec2(0.020),vec2(0.9887,0.1494)))/0.103;
 float z127=(p.z-1.541)/0.103;
 vec2 mouth127=vec2(x127/0.228,(z127+0.464)/0.078);
 float lip127=(1.0-smoothstep(0.45,1.22,dot(mouth127,mouth127)))*(1.0-smoothstep(-0.096,-0.062,p.y));
 float grain127=0.042*coarse+0.055*mid+0.064*fine+0.132*micro;
 vec3 tint127=mix(vec3(0.53,0.58,0.64),vec3(1.33,1.345,1.31),face126);
 albedo*=tint127*(1.0+grain127)*mix(vec3(1.0),vec3(1.10,0.97,0.99),lip127);
 normal=normalize(normal+0.043*bump+0.078*micro*vec3(-0.8,0.71,0.56));
 specularNormal=normal;
 roughness=clamp(roughness+0.10+0.43*grain127-0.18*lip127,0.38,0.82);
 fresnelF0*=0.57+0.22*lip127;
 emissive+=albedo*(vec3(0.099,0.076,0.068)*face126+vec3(0.025+0.07*rim));
`;
// Reflections belong to the separate wet cornea. No emission from the
// amber pigment or pupil, even when the camera moves close to the eye.
const lyraEyes=`
 roughness=0.54;
 fresnelF0*=0.085;
`;
// A small, light-driven catchlight. Keep the shell transparent off the
// highlight, including in shadow. Neither lobe runs on the opaque iris.
const corneaLight=`{
 float alignment127=max(dot(reflect(-viewDir,normal),lightDir),0.0);
 float catch127=smoothstep(0.984,0.9995,alignment127)*nDotL;
 directLight+=light.color*attenuation*shadow*catch127*0.68;
}`;
const corneaEnd=`
 alpha+=0.68*smoothstep(0.16,0.86,max(max(finalColor.r,finalColor.g),finalColor.b));
`;
export const lyraCornea={
 name:'aleaLyraCornea127',
 gl:{fragment:{lobePerLight:corneaLight,end:corneaEnd}},
 gpu:{fragment:{lobePerLight:wgsl(corneaLight),end:wgsl(corneaEnd)}}
};
const lining126=`
 albedo*=0.48;
 fresnelF0*=0.04;
 roughness=0.98;
`;
// Evalin 07. The original vanes carry the pigment and copper streaks.
// Fine fibres stay attached to their bind coordinates through every pose.
const plumage=`
 vec3 plumeP=p*vec3(710.0,170.0,520.0);
 float barbs=aleaGrain(plumeP+vec3(mid*1.6,fine*0.52,mid*0.74))*fineMask;
 float filaments=aleaGrain(plumeP*2.15)*microMask;
 float glint=0.36*barbs+0.29*filaments+0.15*mid;
 albedo*=vec3(0.91,0.96,1.0)*(1.0+glint);
 normal=normalize(normal+0.08*bump+vec3(barbs,filaments,-barbs)*0.092);
 specularNormal=normal;
 roughness=clamp(0.58-0.18*glint-0.15*rim,0.35,0.76);
 fresnelF0*=0.46;
 emissive+=rim*albedo*(0.14+0.21*exposed05);
`;
const keratin=`
 float grain=0.065*mid+0.12*fine+0.117*micro;
 albedo*=1.0+grain;
 normal=normalize(normal+0.052*bump+vec3(micro*0.051,-grain*0.05,0.0));
 specularNormal=normal;
 roughness=clamp(0.44+grain*0.62,0.29,0.72);
 fresnelF0*=0.60;
`;
const amber=`
 roughness=0.178;
 fresnelF0*=0.56;
`;
function evalinMaterial(name){
 if(name.startsWith('feather'))return 'plumage';
 if(name.startsWith('cloth'))return 'cloth';
 return ({eyes:'amber',beak:'keratin',eyelids:'keratin',scales:'keratin',grip:'keratin'})[name];
}
// Pigment and fine directional fibres in rest space. Fade at map distance.
const vane134=plumage+`
 float vane134=sin(p.x*1820.0+p.z*940.0+coarse*4.8+mid*1.23)*microMask;
 float sheen134=0.11*rim*(0.6+0.4*barbs)*exposed05;
 albedo*=1.0+0.041*vane134;
 specularNormal=normalize(normal+vec3(0.026,-0.012,0.015)*vane134);
 roughness=clamp(roughness-sheen134+vane134*0.018,0.32,0.76);
`;
// Diffuse vanes. Zero both Fresnel endpoints to suppress grazing reflections too.
const vane136=`
 vec3 plumeP=p*vec3(710.0,170.0,520.0);
 float barbs=aleaGrain(plumeP+vec3(mid*1.6,fine*0.52,mid*0.74))*fineMask;
 float filaments=aleaGrain(plumeP*2.15)*microMask;
 albedo*=vec3(0.98,0.97,0.96)*(1.0+0.24*barbs+0.16*filaments+0.11*mid);
 normal=normalize(normal+0.045*bump);
 specularNormal=normal;
 roughness=clamp(0.84+0.07*barbs,0.76,0.92);
 fresnelF0=vec3(0.0);
 f90=0.0;
`;
const bill134=keratin+`
 float line134=aleaGrain(p*vec3(490.0,95.0,830.0))*fineMask;
 albedo*=vec3(1.035,1.0,0.966)*(1.0+line134*0.09);
 roughness=clamp(roughness+line134*0.12-0.058*rim,0.29,0.64);
`;
const iris134=`
 roughness=0.196;
 fresnelF0*=0.44;
`;
const glint134=`{
 float align134=max(dot(reflect(-viewDir,normal),lightDir),0.0);
 float sparkle134=smoothstep(0.993,0.9997,align134)*nDotL;
 directLight+=light.color*attenuation*shadow*sparkle134*0.37;
}`;
const weave134=cloth05+`
 float weave134=sin(p.x*1580.0)*sin(p.z*1640.0+p.y*420.0)*microMask;
 albedo*=1.0+0.067*weave134;
 roughness=clamp(roughness+0.04*weave134,0.51,0.94);
`;
// Evalin only. Remove synthetic edge lighting on the weave and the hide.
// The bill still has a broad highlight. Keep the eye and metal lobes intact.
const dress136=weave134+`
 emissive=vec3(0.0);
 albedo*=1.0+0.07*rim;
 fresnelF0=vec3(0.0);
 f90=0.0;
`;
const belt136=hide05+`
 emissive=vec3(0.0);
 roughness=max(0.66,roughness);
 fresnelF0*=0.29;
 f90=0.045;
`;
const scale136=keratin+`
 roughness=max(0.71,roughness);
 fresnelF0*=0.19;
 f90=0.022;
`;
const beak136=bill134+`
 roughness=max(0.49,roughness);
 fresnelF0*=0.72;
 f90=0.12;
`;
const shaft136=timber05+`
 roughness=max(0.67,roughness);
 fresnelF0*=0.18;
 f90=0.035;
`;
const trial136={cloth:'dress136',clothWrap:'dress136',clothTrim:'dress136',leather:'belt136',grip:'scale136',scales:'scale136',eyelids:'scale136',beak:'beak136',oak:'shaft136'};
const pbrCache=new Map();
function portraitFinish(key,g){
 const lyra=g.lyraMax&&({skin:'lyraSkin',eyes:'lyraEyes',lining:'lining126'})[g.name];
 const portrait=g.evalin134&&(g.name==='eyes'?'iris134':g.name==='beak'?'bill134':
   g.name.startsWith('feather')?(g.evalin136?'vane136':'vane134'):g.name.startsWith('cloth')?'weave134':null);
 const k=(g.evalin136&&trial136[g.name])||portrait||lyra||(g.evalinMax&&evalinMaterial(g.name))||({skin:'skin',eyes:'eye',gem:'eye',bone:'bone',oak:'oak',hair:'hair',fur:'hair',
  feather:'feather',leather:'leather',cloth:'cloth'})[g.name]||((g.metallic||0)>.3||/iron|gold|brass|steel/i.test(g.name)?'metal':'leather');
 if(pbrCache.has(k))return pbrCache.get(k);
 const code={dress136,belt136,scale136,beak136,shaft136,vane136,vane134,bill134,iris134,weave134,plumage,keratin,amber,lyraSkin,lyraEyes,lining126,skin:human05,cloth:cloth05,eye:eye05,hair:coat05,metal:iron05,bone:horn05,oak:timber05,leather:hide05,feather:feather05}[k];
 const material='{\n'+(k==='eye'||k==='amber'||k==='iris134'||k==='lyraEyes'||k==='lining126'?'':cinemaCommon)+code+'\n}';
 const lobePerLight=k==='iris134'?glint134:k==='skin'||k==='lyraSkin'?skinLight05:'';
 const bit={name:'alea05'+k,interStage:{vAleaBind:'vec3<f32>'},
 gl:{header:glHeader,vertex:{end:'vAleaBind=aPosition.xyz;'},fragment:{material,lobePerLight}},
 gpu:{header:wgsl(glHeader),vertex:{end:'output.vAleaBind=input.aPosition.xyz;'},fragment:{material:wgsl(material),lobePerLight:wgsl(lobePerLight)}}};
 pbrCache.set(k,bit);return bit;
}
