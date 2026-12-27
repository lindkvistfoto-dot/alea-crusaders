import {deform} from './motion.js'
import {fireStrands,fireOpaque,fireCornea} from './torch.js'
import {wool} from './wool.js'
import {skinChart} from './skin.js'
import {FlatMaterial} from '@pixi/3d'
import {agxGL,agxGPU,battleLinear} from './agx.js'
import {glintShader} from './glint.js'
// Extra bits implement a complete linear BRDF in both native Pixi backends.
// No reference render is passed to the renderer.
const gpu=sql=>sql.replace(/\b(vec[234]|float) (\w+)=/g,'let $2=').replace(/vec([234])\(/g,'vec$1<f32>(').replace(/\b(vDye|vStudio|vDetail|vPosition|vPose139|aDye|aStudio|aDetail|aBasis|aWeight)\b/g,'input.$1').replace(/\b(uViewMatrix|uProjectionMatrix|uCameraPosition)\b/g,'camera.$1').replace(/dFdx/g,'dpdx').replace(/dFdy/g,'dpdy')
function camera(point){
 return `
  vec3 rayOrtho=vec3(uViewMatrix[0].z,uViewMatrix[1].z,uViewMatrix[2].z);
  vec3 worldEye=normalize(mix(uCameraPosition.xyz-${point},rayOrtho,step(0.5,uProjectionMatrix[3].w)));
 `
}
function materialSource(id,mode,fast,fire){
 const strand=id==='hair',skin=id==='face',lens=id==='glass',eye=id==='eyes', yarn=mode!=='vertexCloth', atlas=mode!=='vertexNeck'
 const cloth=['hood','sjal','cloak','skirt','sleeves','lace'].includes(id)
 const vv=`
 normal=aBasis.xyz;
 ${deform(id)}
 ${strand?`
 vec3 eye139=vec3(material.ex,material.ey,material.ez);
 vec3 loft=normalize(cross(normal,eye139)+vec3(0.00000001));
 position=vec4(position.xyz+loft*(aBasis.w*0.00196*material.radiusScale),1.0);
 `:''}
 vec3 posed139=position.xyz;
 position=vec4(position.x*material.side139,position.y+16.49,position.z,1.);
 position=vec4(position.xyz*.096,1.);
 normal=vec3(normal.x*material.side139,normal.y,normal.z);
 `
 const shared=camera('vPosition')+`
 vec3 P0=vPose139;
 vec3 right139=vec3(material.cy,0.,-material.sy)*material.side139;
 vec3 ahead139=vec3(material.sy,0.,material.cy);
 vec3 N0=normalize(vec3(dot(normal,right139),normal.y,dot(normal,ahead139)));
 vec3 toEye=vec3(dot(worldEye,right139),worldEye.y,dot(worldEye,ahead139));
 vec3 C0=vDye.rgb*vDye.rgb;
 float rough0=clamp(vDye.a,0.06,0.98);
 float ambient0=clamp(vDetail.x,.0,1.);
 float metal0=vDetail.z;
 vec3 main0=normalize(vec3(material.sunX,.75,material.sunZ));
 vec3 left0=normalize(vec3(-.72,.23,.65));
 vec3 edge0=normalize(vec3(-.8,.51,-.66));
 vec3 delta0=vec3(material.lx,material.ly,material.lz)-P0;
 vec3 torch0=normalize(delta0+vec3(.00001));
 float occ0=.15+.85*ambient0;
 float key0=material.keyGain*occ0*${strand?'sqrt(max(.0,1.-pow(abs(dot(main0,N0)),2.)))':skin?'max(0.,(dot(N0,main0)+.16)/1.16)':'max(.0,dot(N0,main0))'};
 float side0=material.sideGain*occ0*max(.0,dot(left0,N0));
 float back0=material.rimGain*occ0*max(.0,dot(edge0,N0));
 float feet0=.034*max(.0,-N0.y);
 vec3 direct0=key0*vec3(1.,.945,.907)+side0*vec3(.77,.85,1.)+back0*vec3(.57,.74,1.12)+feet0*vec3(1.,.87,.74);
 vec3 fill0=vec3(.125,.146,.191)*occ0*material.sky;
 vec3 flame0=vec3(1.,.255,.049)*(material.flame/(2.8+dot(delta0,delta0)));
 `
 const fiber=`
 float sideHair=sqrt(max(0.0,1.0-pow(abs(dot(N0,torch0)),2.0)));
 float fiberA=dot(N0,normalize(toEye+main0));
 float fiberB=dot(N0,normalize(toEye+left0));
 float silverA=exp(-19.0*fiberA*fiberA);
 float silverB=exp(-31.0*fiberB*fiberB);
 vec3 luster0=vec3(.92,.93,1.0)*vDetail.w*(0.092*key0*silverA+0.060*side0*silverB+0.034*back0+0.016*ambient0);
 ${fire?fireStrands:''}vec3 level0=direct0+fill0+flame0*(sideHair*ambient0);

 vec3 veins0=vec3(.00275,.00216,.00205)*(.82+ambient0)+.147*sqrt(C0)*vec3(.69,.57,.53)*min(1.0,level0.g);
 vec3 color0=(C0*(level0+vec3(metal0*.125))*.94+veins0+luster0*.59${fire?'+emberFiber':''})*material.hairGain;
 `
 const opaque=`
 float nl0=max(0.0,dot(N0,torch0));
 vec3 level0=direct0+fill0+flame0*(nl0*min(1.0,.13+1.6*ambient0));
 float nv0=clamp(abs(dot(N0,toEye)),0.0,1.0);
 float fres0=pow(1.0-nv0,5.0);
 float q0=rough0*rough0;
 float q4=q0*q0;
 float width0=q4+0.046;
 float width1=q4+0.035;
 float ha0=max(0.,dot(N0,normalize(toEye+main0)));
 float hb0=max(0.,dot(N0,normalize(toEye+left0)));
 float hc0=max(0.,dot(N0,normalize(toEye+edge0)));
 float ax0=1.0+(width0-1.0)*ha0*ha0;
 float bx0=1.0+(width1-1.0)*hb0*hb0;
 float cx0=1.0+(width0-1.0)*hc0*hc0;
 float L0=${mode==='fineGrain'&&!eye?'0.31*width0/(ax0*ax0)*key0+0.12*side0':'0.25*width0/(ax0*ax0)*key0+0.24*width1/(bx0*bx0)*side0+0.22*width0/(cx0*cx0)*back0'};
 float spec0=${skin?'0.0075':cloth?'0.0122':eye?'mix(0.017,0.00095,step(3.5,vDetail.w*255.0))':'0.021'};
 float spec1=spec0+(0.10*spec0+0.013)*fres0;
 vec3 specColor=mix(vec3(spec1),C0,metal0);
 ${fire?fireOpaque:''}vec3 gloss0=specColor*(L0/(.63+.37*nv0)+.20*ambient0+.15*feet0)${fire?'+emberSpec':''};
 ${cloth?`

 ${yarn?`
 vec3 textileP=vec3(vStudio.x,-vStudio.z,vStudio.y);
 float footprint=${mode==='weft'?'.68':mode==='fineGrain'?'.65':'.54'}*sqrt(length(dFdx(textileP))*length(dFdy(textileP)));
 float fabricNoise=lyGrain(textileP,footprint);
 vec3 trueDye=lyDye(vDetail.w*255.,fabricNoise);
 vec3 woolC=mix(C0,trueDye,step(10.5,vDetail.w*255.)*(1.-step(22.5,vDetail.w*255.)));
 `:'vec3 woolC=C0;'}
 vec3 napColor=vec3(.0137,.012,.0125)*(.35+.65*pow(1.-nv0,2.0))*(.14+level0.y);
 vec3 bounceC=vec3(.0009,.0008,.00081)*(.18+.82*ambient0);
 vec3 fiberLight=vec3(1.078,1.079,1.059)*mix(.905,1.032,smoothstep(.04,.69,level0.y));
 float isHood=1.-step(15.5,vDetail.w*255.);
 float isRobe=step(15.5,vDetail.w*255.)*(1.-step(20.5,vDetail.w*255.));
 float litPile=.25+.75*smoothstep(.01,.53,key0+.4*side0);
 vec3 pile=vec3(.014,.0142,.0152)*isHood*litPile*max(0.,dot(N0,main0))*(.21+1.25*pow(1.-nv0,2.0));
 vec3 weaveLight=${mode==='fineGrain'?'level0*.88+(.115*material.sideGain+.042*flame0.r)*vec3(.99,.97,1.)':'level0'};
 vec3 color0=(woolC*weaveLight*1.04+gloss0${mode==='fineGrain'?'*.82':''}+napColor*.77+bounceC+pile)*fiberLight*mix(.934,1.022,smoothstep(.22,1.20,level0.g))*(1.-.091*isRobe)*material.weaveGain;
 `:skin?`
 vec3 skin0=level0+vec3(.056,.026,.015)*(1.0-clamp(level0.y,.0,1.0))*ambient0;

 vec3 indirectSkin=vec3(.0072,.0047,.00415)*(1.0-smoothstep(.03,.61,level0.g))*(.64+.36*ambient0)+vec3(.0036,.0021,.00155)*ambient0*(1.-smoothstep(.20,1.,level0.g));
 vec3 color0=(skinRGB*skin0*vec3(.978,.961,.946)+gloss0+indirectSkin)*material.faceGain;
 `:`

 ${eye?`
 vec3 gentleEye=mix(C0,vec3(.12,.054,.017),.16*step(3.5,vDetail.w*255.)*(1.-step(4.5,vDetail.w*255.)));
 vec3 color0=(gentleEye*level0*.91+gloss0+vec3(.008,.007,.0076))*material.eyeGain;
 `:'vec3 color0=(C0*level0*(1.0-metal0)+gloss0);'}

 `}
 `
 const glass=`
 vec3 reflected0=reflect(-toEye,N0);
 float ndir0=abs(dot(N0,toEye));
 float mask0=smoothstep(.15,.55,ndir0);
 float crest0=pow(1.-clamp(ndir0,.0,1.),5.);
 float glint0=clamp(0.6*glintPower*material.keyGain,0.,.98);
 float eyeSpark=pow(max(0.,dot(reflected0,normalize(vec3(.33,3.94,7.55)-P0))),240.0);
 ${fire?fireCornea:''}alpha=mask0*clamp(.015+.135*crest0+glint0+.38*eyeSpark*material.keyGain${fire?'+42.*emberHit':''},.0,.98);
 vec3 color0=vec3(.13,.135,.14)+glintRGB+vec3(.98,.91,.84)*eyeSpark${fire?'+vec3(176.,62.,13.)*emberHit':''};
 `

 // Calibrate reflectance in scene space, before the display transform.
 // The same material response applies at every view direction.
 const finish={
  body:`
    float hand=1.-step(.5,vDetail.w*255.);
    vec3 handTint=vec3(.825,.72,.595);
    vec3 lift=vec3(.0044,.006,.0064)*smoothstep(.0,.032,color0.g)*material.sideGain;
    vec3 finished=mix(color0,max(vec3(.0),color0*handTint-lift),hand);`,
  belt:`
    float tag=vDetail.w*255.;
    float ring=step(24.5,tag)*(1.-step(26.5,tag));
    float trim=step(26.5,tag);
    vec3 indirect=mix(vec3(.044,.028,.026),vec3(.036,.024,.020),trim)*(.72*material.sideGain+.28*material.keyGain);
    vec3 leather=color0*mix(.47,.86,trim)+indirect;
    vec3 finished=mix(leather,color0*1.34,ring);`,
  boots:`vec3 finished=color0*vec3(1.09,1.15,1.22);`
 }[id]||'vec3 finished=color0;'
 function build(isGPU){
  const trans=x=>isGPU?gpu(x):x
  const body=trans(shared)+(skin?(atlas?skinChart(isGPU,true).replaceAll('P0',isGPU?'input.vStudio.xyz':'vStudio.xyz'):trans("vec3 skinRGB=C0;")):"")+(lens?glintShader(isGPU,'reflect(-toEye,N0)')+trans(glass):trans(strand?fiber:opaque))
  const end=body+trans(finish+'finalColor=max(vec3(0.),finished*material.exposure0);')+(isGPU?agxGPU:agxGL)+trans(battleLinear+`
    float arm139=4.+step(vStudio.x,0.);
    float leg139=6.+step(vStudio.x,0.);
    float trunk139=mix(2.,3.,step(vStudio.y,-4.62));
    float low139=mix(trunk139,leg139,step(vStudio.y,-7.95));
    float limb139=mix(low139,arm139,step(1.72,abs(vStudio.x))*step(-9.2,vStudio.y));
    float zone139=mix(limb139,1.,step(-1.85,vStudio.y));
    float hit139=material.pulse92*(1.-step(.5,abs(material.part92-zone139)));
    finalColor+=hit139*mix(vec3(1.,.42,.09),vec3(1.17,.055,.012),material.ember91);
  `)
  return {vertex:{beforeTransform:trans(vv),end:isGPU?'output.vPose139=posed139;output.vDye=input.aDye;output.vStudio=vec4<f32>(rest131,1.);output.vDetail=input.aDetail;':'vPose139=posed139;vDye=aDye;vStudio=vec4(rest131,1.);vDetail=aDetail;'},header:cloth&&yarn?wool(isGPU,fast,id,mode==='weft',mode==='fineGrain'):"",fragment:{end}}
 }
 return {name:'Lyra131_'+id+'_'+mode+'_'+fast+(fire?'_129Fire':''),attributes:{aWeight:'unorm8x4',aBasis:'snorm16x4',aDye:'unorm8x4',aStudio:'unorm8x4',aDetail:'unorm8x4'},interStage:{vPose139:'vec3<f32>',vDye:'vec4<f32>',vStudio:'vec4<f32>',vDetail:'vec4<f32>'},
  bindings:{material:Object.fromEntries(['part92','pulse92','ember91','ex','ey','ez','cy','sy','side139','follow','angle','sunX','sunZ','lx','ly','lz','sky','keyGain','sideGain','rimGain','flame','exposure0','hairGain','faceGain','weaveGain','eyeGain','radiusScale'].map(x=>[x,'f32']))},
  textures:lens?['poseMap','agxMap','glintMap']:skin&&atlas?['poseMap','agxMap','skinMap']:['poseMap','agxMap'],gpu:build(true),gl:build(false)}
}
// The shadow pass needs the same palette deformation, without running
// pigment code or sampling the colour tables in a depth-only pass.
function split(bit){
 const shape={name:bit.name+'_shape',level:'shape',attributes:bit.attributes,
  textures:bit.textures,bindings:bit.bindings}
 const colour={name:bit.name,interStage:bit.interStage}
 for(const backend of ['gl','gpu']){
  const {vertex,header,fragment}=bit[backend]
  shape[backend]={vertex:{beforeTransform:vertex.beforeTransform}}
  colour[backend]={header,vertex:{end:vertex.end},fragment}
 }
 return [shape,colour]
}
export function makeMaterial(id,poseMap,agxMap,glintMap,skinMap,mode="full",fast=false,fire=false){
 const glass=id==='glass',m=new FlatMaterial({textures:glass?{poseMap,agxMap,glintMap}:id==='face'&&mode!=='vertexNeck'?{poseMap,agxMap,skinMap}:{poseMap,agxMap},extraBits:id==='hair'?[materialSource(id,mode,fast,fire)]:split(materialSource(id,mode,fast,fire)),...(glass?{alphaMode:'blend'}:{})})
 m.colorSpace='linear';m.state.culling=false
 return m
}
