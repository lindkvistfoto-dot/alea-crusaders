// Surface coordinates stay attached to each stone even during a camera pan
// or a tactical cutaway. Sample in metres. The materials share the
// same fragment functions on both Pixi backends.
const header=`
float g141Noise(vec3 pos){
  vec3 cell=floor(pos);
  vec3 t=fract(pos);
  vec3 w=t*t*(vec3(3.0)-2.0*t);
  vec4 a=fract(vec4(dot(cell,vec3(.103107,.27357,.41989)))+vec4(0.0,.103107,.27357,.376677));
  vec4 b=fract(a+vec4(.41989));
  vec4 j=mix(fract(a*(a+vec4(1.0))*87.45),fract(b*(b+vec4(1.0))*87.45),w.z);
  return mix(mix(j.x,j.y,w.x),mix(j.z,j.w,w.x),w.y)-.5;
}
`;

// Mikkelsen surface-gradient bump mapping. The height is in metres, so
// broken seams read at a grazing angle and recede at tactical distance.
// Weight the frequencies *after* differentiation. GLSL does not define
// derivatives of a height which itself depends on pixel derivatives.
const relief=`
  vec3 dx=dFdx(p);
  vec3 dy=dFdy(p);
  vec3 rx=cross(dy,normal);
  vec3 ry=cross(normal,dx);
  float det=dot(dx,rx);
  vec3 band=vec3(1.0-smoothstep(.02,.074,px),detail,grainFade)*bump;
  vec3 grad=sign(det)*(dot(dFdx(elevation),band)*rx+dot(dFdy(elevation),band)*ry);
  normal=normalize(normal-grad/max(abs(det),.000000001));
  specularNormal=normal;
`;

const terrainField=`
  vec3 p=vSurface141;
  float px=max(length(dFdx(p)),length(dFdy(p)));
  vec3 q=p+vec3(p.y*.38,p.z*.21,p.x*.26);
  float grainFade=1.0-smoothstep(.0008,.0038,px);
  float detail=1.0-smoothstep(.003,.019,px);
  float large=g141Noise(q*1.17);
  float mid141=g141Noise(q.yzx*4.86+vec3(4.6,2.1,large*.41));
  float rock=g141Noise(q*15.1+vec3(mid141,large,.0));
  float chip=g141Noise(q.zxy*54.3+vec3(2.91,8.4,rock));
`;
const weathering=`
  float flake=rock*(1.0-smoothstep(.02,.074,px));
  float grit=chip*(1.0-smoothstep(.006,.026,px));
  float sand=fine*detail;
  float dust141=micro*grainFade;
  float scatter141=flake*.47+grit*.67+sand*.65+dust141*.78;
  float traffic=abs(p.x-(9.0-5.5*smoothstep(3.0,16.0,p.z)-.21*sin(.98*p.z)));
  float rut=1.0-smoothstep(.036,.16,abs(traffic-.69+flake*.023+grit*.009));
  float outer=smoothstep(.9,3.8,traffic+large*.8);
  float pores=smoothstep(.23,.48,-sand*.66+dust141+grit*.54);
  float level141=large*.5+mid141*.63+flake*.36+grit*.29+sand*.24+dust141*.21;
`;
const field=terrainField+`
  float fine=g141Noise(q*149.23);
  float micro=g141Noise(q.yzx*394.0);
`+weathering;

