// Canonical, actor-independent armature. +Y up, +Z forward, +X anatomical left.
// Solve in standing-height units. World points, sockets and palettes use metres.
import {individual,motion} from './rig-family.js'
import {hinge} from './anatomy.js'

const {sin,cos,hypot,min,max,PI}=Math
const add=(a,b,k=1)=>a.map((v,i)=>v+k*b[i])
const sub=(a,b)=>add(a,b,-1)
const mul=(a,k)=>a.map(x=>x*k)
const mix=(a,b,t)=>add(a,sub(b,a),t)
const dot=(a,b)=>a.reduce((r,x,i)=>r+x*b[i],0)
const cross=([x,y,z],[i,j,k])=>[y*k-z*j,z*i-x*k,x*j-y*i]
const unit=a=>mul(a,1/(hypot(...a)||1))
const clamp=x=>max(0,min(1,x))
const X=[1,0,0],Y=[0,1,0],Z=[0,0,1]
const flat=a=>[cos(a),0,-sin(a)]
const circle=(a,b,q)=>add(mul(a,cos(q)),b,sin(q))
export const fingers=['thumb','index','middle','ring','little']
export const actions=['idle','ready','walk','bend','turn','reach','grip','staff']
export const gestures=['auto','open','fist','point','fan','custom']
export function createBody(id,{height,width=1,arm=1,leg=1}={}){
 const b=individual(id,{height,width})
 for(const k of [arm,leg,width])if(!Number.isFinite(k)||k<.8||k>1.2)throw RangeError('Ogiltig proportion')
 return {...b,arm,leg}
}
function solve(root,goal,pole,length,ratio){
 const delta=sub(goal,root)
 const reach=max(Math.abs(2*ratio-1)*length+.0001,min(hypot(...delta),length-.0001))
 const end=add(root,unit(delta),reach)
 return [hinge(root,end,pole,length*ratio,length*(1-ratio)),end]
}
function hand(p,joint,tip,sockets,side,s,wrist,forward,twist,gesture,curls,closing,staff,duck){
 const F=unit(forward),up=unit(cross(F,X)),U=circle(up,cross(F,up),twist*s)
 const P=mul(cross(U,F),-s)
 const at=(f,u=0,v=0)=>add(add(add(wrist,F,f),U,u),P,v)
 const palm=side+'palm',size=duck?1.09:1
 const k=(f,u,v)=>at(f*size,u*size,v*size)
 joint(palm,side+'wrist',k(.019,0,0))
 const shaft=k(.046,0,.015)
 sockets[side+'grip']={position:shaft,axis:U,forward:F,radius:.008*size}
 const curl=fingers.map((_,i)=>{
  if(staff)return 1
  if(gesture==='custom')return clamp(curls[i])
  if(gesture==='point')return i===1?0:i===0?.45:1
  if(gesture==='open'||gesture==='fan')return 0
  return gesture==='fist'?1:closing
 })
 const lift=gesture==='fan'?1:0
 for(let i=1;i<=4;i++){
  const name=side+fingers[i],u=(2.5-i)*.0113
  const factor=[0,.97,1,.94,.81][i],w=curl[i]
  const spread=(2.4-i)*(.048+.152*lift)*(1-w)
  const base=k(.011,u*.72,-.001)
  joint(name+'Base',palm,base)
  let a=k(.043-(i===4?.004:0),u,.001+(staff?0:max(0,i-2)*.001*w))
  const lengths=[.021,.014,.011],angles=[1.32,3.02,4.19]
  for(let n=0;n<3;n++){
   joint(name+n,n?name+(n-1):name+'Base',a)
   let theta=.038*(n+1)+w*(angles[n]-.038*(n+1))
   if(staff){
    // Each phalanx follows the forward tangent of a cylinder expanded
    // by the radius of that phalanx. Recompute for each finger length.
    const delta=sub(a,shaft),x=dot(delta,F),y=dot(delta,P)
    const radius=(.008+.0049*(1-.07*n))*size
    theta=Math.atan2(y,x)+PI/2+Math.acos(min(1,radius/hypot(x,y)))
   }
   const tangent=circle(circle(F,U,spread),P,theta)
   a=add(a,tangent,lengths[n]*factor*size)
  }
  tip(name+'Tip',name+'2',a)
 }
 // Opposition swings the first metacarpal across the palm; two phalanges
 // then flex toward the index. Thumb motion is independent of the four rays.
 const t=curl[0],name=side+'thumb'
 let a=k(.006,.011,.002)
 const open=[[.52,.83,.21],[.72,.66,.23],[.87,.45,.21]]
 const folded=staff?[[.55,.16,.82],[.70,-.47,.53],[.9,-.44,.015]]:[[.5,.1,.86],[.72,-.61,.34],[.48,-.87,-.08]]
 for(let n=0;n<3;n++){
  joint(name+n,n?name+(n-1):palm,a)
  const [f,u,v]=unit(mix(open[n],folded[n],t))
  a=add(a,add(add(mul(F,f),U,u),P,v),size*[.019,.016,.013][n])
 }
 tip(name+'Tip',name+'2',a)
}
export function sampleBody(body,t,{action='idle',gesture='auto',curls=[.3,.3,.3,.3,.3],side='right',roll=0,isolated=false}={}){
 if(!actions.includes(action)||!gestures.includes(gesture)||!['right','left'].includes(side)||
   !Number.isFinite(roll)||curls.length!==5||!curls.every(Number.isFinite))throw RangeError('Ogiltig pose')
 const f=body.family,duck=body.key==='duck',height=body.height
 const walking=action==='walk',staff=action==='staff',handTest=action==='grip'
 const frame=motion(body,t,walking?'walk':'idle')
 const phase=2*PI*(frame.gait?.phase||0),breath=sin(t*PI/2),cycle=.5-.5*cos(PI*t/2)
 const guard=action==='ready'||staff,flex=action==='bend'?cycle:0
 const yaw=action==='turn'?.77*breath:walking?.115*cos(phase):guard?-.16:0
 const sway=walking?.024*sin(phase):guard?.012*breath:.004*breath
 const pitch=.018+.42*flex+(guard?.13:walking?.09:0)
 const p={},joints=[],tips=[],sockets={}
 const joint=(name,parent,point)=>{p[name]=point;joints.push({name,parent});return point}
 const tip=(name,parent,point)=>{p[name]=point;tips.push({name,parent})}
 const leg=(f.hip-f.ankle+.009)*body.leg
 const hipY=f.ankle+leg-.009
 const feet=[]
 let y=hipY-(walking?.022+.007*cos(2*phase):guard?.047+.008*breath:.002)-flex*.135
 const back=-.09*flex-(guard?.025:0)
 for(let i=0;i<2;i++){
  const s=i?-1:1,step=frame.gait?.contacts[i],lead=side==='right'?-s:s
  const z=step?step.z/f.height:guard?.097*lead:0
  const ankle=[s*(f.hipWidth*body.width+(guard?.048:.018)),f.ankle+(step?.rise||0)/f.height,z]
  const hip=add([sway,0,back],flat(-yaw*.43),s*f.hipWidth*body.width)
  y=min(y,ankle[1]+Math.sqrt(max(0,(leg-.0003)**2-(hip[0]-ankle[0])**2-(hip[2]-ankle[2])**2)))
  feet.push({s,hip,ankle,tilt:step?.roll||0})
 }
 let spine=joint('pelvis',null,[sway,y,back]),parent='pelvis'
 const trunk=f.shoulder-hipY
 for(const [name,part,k] of [['lumbar',.25,.25],['thorax',.31,.75],['chest',.29,1],['sternum',.15,1]]){
  const axis=circle(Y,[sin(yaw*k),0,cos(yaw*k)],pitch*k+.011*breath)
  spine=joint(name,parent,add(spine,axis,part*trunk));parent=name
 }
 const neck=joint('neck','sternum',add(spine,circle(Y,Z,.13+pitch*.5),f.neck*.56))
 const nape=joint('nape','neck',add(neck,circle(Y,Z,.07+pitch*.2),f.neck*.44))
 const head=joint('head','nape',add(nape,Y,1-f.head-f.shoulder-f.neck))
 const gaze=action==='turn'?yaw*1.63:guard?-.1:0
 const face=[sin(gaze),0,cos(gaze)]
 tip('nose','head',add(add(head,face,duck?.132:.062),Y,-.014))
 if(duck)joint('jaw','head',add(add(head,face,.125),Y,-.033-.003*breath))
 for(const {s,hip,ankle,tilt} of feet){
  const label=s===1?'left':'right',prefix=label+'.',active=label===side
  const J=(n,a,v)=>joint(prefix+n,a.startsWith('@')?a.slice(1):prefix+a,v)
  hip[1]=y
  const [knee]=solve(hip,ankle,duck?[hip[0],.27,.64]:[s*.165,.27,.54],leg,.49)
  J('hip','@pelvis',hip);J('thigh','hip',mix(hip,knee,.54));J('knee','thigh',knee)
  J('shin','knee',mix(knee,ankle,.5));J('ankle','shin',ankle)
  const foot=(x,z,dy)=>add(add(ankle,X,x),circle(Z,Y,-tilt),z).map((v,i)=>i===1?v+dy:v)
  const ball=J('ball','ankle',foot(0,.049,-f.ankle+.013))
  tip(prefix+'heel',prefix+'ankle',foot(0,-.019,-f.ankle+.017))
  const count=duck?3:5
  for(let j=0;j<count;j++){
   const ray='toe'+j,x=(j-(count-1)/2)*s*(duck?.034:.012)
   let a=add(ball,X,x),prev='ball'
   const pieces=duck?3:j?3:2
   for(let n=0;n<pieces;n++){
    J(ray+n,prev,a);prev=ray+n
    const direction=unit([x*(duck?11:3),-tilt*.6-.058,1])
    a=add(a,direction,(duck?.078:.043-j*.0036)/pieces)
   }
   tip(prefix+ray+'Tip',prefix+prev,a)
  }
  const reach=body.arm*f.arm
  const lift=handTest?1:active&&action==='reach'?cycle:flex*.73
  const collar=J('clavicle','@sternum',add(spine,flat(yaw),s*.022))
  const shoulder=J('shoulder','clavicle',add(add(collar,flat(yaw),s*(f.shoulderWidth*body.width-.022)),Y,.015*lift))
  const swing=walking?-s*.115*cos(phase):0
  const local=[s*(.038+.026*flex),guard?-.172:-reach*.968,guard?.22+s*.04:.028+swing]
  const target=add(shoulder,mix(local,[s*.055,-.075,reach*(handTest?.78:.97)],lift))
  const [elbow,wrist]=solve(shoulder,target,add(shoulder,[s*.19,-.37,-.21]),reach,.52)
  J('upperArm','shoulder',mix(shoulder,elbow,.51));J('elbow','upperArm',elbow)
  J('forearm','elbow',mix(elbow,wrist,.55));J('wrist','forearm',wrist)
  const forward=unit(mix(unit(sub(wrist,elbow)),Z,guard?.62:lift*.72))
  const close=handTest?cycle:guard?.53:walking?.26:.14
  hand(p,joint,tip,sockets,prefix,s,wrist,forward,active?roll:0,
   active?gesture:'auto',curls,close,staff&&active,duck)
  tip(prefix+'eye','head',add(add(head,face,duck?.056:.051),flat(gaze),s*(duck?.046:.024)))
 }
 for(const key of Object.keys(p))p[key]=mul(p[key],height)
 for(const socket of Object.values(sockets)){socket.position=mul(socket.position,height);socket.radius*=height}
 return {points:p,joints,tips,sockets,height,duck,gaze,side,staff,isolated}
}

