// One continuous material in absolute metres. Camera changes, terrain
// clipping and the position of the terrain root never move the grain.
const header=`
float gaiaNoise(vec2 p){
 vec2 i=floor(p);
 vec2 f=fract(p);
 vec2 u=f*f*(vec2(3.0)-2.0*f);
 vec4 sx=vec4(i.x)+vec4(.0,1.0,.0,1.0);
 vec4 sy=vec4(i.y)+vec4(.0,.0,1.0,1.0);
 vec4 h=fract(sx*.1031);
 vec4 k=fract(sy*.11369);
 vec4 m=fract((sx+sy)*.13787);
 vec4 d=h*(k+vec4(33.33))+k*(m+vec4(33.33))+m*(h+vec4(33.33));
 vec4 a=fract((h+k+2.0*d)*(m+d));
 return mix(mix(a.x,a.y,u.x),mix(a.z,a.w,u.x),u.y)-.5;
}
`;
const common=`
 vec2 p=vGaiaStone.xz;
 float px=max(length(dFdx(p)),length(dFdy(p)));
 float closeGrain=1.0-smoothstep(.0012,.0065,px);
 float detail=1.0-smoothstep(.007,.032,px);
 float slow=gaiaNoise(p*.72);
 float patch140=gaiaNoise(p*2.7+vec2(.0,8.3));
 float flake=gaiaNoise(p*13.7+vec2(.0,7.8));
 float grit=gaiaNoise(p*43.0)*detail;
 float sand=gaiaNoise(p*117.0)*detail;
 float grain=gaiaNoise(p*317.0)*closeGrain;
 float strata=flake*.47+grit*.55+sand*.45+grain*.39;
 float lane=p.x-(9.0-5.5*smoothstep(3.0,16.0,p.y)-.21*sin(.98*p.y));
 float rut=abs(abs(lane)-.69+flake*.022+grit*.009);
 float wear=(1.0-smoothstep(.03,.113,rut))*(.48+.38*slow+.21*patch140);
 float moss=slow*.32+patch140*.65+flake*.47+grit*.24+sand*.22+grain*.17-wear*.55;
 vec3 green=vec3(.078,.094,.035)*(1.0+.44*strata+.4*patch140);
 vec3 tooth=vec3(grit+sand,.0,flake*.45+grain-grit*.37);
`;
const stone=`
 float edge=1.0-smoothstep(-.019,-.013,vGaiaStone.y);
 float occlusion=1.0-smoothstep(-.0199,-.0165,vGaiaStone.y+.00062*strata);
 float slip=gaiaNoise(p*4.15+vec2(flake*.18+grit*.076,grit*.059+sand*.022));
 float line=abs(slip);
 float fracture=(1.0-smoothstep(.003,.025+px*1.6,line))*smoothstep(.045,.28,patch140+.5*slow)*detail;
 float seam=smoothstep(.53,1.0,cos(dot(p,vec2(42.7,105.0))+patch140*7.0+flake*2.0+grit))*detail;
 float bloom=smoothstep(.32,.54,-grit*.7+sand*.8+grain+patch140*.4);
 float lichen=smoothstep(.29,.55,moss+edge*.21+fracture*.2);
 float pits=smoothstep(.34,.51,grain-.63*sand-grit*.46);
 float lum=.96+.39*slow+.24*patch140+.63*strata+.062*seam+.22*bloom-.86*fracture-.44*pits;
 albedo=mix(albedo*max(.24,lum),green,lichen*.9);
 albedo*=(1.0-.26*wear-.17*edge)*(1.0-.71*occlusion);
 normal=normalize(normal+tooth*(.24-.15*wear)+vec3(1.0,.0,-.7)*fracture*.34*sign(slip));
 specularNormal=normal;
 roughness=clamp(.76+.18*grit+.18*lichen-.33*wear-.12*bloom,.38,.97);
 fresnelF0*=(.64+.57*wear)*(1.0-.68*occlusion);
`;
const earth=`
 float gritRidge=smoothstep(.15,.43,grit+.6*sand+.25*grain);
 float puddle=smoothstep(.12,.34,-slow*.42-patch140*.66+wear*.51+flake*.22);
 float tuft=smoothstep(.06,.32,moss);
 vec3 base=albedo*(1.0+slow*.32+patch140*.45+.88*strata);
 albedo=mix(max(base,albedo*.21),green,tuft);
 albedo=mix(albedo,vec3(.16,.131,.086),gritRidge*.68);
 albedo*=1.0-.31*puddle-.25*wear;
 roughness=clamp(.89-.58*puddle+.11*grit+.05*tuft,.29,.98);
 normal=normalize(normal+(.41-.355*puddle)*tooth+vec3(.095*sign(lane)*wear,.0,.0));
 specularNormal=normal;
 fresnelF0*=.46+.47*puddle;
`;

// Both renderers use identical, branch-free derivatives and equations.
function wgsl(s){
 return s.replace('float gaiaNoise(vec2 p)','fn gaiaNoise(p:vec2<f32>)->f32')
   .replace(/\b(?:vec[234]|float) (\w+)=/g,'let $1=')
   .replace(/\bvec([234])\(/g,'vec$1<f32>(').replaceAll('vGaiaStone','input.vGaiaStone')
   .replaceAll('dFdx','dpdx').replaceAll('dFdy','dpdy');
}
function surface(name,layer){
 const material='{\n'+common+layer+'\n}';
 return {name,interStage:{vGaiaStone:'vec3<f32>'},
  gl:{header,vertex:{end:'vGaiaStone=aPosition.xyz;'},fragment:{material}},
  gpu:{header:wgsl(header),vertex:{end:'output.vGaiaStone=input.aPosition.xyz;'},fragment:{material:wgsl(material)}}};
}
export const paving=surface('gaiaPaving140',stone),soil=surface('gaiaEarth140',earth);