const mineral=`
  float along=dot(q,vec3(6.7,53.0,19.1))+mid141*6.7+flake+grit*.75;
  float vein=smoothstep(.73,.995,sin(along))*detail;
  float split=g141Noise(q*3.67+vec3(rock*.18+chip*.056,chip*.06,mid141*.18+fine*.014));
  float crackGate=smoothstep(.11,.41,mid141-large*.61+chip*.076);
  float reach141=abs(split)*.24;
  float crack=crackGate*(1.0-smoothstep(.0007,.0027+px*.26,reach141))*detail;
  float exposed=crackGate*(1.0-smoothstep(.0007,.006+px*.34,reach141))*detail;
  float fissure=max(0.0,exposed-crack);
  float pits=pores*.46+.39*smoothstep(.26,.46,grit-sand*.39);
  float moss=smoothstep(.17,.39,level141+habitat+exposed*.21);
  float lime=smoothstep(.26,.51,grit+.78*sand-.71*dust141)*smoothstep(.01,.22,mid141+flake);
  float flecks=smoothstep(.27,.53,-sand+.71*grit+dust141*.6);
  vec3 quartz=vec3(.37,.35,.3);
  vec3 mineralTint=mix(vec3(.77,.85,.96),vec3(1.16,.94,.76),smoothstep(-.4,.5,large+mid141+flake*.55));
  vec3 raw=albedo*mineralTint*max(.26,1.0+.36*large+.29*mid141+.66*scatter141+.1*vein+.34*fissure-.59*pits-.74*crack);
  vec3 lichen=mix(vec3(.034,.052,.017),vec3(.142,.179,.046),clamp(.47+scatter141*.91,.0,1.0));
  albedo=mix(raw,lichen,.82*moss);
  albedo=mix(albedo,quartz,.16*lime+.062*flecks);
  albedo*=1.0-.33*wet-.33*crack;
  occlusion*=clamp(1.0-.77*crack-.18*pits-.12*moss,.2,1.0);
  float drops=smoothstep(.39,.5,dust141-.21*sand)*wet;
  roughness=clamp(.83+.12*grit+.13*moss-.44*wet-.16*flecks-.34*drops,.19,.98);
  fresnelF0*=.58+.52*wet+.68*drops;
  float seam=crackGate*(1.0-smoothstep(.0007,.003,reach141));
  float bump=.86-.28*wet;
  vec3 elevation=vec3(.0046*rock+.0019*chip,.0014*chip+.0017*fine-.0057*seam,.00083*micro);
`;

const road=`
  float saturation=1.0-smoothstep(-.052,.065,p.y-.046*rut+mid141*.087+grit*.028);
  float wet=saturation*smoothstep(-.36,.21,-level141+rut*.22);
  float habitat=outer*.19-.13-.19*rut+.09*mid141;
`;
const masonry=`
  float wet=1.0-smoothstep(.035,.76,p.y+mid141*.38+flake*.24+grit*.12);
  float habitat=.15*max(0.0,normal.y)+wet*.13-.123;
`;

const earth=`
  float wet=1.0-smoothstep(-.075,.012,p.y+.043*mid141+.023*flake-.023*rut);
  float pool=wet*smoothstep(.07,.34,-level141+.18*rut);
  float moss=smoothstep(.015,.39,level141+outer*.2-.21*rut);
  float aggregate=smoothstep(.17,.44,grit+.54*sand+dust141*.28);
  float gritRelief=clamp(.88+.43*large+.21*mid141+.76*scatter141-.29*pores,.22,1.7);
  vec3 fern=mix(vec3(.025,.037,.012),vec3(.086,.119,.034),clamp(.54+scatter141,.0,1.0));
  albedo=mix(albedo*gritRelief,fern,moss);
  albedo=mix(albedo,vec3(.169,.146,.114),aggregate*.49);
  albedo*=(1.0-.45*wet-.16*pool-.16*rut);
  roughness=clamp(.94-.24*wet-.47*pool+grit*.14,.25,.995);
  fresnelF0*=.36+.7*pool;
  occlusion*=.84-.18*pores;
  float bump=1.0-.82*pool;
  vec3 elevation=vec3(.007*rock+.0034*chip,.0021*fine+.0026*smoothstep(.17,.44,chip+.54*fine),.00087*micro);
`;

