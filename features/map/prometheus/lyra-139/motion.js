import {BufferImageSource,Texture} from 'pixi.js'
import {retarget} from './retarget.js'
import {support,bend} from '../lyra-stance.js'

export const dm=.096,floor=-16.49

// Palm centres in the 131 bind pose, recovered by undoing the recorded
// hand transforms. During the initial lift the hands follow the blended
// dual quaternions, while the recorded world-space points are already
// in the loop. Apply the same normalization as the vertex shader.
function point(q,bone,X,mirror,Y=-7.844,Z=.228){
 const [x,y,z,w,a,b,c,d]=q.subarray(8*bone,8*bone+8)
 const gain=2/(x*x+y*y+z*z+w*w)
 const u=y*Z-z*Y+a,v=z*X-x*Z+b,r=x*Y-y*X+c
 return [
  (mirror?-1:1)*dm*(X+gain*(w*u+y*r-z*v-d*x)),
  dm*(Y-floor+gain*(w*v+z*u-x*r-d*y)),
  dm*(Z+gain*(w*r+x*v-y*u-d*z))
 ]
}

// MA01C replaces the combat rig during the lift. Apply the correction to
// the blended studio pose once, before the dual quaternions are packed.
function plant(q,ground){
 function side(sign,first){
  return support(ground,point(q,first,sign*.904,false,-7.248,-.211),
    point(q,first+1,sign,false,-11.33,.75),point(q,first+3,sign*1.32,false,-15.24,0))
 }
 const left=side(1,47),right=side(-1,51)
 if(!left.rise&&!right.rise)return 0
 const drop=Math.min(left.drop,right.drop)
 function move(bone,[angle,y,z]){
  // Pre-multiply by a rigid rotation about local X and translate from
  // board metres back to the studio origin. Preserve quaternion signs.
  const i=bone*8,h=.5*Math.atan2(Math.sin(angle),Math.cos(angle)),c=Math.cos(h),s=Math.sin(h)
  const ty=.5*y/dm+s*s*floor,tz=.5*z/dm-s*c*floor
  for(let k=i;k<i+8;k+=4){
   const x=q[k],a=q[k+1],b=q[k+2],w=q[k+3]
   q[k]=c*x+s*w;q[k+1]=c*a-s*b;q[k+2]=c*b+s*a;q[k+3]=c*w-s*x
  }
  q[i+4]+=ty*q[i+2]-tz*q[i+1];q[i+5]+=ty*q[i+3]+tz*q[i]
  q[i+6]+=tz*q[i+3]-ty*q[i];q[i+7]-=ty*q[i+1]+tz*q[i+2]
 }
 if(drop)for(let b=0;b<57;b++)if(b<47||b>54)move(b,[0,drop,0])
 for(const [leg,b] of [[left,47],[right,51]]){
  const {upper,lower,boot}=bend(leg,drop)
  move(b,upper);move(b+1,lower);move(b+2,lower);move(b+3,boot)
 }
 return drop
}

export function performer(clip){
 const data=new Uint8Array(64*4*4)
 const source=new BufferImageSource({resource:data,width:64,height:4,format:'rgba8unorm',
  scaleMode:'nearest',autoGenerateMipmaps:false,alphaMode:'no-premultiply-alpha'})
 const texture=new Texture({source})
 const q=new Float32Array(57*8)
 function pack(b,k,v){
  const h=Math.round(Math.max(0,Math.min(65535,32768+v*(k<4?32766:2048))))
  const idx=b*4+k%4+(k>=4?512:0)
  data[idx]=h>>8;data[idx+256]=h&255
 }
 function pose(rows,prep,mirror,ground){
  const age=Math.max(0,prep?.age||0),frame=60+(age%6)*30
  const i=Math.floor(frame),t=frame-i
  const value=k=>clip[i*462+k]*(1-t)+clip[(i+1)*462+k]*t
  const u=Math.min(1,age/.4),mix=u*u*(3-2*u)
  if(mix!==1)retarget(rows,q)
  const adjust=prep&&ground
  for(let b=0;b<57;b++){
   const j=8*b
   let dot=0
   if(mix>0&&mix<1)for(let k=0;k<4;k++)dot+=q[j+k]*value(j+k)
   for(let k=0;k<8;k++){
    const v=mix===0?q[j+k]:(1-mix)*q[j+k]+(dot<0?-mix:mix)*value(j+k)
    if(mix<1||adjust)q[j+k]=v
    if(!adjust)pack(b,k,v)
   }
  }
  const drop=adjust?plant(q,ground):0
  if(adjust)for(let b=0;b<57;b++)for(let k=0;k<8;k++)pack(b,k,q[8*b+k])
  source.update()
  if(!prep)return
  if(mix<1)return {a:point(q,31,-2.7171,mirror),b:point(q,11,2.7172,mirror)}
  const hand=k=>[(mirror?-1:1)*dm*value(k),dm*(value(k+1)-floor)+drop,dm*value(k+2)]
  return {a:hand(456),b:hand(459)}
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
