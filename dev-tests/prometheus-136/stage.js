import {Application} from 'pixi.js'
import {View3D,Container3D,Mesh3D,SphereGeometry,CylinderGeometry,Material3D,DirectionalLight} from '@pixi/3d'
import {sampleBody,createBody,fingers} from '../../features/map/prometheus/anatomy-136.js'

const add=(a,b,k=1)=>a.map((x,i)=>x+k*b[i])
const sub=(a,b)=>add(a,b,-1)
const mix=(a,b,t)=>add(a,sub(b,a),t)
const {PI,sin,cos,hypot}=Math
function model(view,id){
 const duck=id==='duck',root=view.root.addChild(new Container3D())
 const shell=duck?0x79c6be:0xe9e3d3,gold=0xd1984a,ink=0x273b4a,trim=0x597282
 const ball=new SphereGeometry({widthSegments:20,heightSegments:14})
 const rod=new CylinderGeometry({radiusTop:1,radiusBottom:1,height:2,radialSegments:24})
 const mats=new Map(),pool=[]
 let cursor=0
 function shape(color,geo=ball){
  if(!mats.has(color))mats.set(color,new Material3D({baseColor:color,roughness:color===gold?.29:.46,metallic:color===gold?.65:.16}))
  const material=mats.get(color)
  const m=pool[cursor]??=root.addChild(new Mesh3D({material,geometry:geo}))
  cursor++;m.visible=true
  if(m.material!==material)m.material=material
  if(m.geometry!==geo)m.geometry=geo
  return m
 }
 function oval(a,x,y,z,color,angle=0){
  const m=shape(color)
  m.position.set(...a);m.scale.set(x,y,z);m.rotation.set(0,angle,0)
 }
 function link(a,b,r,color,stick=false){
  const v=sub(b,a),l=hypot(...v)
  if(l<1e-8)return
  const m=shape(color,stick?rod:ball)
  m.position.set(...mix(a,b,.5))
  m.scale.set(r,l*.5+(stick?0:r*.5),r)
  const [x,y,z]=v.map(x=>x/l),n=hypot(z,x,1+y)
  if(n<1e-7)m.quaternion.set(1,0,0,0)
  else m.quaternion.set(z/n,0,-x/n,(1+y)/n)
 }
 function draw(b,t,o,x){
  cursor=0
  const pose=sampleBody(b,t,o),{points:p,height:h,side,gaze}=pose
  const wire=o.bones
  const dot=(a,r,c=gold)=>oval(a,r*h,r*h,r*h,c)
  const beam=(a,b,r,c=shell,stick=false)=>link(a,b,r*h,c,stick)
  const e=(a,x,y,z,c=shell,angle=0)=>oval(a,x*h,y*h,z*h,c,angle)
  const shift=(a,x,y,z)=>add(a,[x,y,z],h)
  const origin=o.isolated?p[side+'.wrist']:[0,0,0]
  root.position.set(x,0,0)
  if(o.isolated){
   const sign=side==='right'?1:-1
   // The inspection camera follows the unrolled wrist. Preserve the
   // sampled armature and show pronation around that wrist axis.
   const socket=pose.sockets[side+'.grip']
   const [x,y,z]=socket.forward,L=hypot(y,z)
   const transform=([a,b,c])=>[sign*(b*z-c*y)/L,a*x+b*y+c*z,sign*(a*L-x*(b*y+c*z)/L)]
   for(const name in p)p[name]=transform(sub(p[name],origin))
   socket.position=transform(sub(socket.position,origin))
   socket.axis=transform(socket.axis)
  }else{
   if(!wire){
    e(p.pelvis,.092*b.width,.054,.063,ink)
    e(mix(p.pelvis,p.lumbar,.68),.068*b.width,.075,.056,trim)
    e(mix(p.thorax,p.chest,.53),.109*b.width,.099,.071)
    e(p.thorax,.092*b.width,.066,.065)
    e(p.head,duck?.076:.054,duck?.083:.068,duck?.08:.059,shell,gaze)
    e(p.nose,duck?.057:.009,duck?.015:.013,duck?.067:.012,gold,gaze)
    if(duck)e(p.jaw,.052,.009,.061,gold,gaze)
    for(const s of ['left.','right.'])dot(p[s+'eye'],duck?.0105:.0075,ink)
    beam(p.sternum,p.nape,.031,ink)
    beam(p.nape,p.head,.026)
   }
   for(const key of ['lumbar','thorax','chest','sternum','neck','nape','head']){
    const parent=pose.joints.find(j=>j.name===key).parent
    beam(p[parent],p[key],wire?.006:.014,ink,true);dot(p[key],wire?.012:.017)
   }
   if(wire){
    dot(p.pelvis,.017);beam(p.head,p.nose,.005)
    if(duck)beam(p.head,p.jaw,.004)
   }
   for(const prefix of ['left.','right.']){
    const at=k=>p[prefix+k]
    for(const [a,b,r] of [['clavicle','shoulder',.028],['shoulder','elbow',.034],['elbow','wrist',.026],['hip','knee',.048],['knee','ankle',.034],['ankle','ball',.024],['ankle','heel',.019]]){
     beam(at(a),at(b),wire?.005:r,wire?shell:a==='ankle'?ink:shell,wire)
    }
    beam(p.sternum,at('clavicle'),.007)
    beam(p.pelvis,at('hip'),.009)
    for(const [a,r] of [['clavicle',.014],['shoulder',.035],['elbow',.024],['hip',.033],['knee',.03],['ankle',.021],['ball',.012]])
     dot(at(a),wire?.011:r)
    if(!wire){
     e(at('heel'),.027,.017,.024,ink)
     e(at('ball'),duck?.054:.035,.013,.024,trim)
     if(duck){
      // Web follows the three rays as the foot rolls.
      for(let j=0;j<2;j++)for(let n=0;n<3;n++){
       const a=at("toe"+j+n),b=at("toe"+(j+1)+n)
       e(mix(a,b,.5),.024+n*.005,.005,.021,trim)
      }
     }
    }else for(const k of ['upperArm','forearm','thigh','shin'])dot(at(k),.007,trim)
    for(let j=0;j<(duck?3:5);j++){
     const n='toe'+j,count=duck?3:j?3:2
     beam(at('ball'),at(n+0),.004,trim)
     for(let i=0;i<count;i++){
      const a=at(n+i),b=at(n+(i===count-1?'Tip':i+1))
      beam(a,b,duck?.008:.005,wire?shell:ink)
      dot(a,wire?.004:.0048)
     }
    }
   }
   link([0,-.013,0],[0,-.002,0],h*.253,ink,true)
   link([0,-.018,0],[0,-.013,0],h*.253,gold,true)
  }
  for(const name of o.isolated?[side]:['left','right']){
   const prefix=name+'.',at=k=>p[prefix+k]
   const size=duck?1.09:1
   dot(at('wrist'),.012*size)
   beam(at('wrist'),at('palm'),.010*size,ink)
   if(o.isolated)beam(at('wrist'),[0,-h*.051,0],.014*size,trim,true)
   for(const finger of fingers){
    const thumb=finger==='thumb',r=(thumb?.0059:.0049)*size
    if(!thumb){
     beam(at('wrist'),at(finger+'Base'),wire?.0018:r,trim)
     beam(at(finger+'Base'),at(finger+0),wire?.002:r*1.36,wire?shell:trim,wire)
     dot(at(finger+'Base'),wire?.003:r*.88)
    }else beam(at('wrist'),at('thumb0'),r,trim)
    for(let i=0;i<3;i++){
     const a=at(finger+i),b=at(finger+(i===2?'Tip':i+1))
     beam(a,b,wire?.0018:r*(1-.07*i),shell,wire)
     dot(a,wire?.0032:r*.86)
    }
   }
   if(name===side&&pose.staff){
    const {position,axis,radius}=pose.sockets[prefix+'grip']
    const length=h*(o.isolated?.082:.25)
    link(add(position,axis,-length),add(position,axis,length),radius,0x85482a,true)
    for(const d of [-1,1])link(add(position,axis,d*length),add(position,axis,d*(length-.005*h)),radius*1.06,gold,true)
   }
  }
  for(let i=cursor;i<pool.length;i++)pool[i].visible=false
  return pose
 }
 return {root,draw}
}

