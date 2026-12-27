// Object-space procedural pigment. Blender's three fractal fields, gain,
// mix and ramp settings are read from the 08 materials. Vectorize Jenkins
// and the Perlin gradients over the four corners at one z. No UV stretch.
import ramps from './ramps.json'
// All three vertices of a triangle carry the same tag. These sets are
// verified against the six locked 08 payloads by check/cloth-tags.py.
// Unknown groups use the complete palette, including the default dye.
const palette={
 hood:[11,12,13,14,15], sjal:[11], cloak:[16,17,18,19,20,21],
 skirt:[17,18,19,20,21,22], sleeves:[16,17,18,19,20,21], lace:[17,19,20,21]
}
function selectDye(id){
 const tags=palette[id]??ramps.map((_,j)=>j+11)
 const tests=tags.map(tag=>{
  const [a,b,c]=ramps[tag-11].map(v=>'vec3('+v.join(',')+')')
  const test=tags.length>1?'if(id=='+tag+') ':''
  return ' '+test+'{return mix(mix('+a+','+b+',low),'+c+',high);}'
 })
 return `float low=smoothstep(.366,.507,t);
 float high=smoothstep(.507,.635,t);
 ${tests.join('\n')}
 ${tags.length>1?'return vec3(0.035);':''}`
}

