import {BufferImageSource,Texture} from 'pixi.js'
import {resource} from './load.js'
export async function performer(){
 const clip=new Float32Array(await (await resource('take.bin')).arrayBuffer())
 const data=new Uint8Array(64*4*4)
 const source=new BufferImageSource({resource:data,width:64,height:4,format:'rgba8unorm',scaleMode:'nearest',autoGenerateMipmaps:false,alphaMode:'no-premultiply-alpha'})
 const texture=new Texture({source})
 function pose(s){
  const phase=((s%6)+6)%6/6
  const frame=60+phase*180,i=Math.floor(frame),t=frame-i
  const value=k=>clip[i*462+k]*(1-t)+clip[(i+1)*462+k]*t
  for(let b=0;b<57;b++)for(let k=0;k<8;k++){
   const h=Math.round(Math.max(0,Math.min(65535,32768+value(8*b+k)*(k<4?32766:2048))))
   const idx=b*4+k%4+(k>=4?512:0)
   data[idx]=h>>8;data[idx+256]=h&255
  }
  source.update()
  const a=[456,457,458].map(value),b=[459,460,461].map(value)
  return {a,b,phase}
 }
 return {pose,texture}
}
// The palette contains 57 skin-space dual quaternions. Use byte pairs
// for full compatibility with non-float texture filtering on WebGL2.
export function deform(id){
 const hair=id==='hair'
 const acc=(y,g)=>Array.from(hair?'xy':'xyzw',c=>{
 const sample=d=>'samplePoseMapDirect(vec2(indices131.'+c+', '+d+'))'
 return '('+sample(y)+'*65280.0+'+sample(y+.25)+'*255.0-vec4(32768.0))*(influence131.'+c+' / '+g+')'
 }).join('+')
 const secondary={
 hair:'smoothstep(.38,2.9,-rest131.y)*.132',
 hood:'smoothstep(.15,1.9,-rest131.y)*smoothstep(.1,1.6,-rest131.z)*.044',
 sleeves:'smoothstep(1.48,2.65,abs(rest131.x))*.043',
 cloak:'smoothstep(5.3,15.7,-rest131.y)*.142',
 skirt:'smoothstep(6.6,15.9,-rest131.y)*.132',
 lace:'smoothstep(6.6,15.9,-rest131.y)*.132',
 sjal:'smoothstep(2.5,4.4,-rest131.y)*.018'
 }[id]||'0.0'
 return `
 vec3 rest131=position.xyz;
 ${hair?`vec4 indices131=vec4(4.5,6.5,0.,0.)/64.;
 float hw=smoothstep(.33,1.97,-rest131.y-.09*rest131.z);
 vec4 influence131=vec4(hw,1.-hw,0.,0.);`:`vec4 indices131=(aStudio*255.+vec4(.5))/64.;
 vec4 influence131=aWeight;`}
 vec4 real131=${acc(.125,'32766.0')};
 vec4 dual131=${acc(.625,'2048.0')};
 float inv131=1./max(.0001,length(real131));
 vec4 rot131=real131*inv131;
 vec4 trans131=dual131*inv131;
 vec3 offset131=2.*(rot131.w*trans131.xyz-trans131.w*rot131.xyz+cross(rot131.xyz,trans131.xyz));
 vec3 rotated131=rest131+2.*cross(rot131.xyz,cross(rot131.xyz,rest131)+rest131*rot131.w);
 normal=normal+2.*cross(rot131.xyz,cross(rot131.xyz,normal)+normal*rot131.w);
 float follow131=${secondary};
 float lag131=material.angle*2.+rest131.y*.64+rest131.x*.37;
 vec3 shift131=vec3(sin(lag131)+.24*sin(2.*lag131),.18*cos(lag131),.62*cos(lag131+rest131.z))*(material.follow*follow131);
 position=vec4(rotated131+offset131+shift131,1.);
 `
}
