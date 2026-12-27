// Bind space, metres. Correct the outline across all adjoining surfaces before
// skinning. The ankle stays in place and the existing knee is the only hinge.
const curve=[[.063,0],[.10,.015],[.16,.048],[.19,.041],[.24,.006],[.28,-.009],[.318,0]]
export function shapeDuckLegs({positions:p,normals,colors}){
 const n=normals.buffer.data
 for(let i=0,k=0;i<p.length;i+=3,k+=4){
  const z=p[i+2]
  if(z>=.318)continue
  let dx=0,dy=0,sx=1,sy=1,sz=1
  if(z<.063){
   const u=1-z/.063,w=u*u*(3-2*u),slope=-6*u*(1-u)/.063
   const x=p[i]-Math.sign(p[i])*.141,y=p[i+1]+.017
   sx+=.16*w;sy+=.06*w
   p[i]+=(sx-1)*x;p[i+1]+=(sy-1)*y
   dx=.16*slope*x;dy=.06*slope*y
   p[i+2]-=.0013*w;sz-=.0013*slope
   const web=w*Math.min(1,Math.max(0,y*18))
   colors[k]+=.061*web;colors[k+1]+=.024*web;colors[k+2]+=.004*web
  }else{
   let j=1
   while(z>curve[j][0])j++
   const [a,b]=curve[j-1],[c,d]=curve[j],u=(z-a)/(c-a)
   p[i+1]+=b+(d-b)*u*u*(3-2*u)
   dy=(d-b)*6*u*(1-u)/(c-a)
  }
  // Inverse transpose of the local deformation, packed snorm16x4.
  const x=n[k]/sx,y=n[k+1]/sy,v=(n[k+2]-dx*x-dy*y)/sz
  const scale=32767/(Math.hypot(x,y,v)||1)
  n[k]=Math.round(x*scale);n[k+1]=Math.round(y*scale);n[k+2]=Math.round(v*scale)
 }
}