// Export rigid transforms for skin binding. A joint aims down its first
// child, with an explicit reference plane for each hand and limb.
export function matrices(pose){
 const {points:p,joints,tips,sockets}=pose,child=new Map(),index=new Map()
 for(const {parent,name} of [...joints,...tips])if(!child.has(parent))child.set(parent,name)
 const world=new Float32Array(joints.length*16),parents=new Int16Array(joints.length)
 for(const [i,{name,parent}] of joints.entries()){
  index.set(name,i);parents[i]=parent===null?-1:index.get(parent)
  const next=child.get(name),origin=p[name]
  const prefix=name.split('.')[0]+'.',socket=sockets[prefix+'grip']
  const finger=/thumb|index|middle|ring|little/.test(name)
  const palm=/palm|wrist/.test(name)
  let axis=palm?socket.forward:unit(next?sub(p[next],origin):sub(origin,p[parent]))
  if(name==='head')axis=Y
  if(name.endsWith('ball'))axis=unit(sub(origin,p[prefix+'ankle']))
  let guide=finger||palm?socket.axis:X
  if(name==='pelvis')guide=unit(sub(p['left.hip'],p['right.hip']))
  if(['chest','sternum','thorax'].includes(name))guide=unit(sub(p['left.shoulder'],p['right.shoulder']))
  if(name.endsWith('clavicle'))guide=Y
  if(name.includes('thumb'))guide=socket.forward
  if(name.endsWith('forearm'))guide=unit(add(socket.axis,unit(cross(socket.forward,X))))
  if(name==='head')guide=flat(pose.gaze)
  if(Math.abs(dot(axis,guide))>.995)guide=Math.abs(axis[2])<.9?Z:Y
  const z=unit(cross(guide,axis)),x=cross(axis,z)
  world.set([...x,0,...axis,0,...z,0,...origin,1],i*16)
 }
 return {world,parents,index}
}

// Column-major world * inverse(rest), shared by all skins bound to this rig.
export function skinPalette(rest,current){
 if(rest.index.size!==current.index.size)throw RangeError('Fel riggfamilj')
 const a=rest.world,b=current.world,result=new Float32Array(a.length)
 for(const [name,i] of rest.index){
  if(current.index.get(name)!==i)throw RangeError('Fel ledordning')
  const k=16*i
  for(let row=0;row<3;row++){
   let t=b[k+12+row]
   for(let col=0;col<3;col++){
    let v=0
    for(let d=0;d<3;d++)v+=b[k+4*d+row]*a[k+4*d+col]
    result[k+4*col+row]=v;t-=v*a[k+12+col]
   }
   result[k+12+row]=t
  }
  result[k+15]=1
 }
 return result
}