function wgsl(code){
  return code.replace('float g141Noise(vec3 pos)','fn g141Noise(pos:vec3f)->f32')
    .replace(/\b(?:vec[34]|float) (\w+)=/g,'let $1=')
    .replace(/\bvec([34])\(/g,'vec$1f(')
    .replaceAll('dFdx','dpdx').replaceAll('dFdy','dpdy')
    .replace('=vSurface141;','=input.vSurface141;');
}

function finish(name,surface){
  const material='{\n'+surface+'\n}';
  return {name,interStage:{vSurface141:'vec3<f32>'},
    gl:{header,vertex:{end:'vSurface141=aPosition.xyz;'},fragment:{material}},
    gpu:{header:wgsl(header),vertex:{end:'output.vSurface141=input.aPosition.xyz;'},fragment:{material:wgsl(material)}}};
}
const wallField=field.replace('q=p+','q=p+material.ruinPhase*vec3(6.7,1.3,4.9)+');
export const maxPaving=finish('gaiaPaving141',field+road+mineral+relief);
export const maxMasonry={...finish('gaiaStone141',wallField+masonry+mineral+relief),bindings:{material:{ruinPhase:'f32'}}};
export const maxSoil=finish('gaiaSoil141',field+earth+relief);

// Choose once at material creation. Keep the traffic, fissures and broad
// wet/moss patches registered across views. No dew or sub-centimetre noise
// on medium. Basic shading uses vertex normals instead of bump mapping.
const mediumField=terrainField+'float fine=0.0; float micro=0.0;'+weathering;
export const mediumPaving=finish('gaiaPaving145',mediumField+road+mineral+relief);
export const mediumSoil=finish('gaiaSoil145',mediumField+earth+relief);
const baseField=`
  vec3 p=vSurface141;
  vec3 q=p+vec3(p.y*.38,p.z*.21,p.x*.26);
  float large=g141Noise(q*1.17);
  float mid141=g141Noise(q.yzx*4.86+vec3(4.6,2.1,large*.41));
  float flake=g141Noise(q*15.1+vec3(mid141,large,.0));
  float shade=large*.5+mid141*.63+flake*.36;
  float wet=1.0-smoothstep(-.075,.026,p.y+.043*mid141+.023*flake);
  float outer=smoothstep(.9,3.8,abs(p.x-(9.0-5.5*smoothstep(3.0,16.0,p.z)-.21*sin(.98*p.z)))+large*.8);
  albedo*=max(.27,.98+.4*large+.3*mid141+.46*flake);
`;
export const basePaving=finish('gaiaPavingBase145',baseField+`
  float moss=smoothstep(.17,.39,shade+outer*.19-.13);
  albedo=mix(albedo,vec3(.077,.11,.03),.79*moss)*(1.0-.33*wet);
  roughness=.83-.39*wet;
`);
export const baseSoil=finish('gaiaSoilBase145',baseField+`
  float moss=smoothstep(.015,.39,shade+outer*.2);
  albedo=mix(albedo,vec3(.056,.078,.024),moss)*(1.0-.45*wet);
  roughness=.94-.39*wet;
`);

// Only the beads on blades and leaf tips use the cool blue vertex tint.
// Damp cuticles and tiny pores modulate the same lights as the stone.
export const wetLeaf=finish('gaiaWetLeaf141',`
  vec3 p=vSurface141;
  float px=max(length(dFdx(p)),length(dFdy(p)));
  float droplet=smoothstep(.35,.55,albedo.b)*smoothstep(.085,.20,albedo.g-albedo.r);
  float chlorophyll=smoothstep(.003,.060,albedo.g-albedo.r)*(1.0-droplet);
  float fibre=g141Noise(p*vec3(182.0,56.0,132.0))*(1.0-smoothstep(.002,.012,px));
  float fleck=g141Noise(p*331.0)*(1.0-smoothstep(.001,.006,px));
  float wax=chlorophyll*smoothstep(-.24,.4,fibre+fleck);
  roughness=mix(.76-.21*chlorophyll-.22*wax,.105,droplet);
  fresnelF0*=.42+.26*chlorophyll+droplet*1.35;
  albedo*=(1.0-.44*droplet)*(1.0+chlorophyll*(.39*fibre+.54*fleck));
`);

// UVs are in metres along and across the timber, including on the hoop.
// End checks, layers of ash, oak fibres and pitted iron stay in register
// when the section is lowered for an actor or a second camera moves.
const tooling=`
  vec3 p=vSurface141;
  float px=max(length(dFdx(p)),length(dFdy(p)));
  float detail=1.0-smoothstep(.002,.013,px);
  float grainFade=1.0-smoothstep(.0008,.0048,px);
  float streak=g141Noise(vec3(vUV.x*4.3,vUV.y*68.0,p.x*2.7));
  float warp=g141Noise(vec3(vUV.x*3.1,vUV.y*14.0,p.z*2.6));
  float fibre=g141Noise(vec3(vUV.y*429.0+warp*2.7,vUV.x*11.7,p.z*4.0));
  float chip=g141Noise(p*71.0);
  float soot=g141Noise(p*14.0+vec3(chip*.51));
  float dust=g141Noise(p*236.4);
  float age=smoothstep(-.25,.25,soot+.36*chip);
`;
function joinery(name,surface){
  const bit=finish(name,tooling+surface+relief);
  bit.gpu.fragment.material=bit.gpu.fragment.material.replaceAll('vUV.','input.vUV.');
  return bit;
}
export const oldOak=joinery('gaiaSplitOak142',`
  float ash=1.0-smoothstep(.004,.030,albedo.r-albedo.b);
  float ring=sin(vUV.y*725.0+warp*6.7+fibre*.6);
  float seam=smoothstep(.67,.96,ring)*smoothstep(.0,.4,streak+.25*warp);
  float pit=smoothstep(.22,.46,chip-fibre*.36);
  float split=smoothstep(.26,.46,abs(streak)*.72+.42*fibre);
  float charFlake=smoothstep(.021,.097,abs(soot+.12*warp))*smoothstep(.016,.09,abs(streak));
  float charred=ash*(1.0-charFlake);
  float worn=smoothstep(.14,.41,soot+chip*.41+dust*.24)*(1.0-ash);
  float rot=1.0-smoothstep(.075,.39,p.y+soot*.27+warp*.13);
  albedo=mix(albedo,vec3(.118,.095,.073),.49*worn)*(1.0-.52*rot);
  albedo=mix(albedo,vec3(.044,.053,.012),rot*worn*.78);
  albedo*=max(.15,1.02+.76*streak+.38*warp+.46*chip+detail*(fibre+.31*dust-.65*pit-.8*split-.46*seam)-.66*charred);
  albedo=mix(albedo,vec3(.11,.105,.094),ash*age*smoothstep(.17,.48,chip+dust*.45)*.38);
  roughness=clamp(.72+.18*soot+.11*fibre-.12*ash,.43,.97);
  occlusion*=1.0-.54*charred;
  fresnelF0*=.58+.28*ash;
  float bump=.84;
  vec3 elevation=vec3(.003*streak+.0016*chip,.00066*fibre-.0016*split-.00071*seam,.00051*dust);
`);
export const oldIron=joinery('gaiaOxide142',`
  float rust=smoothstep(.05,.4,soot+chip*.41+dust*.23);
  float pit=smoothstep(.21,.41,chip-.38*dust);
  albedo=mix(albedo,vec3(.175,.056,.018),rust*.77)*max(.31,1.0+.61*chip+.63*dust*detail-.43*pit);
  roughness=.41+.36*rust+.13*chip+.12*pit;
  float bump=.78;
  vec3 elevation=vec3(.0019*chip,.00094*dust-.0017*pit,.00032*fibre);
`);

// Evaluate gusts in the vertex pass. Both cameras share a time base, with
// no CPU-side geometry changes and no extra render loop in the game.
const wind=`
  float phase142=aUV.x;
  float t142=material.gaiaSeconds;
  float amount142=aUV.y*smoothstep(0.0,.38,t142);
  float gust142=.59*sin(2.1*t142-phase142)+.24*sin(4.5*t142-phase142*2.7)+.13*sin(1.09*t142+phase142*.45);
  position.x+=amount142*gust142;
  position.z+=amount142*.34*sin(2.47*t142+phase142);
  position.y-=amount142*.16*gust142*gust142;
`;
export const breeze={
  name:'gaiaGust142',bindings:{material:{gaiaSeconds:'f32'}},
  gl:{vertex:{beforeTransform:wind}},
  gpu:{vertex:{beforeTransform:wgsl(wind).replaceAll('aUV.', 'input.aUV.')}}
};