export async function studio(host){
 let app,backend
 for(const preference of ['webgpu','webgl']){
  if(preference==='webgpu'&&!navigator.gpu)continue
  try{
   app=new Application()
   await app.init({preference:[preference],width:1100,height:940,autoStart:false,antialias:true,
    backgroundAlpha:0,preserveDrawingBuffer:true,powerPreference:'high-performance'})
   backend=app.renderer.gpu?'WebGPU':'WebGL 2'
   break
  }catch(err){if(preference==='webgl')throw err}
 }
 const view=new View3D({autoResize:true,cull:'off',toneMapping:'aces',
  environment:{skyColor:0xe1ecff,groundColor:0x9b775d,intensity:.75}})
 for(const [color,intensity,x,y,z] of [[0xffe6c6,3,-3,4,3],[0xc1dbff,1.3,4,1,1],[0xb1e5ff,3.8,1,3,-3]]){
  const l=view.root.addChild(new DirectionalLight({color,intensity}))
  l.position.set(x,y,z);l.lookAt({x:0,y:0,z:0})
 }
 app.stage.addChild(view)
 host.replaceChildren(app.canvas)
 const models={humanoid:model(view,'humanoid'),duck:model(view,'duck')}
 return {backend,draw(o,t){
  const pair=o.id==='pair',counts=[]
  let h=0
  for(const [id,m] of Object.entries(models)){
   m.root.visible=pair||id===o.id
   if(!m.root.visible)continue
   const body=createBody(id,pair?{}:o)
   const result=m.draw(body,t,o,pair?(id==='duck'?.59:-.51):0)
   counts.push(result.joints.length);h=Math.max(h,body.height)
  }
  const pitch=o.pitch*PI/180,yaw=o.yaw*PI/180
  const mid=o.isolated?.035*h:h*.49,span=(o.isolated?.161*h:(pair?2.36:Math.max(h,o.id==='duck'?1.2:1.8)*1.22))/o.zoom
  const D=o.isolated?h*.45:5.4
  view.camera.usePerspective(360/PI*Math.atan(span/(2*D)),.005,16)
  view.camera.position.set(D*sin(yaw)*cos(pitch),mid+D*sin(pitch),D*cos(yaw)*cos(pitch))
  view.camera.lookAt({x:0,y:mid,z:0})
  app.render()
  return counts
 }}
}