export function wool(wg,fast=false,id='',light=false,bas=false){
 const v=wg?'vec4<f32>':'vec4',u=wg?'vec4<u32>':'uvec4'
 const cond=(a,b,c)=>wg?'select('+c+','+b+','+a+')':'mix('+c+','+b+','+a+')'
 const lt=(a,b)=>wg?a+' < '+b:'lessThan('+a+','+b+')'
 const eq=(a,b)=>wg?a+' == '+b:'equal('+a+','+b+')'
 let final=''
 let a='cc',b='bb'
 for(const [j,n] of [14,11,25,16,4,14,24].entries()){
  // In the specialized path the first round has two x-independent
  // lanes for each z, and its rotate is reused for both z levels.
  if(fast&&j===0)continue
  const names=['cc','aa','bb']
  a=names[j%3];b=names[(j+2)%3]
  final+=a+'=('+a+' ^ '+b+')-(('+b+' << '+u+'('+n+'u)) | ('+b+' >> '+u+'('+(32-n)+'u)));\n'
 }
 const colors=[0,1,2].map((k)=>ramps.map((item,j)=>' if(matID=='+(11+j)+'){return vec3('+item[k].join(',')+');}').join('\n'))
 const ramp=colors.map((c,i)=>(wg?'fn woolRamp'+i+'(matID:i32)->vec3<f32>':'vec3 woolRamp'+i+'(int matID)')+'{'+(wg?c.replaceAll('vec3(','vec3<f32>('):c)+'return '+(wg?'vec3<f32>':'vec3')+'(0.035); }').join('\n')
 const originalGrad=(wg?'fn lyGrad(i:vec3<i32>,f:vec3<f32>)->vec4<f32>':'vec4 lyGrad(ivec3 i,vec3 f)')+`{
 U aa=U(i.x)+U(0xdeadbf08u)+U(0u,1u,0u,1u);
 U bb=U(i.y)+U(0xdeadbf08u)+U(0u,0u,1u,1u);
 U cc=U(i.z)+U(0xdeadbf08u);`
 const compactGrad=(wg?'fn lyGrad(x0:vec4<u32>,y0:vec2<u32>,ry:vec2<u32>,z0:u32,f:vec3<f32>)->vec4<f32>':'vec4 lyGrad(uvec4 x0,uvec2 y0,uvec2 ry,uint z0,vec3 f)')+`{
 U aa=x0;
 U bb=y0.xxyy;
 U cc=((W(z0)^y0)-ry).xxyy;
`
 let s=(fast?compactGrad:originalGrad)+`
 ${final}
 U h=cc & U(15u);
 V x=V(f.x)-V(0.,1.,0.,1.);
 V y=V(f.y)-V(0.,0.,1.,1.);
 V g=${cond(lt('h',u+'(8u)'),'x','y')};
 V j=${cond(lt('h',u+'(4u)'),'y',cond(eq('(h & '+u+'(13u))',u+'(12u)'),'x',v+'(f.z)'))};
 return ${cond(eq('(h & '+u+'(1u))',u+'(0u)'),'g','-g')} + ${cond(eq('(h & '+u+'(2u))',u+'(0u)'),'j','-j')};
}
`+(wg?'fn lyN(p:vec3<f32>)->f32':'float lyN(vec3 p)')+`{
 I m=I(floor(p));
 vec3 f=fract(p);
 vec3 um=f*f*f*(f*(f*6.0-vec3(15.0))+vec3(10.0));${fast?`
 U mx=U(uint(m.x))+U(0xdeadbf08u)+U(0u,1u,0u,1u);
 W my=W(uint(m.y))+W(0xdeadbf08u)+W(0u,1u);
 W ry=(my << W(14u)) | (my >> W(18u));
 uint mz=uint(m.z)+0xdeadbf08u;
 V lo=lyGrad(mx,my,ry,mz,f);
 V hi=lyGrad(mx,my,ry,mz+1u,f-vec3(0.,0.,1.));`:`
 V lo=lyGrad(m,f);
 V hi=lyGrad(m+I(0,0,1),f-vec3(0.,0.,1.));`}
 V grad=mix(lo,hi,um.z);
 return mix(mix(grad.x,grad.y,um.x),mix(grad.z,grad.w,um.x),um.y);
}
`+(wg?'fn lyGrain(pin:vec3<f32>,foot:f32)->f32':'float lyGrain(vec3 pin,float foot)')+`{
 float sum=0.;
 // Three normalized amplitudes and fractional last octave on band 2.
 for(int band=0;band<3;band++){
  float scale=6.8;
  float amplitude=.555*.355*.404/(1.-.0448217);
  int endLevel=6;
  if(band==1){scale=41.2;amplitude=.555*.645*.404*(.2/(1.-.126178)+.8/(1.-.075202));endLevel=5;}
  if(band==2){scale=156.;amplitude=.445*.404/(1.-.126178);endLevel=4;}
  for(int oct=0;oct<endLevel;oct++){
   float w=1.0-smoothstep(.22,1.42,scale*foot);
   if(w<.001){break;}
   if(band==1 && oct==4){amplitude*=.7908;}
   sum+=lyN(pin*scale)*amplitude*w;
   amplitude*=.596;
   scale*=2.;
  }
 }
 return .5+.491*sum;
}
`+(wg?'fn lyDye(mi:f32,t:f32)->vec3<f32>':'vec3 lyDye(float mi,float t)')+`{
 int id=int(mi+.5);
 ${fast?selectDye(id):`vec3 base=mix(woolRamp0(id),woolRamp1(id),smoothstep(.366,.507,t));
 return mix(base,woolRamp2(id),smoothstep(.507,.635,t));`}
}`
 if(wg)s=s.replace(/\b(U|V|I|W|vec3|float|int|uint) (\w+)=/g,'var $2=').replace(/\bvec3\(/g,'vec3<f32>(').replace(/\buint\(/g,'u32(').replace(/\bint\(/g,'i32(')
 s=s.replace(/\bW\b/g,wg?'vec2<u32>':'uvec2').replace(/\bV\b/g,v).replace(/\bI\b/g,wg?'vec3<i32>':'ivec3').replace(/\bU\b/g,u)
 if(wg)s=s.replace(/vec4<u32>\(i\.([xyz])\)/g,"vec4<u32>(u32(i.$1))")
 if(bas)s=s.replace('oct<endLevel','oct<1').replace('.491*sum','.553*sum')
 if(light)s=s.replace('band<3','band<2').replace('oct<endLevel','oct<2').replace('.491*sum','.61*sum')
 return (fast?'':ramp)+'\n'+s
}
