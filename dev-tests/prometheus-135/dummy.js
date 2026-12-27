import {Container3D,Mesh3D,SphereGeometry,Material3D} from '@pixi/3d'
import {skeleton} from '../../features/map/prometheus/rig-family.js'

export function mannequin(model){
 const node=new Container3D(),duck=model==='duck'
 const parts=[]
 function piece(baseColor,r,from,to=from,width=1,depth=1,dz=0){
  const mesh=node.addChild(new Mesh3D({geometry:new SphereGeometry({radius:1,widthSegments:24,heightSegments:16}),
   material:new Material3D({baseColor,roughness:.48,metallic:.17}),castShadow:true,receiveShadow:true}))
  parts.push((p,h,yaw)=>{
   if(from==='nose'||from==='jaw')mesh.rotation.y=yaw
   const a=p[from],b=p[to],v=b.map((x,i)=>x-a[i]),len=Math.hypot(...v)
   mesh.position.set(...a.map((x,i)=>x+.5*v[i]+(i===2?dz*h:0)))
   const radius=h*r
   mesh.scale.set(radius*width,len*.5+radius*(len?.39:1),radius*depth)
   if(len){
    const [x,y,z]=v.map(x=>x/len),n=Math.hypot(z,x,1+y)
    if(n<1e-8)mesh.quaternion.set(1,0,0,0)
    else mesh.quaternion.set(z/n,0,-x/n,(1+y)/n)
   }
  })
 }
 const bone=duck?0x76bdba:0xc9d7ea,joint=0xd09d55,dark=0x203846
 piece(bone,.077,'pelvis','shoulder',1.45,1.05)
 piece(dark,.062,'pelvis','pelvis',1.6,1.16)
 piece(joint,.037,'shoulder','neck')
 piece(bone,duck?.083:.068,'head','head',.88,.96)
 piece(joint,duck?.019:.014,'nose','nose',duck?3:1,duck?3.5:1)
 if(duck)piece(joint,.01,'jaw','jaw',5,6)
 for(let i=0;i<2;i++){
  piece(bone,.032,'shoulder','arm'+i)
  piece(dark,.01,'eye'+i)
  for(const [a,b,r] of [['arm','elbow',.034],['elbow','wrist',.028],['hip','knee',.047],['knee','ankle',.035]])
   piece(bone,r,a+i,b+i)
  for(const [a,r] of [['arm',.038],['elbow',.026],['wrist',.029],['knee',.034]])
   piece(joint,r,a+i)
  piece(dark,duck?.0525:.045,'ankle'+i,'ankle'+i,duck?1.32:.84,1.92,.034)
 }
 return {node,pose(frame){const p=skeleton(frame);for(const place of parts)place(p,frame.body.family.height,frame.gait?.look||0)},
  destroy(){node.destroy({children:true,geometry:true,material:true})}}
}
