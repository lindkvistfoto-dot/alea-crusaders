// Bind-space dimensions in millimetres. Keep the palm seated on the shaft.
const clamp=t=>Math.max(0,Math.min(1,t))
function smooth(t){t=clamp(t);return t*t*(3-2*t)}
function hand(x,y,z,closed=false){
 const s=Math.sign(x),m=smooth((543-z)/40),d=Math.abs(x)-207
 const pinch=closed?1-.84*smooth((493-z)/29):1
 return [x+s*d*.155*m*pinch,y+(y-72)*.17*m*pinch,z-.107*Math.max(0,527-z)*m*pinch]
}
function hands({positions:p,morphTargets}){
 const delta=morphTargets?.[0]?.positions
 for(let i=0;i<p.length;i+=3){
  if(p[i+2]<.39||p[i+2]>.543)continue
  const x=p[i]*1000,y=p[i+1]*1000,z=p[i+2]*1000
  const a=hand(x,y,z)
  if(delta){
   const b=hand(x+delta[i]*1000,y+delta[i+1]*1000,z+delta[i+2]*1000,true)
   for(let j=0;j<3;j++)delta[i+j]=(b[j]-a[j])*.001
  }
  for(let j=0;j<3;j++)p[i+j]=a[j]*.001
 }
}
// Sink the proximal rim under the head. The nares, outer bill and tip stay fixed.
function bill({positions:p,colors:c}){
 for(let i=0,k=0;i<p.length;i+=3,k+=4){
  const x=p[i]*1000,y=p[i+1]*1000,z=p[i+2]*1000
  if(y>168)continue
  const side=smooth((Math.abs(x)-26)/51),top=smooth((z-1080)/31)
  const edge=149+top*16-27*side+2*Math.sin(x*.48+z*.31)
  const w=smooth((edge-y)/32)
  p[i]*=1-.092*w
  p[i+1]-=.005*w
  p[i+2]-=.006*w*top
  const shade=1-.67*smooth((edge+6-y)/28)
  for(let d=0;d<3;d++)c[k+d]*=shade
 }
}
function cheek({positions:p}){
 for(let i=0;i<p.length;i+=3){
  const y=p[i+1]*1000,z=p[i+2]*1000
  const m=smooth((y-53)/43)*smooth((z-1026)/31)*smooth((1106-z)/28)
  p[i+1]+=.017*m
  p[i]*=1-.082*m
 }
}
function plumage(){
 let seed=76241
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const pos=[],norm=[],col=[],joint=[],weight=[],idx=[]
 // A cambered vane, with the rachis along the central row. The staggered
 // layers are bound to the rigid wrist or skull, never to the finger tips.
 function vane(bone,surface,base,warm){
  const offset=pos.length/3,rows=7,cols=5
  const tint=.68+.64*rand(),skew=rand()*.28-.14
  const point=(t,u)=>{
   const l=Math.max(.012,Math.sin(Math.PI*(.1+.9*t))**.72)
   return surface(t,l*u+skew*t,Math.sin(t*Math.PI)*(1-u*u),u)
  }
  for(let r=0;r<=rows;r++)for(let j=0;j<cols;j++){
   const t=r/rows,u=(j-2)/2,a=point(t,u)
   const b=point(t>.999?t-.003:t+.003,u),c=point(t,u+.003)
   const v=b.map((x,k)=>(x-a[k])*(t>.999?-1:1)),h=c.map((x,k)=>x-a[k])
   const n=[v[1]*h[2]-v[2]*h[1],v[2]*h[0]-v[0]*h[2],v[0]*h[1]-v[1]*h[0]]
   const sign=n.reduce((s,x,k)=>s+x*base[k],0)<0?-1:1
   const len=Math.hypot(...n)||1
   pos.push(...a.map(q=>q*.001));norm.push(...n.map(q=>q*sign/len))
   const f=tint*(.35+.68*t+.12*rand())*(j===2?1.52:j===0||j===4?.72:1)
   col.push(f*(.041+.15*warm),f*(.029+.034*warm),f*(.026+.004*warm),1)
   joint.push(bone,0,0,0);weight.push(255,0,0,0)
   if(r&&j){
    const q=offset+r*cols+j
    idx.push(q-6,q-1,q,q-6,q,q-5)
   }
  }
 }
 for(const s of [-1,1]){
  const bone=s<0?28:11
  for(let r=0;r<6;r++){
   const count=8+Math.floor(r*.7)
   for(let j=0;j<count;j++){
    const u=(j+.26+.45*rand())/count
    const y0=49+(30+r*2.9)*u,z0=558-10.7*r+rand()*5
    const length=22+rand()*10-8*Math.abs(u-.5)-3*(r===5),width=3.25+rand()*1.7
    const tint=rand()**2*(1-.095*r)
    vane(bone,(t,q,ridge)=>{
     const z=z0-length*t,y=y0+q*width+t*(1+7*u)
     const x=227+6*smooth((535-z)/38)-.010*(y-60)**2-.015*Math.max(0,y-88)**2
     return hand(s*(x-3+6*t+1.6*ridge),y,z)
    },[s,.32,0],tint)
   }
  }
  // Fine, short vanes where the cheek overlaps the lateral bill.
  for(let r=0;r<3;r++)for(let j=0;j<10;j++){
   const z0=1047+j*4.65+rand()*3,y0=79+10*r+rand()*4
   const length=21+rand()*10,width=3.1+rand()*2
   vane(5,(t,q,ridge)=>{
    const y=y0+length*t,z=z0+q*width+(.5-j/9)*t*5
    const x=86-.005*(z-1066)**2-.013*Math.max(0,z-1070)**2-.19*(y-92)
    return [s*(x-3+3.4*t+ridge),y,z]
   },[s,.22,0],rand()**4*.25)
  }
 }
 for(let r=0;r<2;r++)for(let j=0;j<19;j++){
  const x0=-44+4.9*j+2*rand(),y0=127+8*r-.006*x0*x0
  const len=13+9*rand(),width=3.5+1.4*rand()
  vane(5,(t,q,ridge)=>{
   const x=x0+q*width-x0*.09*t,y=y0+len*t
   const z=1126-.010*x*x-.38*(y-130)-3*t+1.7*ridge
   return [x,y,z]
  },[0,.3,1],rand()**3*.25)
 }
 return {name:'featherCoverts',data:{positions:new Float32Array(pos),normals:new Float32Array(norm),colors:new Float32Array(col),joints:new Uint8Array(joint),weights:new Uint8Array(weight),indices:new Uint16Array(idx)}}
}
export function refine(body){
 for(const {name,data} of body){
  if(name==='scales'||name==='grip')hands(data)
  if(name==='beak')bill(data)
  if(name==='featherCheek')cheek(data)
 }
 body.push(plumage())
}
