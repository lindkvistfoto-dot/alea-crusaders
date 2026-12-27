// Canonical coordinates in metres, +Y up, +Z forward. Rest proportions
// are fractions of standing height. No costume, weapon or actor clock here.
import {combatStep} from './combat-walk.js'
import {hinge} from './anatomy.js'

export const families=Object.freeze({
 humanoid:Object.freeze({name:'HUMANOID 01',height:1.8,hip:.514,shoulder:.814,ankle:.045,
  hipWidth:.059,arm:.334,shoulderWidth:.109,head:.068,neck:.065,step:.25,lift:.048}),
 duck:Object.freeze({name:'DUCK 01',height:1.2,hip:.477,shoulder:.728,ankle:.0525,
  hipWidth:.063,arm:.30,shoulderWidth:.119,head:.083,neck:.133,step:.235,lift:.041})
})
// Native palettes keep their original joint order and inverse binds.
// A family can drive multiple skins without renumbering hair or cloth bones.
export const skins=Object.freeze({
 astrid:Object.freeze({family:'humanoid',height:1.9,joints:76}),
 lyra:Object.freeze({family:'humanoid',height:1.8,joints:160}),
 evalin:Object.freeze({family:'duck',height:1.2,joints:68})
})
export function individual(id,options={}){
 const skin=Object.hasOwn(skins,id)?skins[id]:null
 const key=skin?.family??id
 if(!Object.hasOwn(families,key))throw RangeError('Okänd riggfamilj')
 const family=families[key],source=skin?.height??family.height
 const {height=source,width=1,depth=1}=options
 if(![height,width,depth].every(x=>Number.isFinite(x)&&x>0))throw RangeError('Ogiltiga kroppsmått')
 const k=height/source
 return {id,key,family,skin,height,width,depth,scale:[width*k,k,depth*k]}
}

// One shared motion in body lengths. A skin consumes the same contacts in
// its own local metres before its parent transform scales the whole pose.
export function motion(body,t,action='idle',mirror=false){
 if(!Number.isFinite(t)||!['idle','ready','walk','scan'].includes(action))throw RangeError('Ogiltig rörelse')
 const {family:f,height,scale}=body
 const phase=action==='walk'?t*1.25:.25+.042*Math.sin(Math.PI*t/2)
 const weight=action==='idle'?0:action==='walk'?1:.72
 const look=action==='scan'?.43*Math.sin(t*Math.PI/2):0
 const localHeight=height/scale[1],stride=f.step*localHeight
 const gait=weight?{phase,weight,look,stride:action==='walk'?stride:0}:null
 if(gait){
  // Both feet stay planted outside locomotion.
  gait.contacts=[0,.5].map(d=>{
   const step=action==='walk'?combatStep(phase+d+(mirror?.5:0),stride):{z:0,lift:0,roll:0}
   return {...step,rise:step.lift*f.lift*localHeight}
  })
 }
 return {body,t,action,mirror,gait}
}

export function bind(frame){
 const {body,t,mirror,gait}=frame
 const p={id:body.id,model:body.id,x:0,y:0,r:1,t:0,angle:0,life:{time:t},
  kit:mirror?'left-dual':'right-dual',kind:'miss',bodyScale:body.scale}
 if(!body.skin){
  p.data=frame
  if(mirror)p.bodyScale=[-body.scale[0],...body.scale.slice(1)]
 }
 else if(body.id==='astrid')p.gait=gait
 else if(body.id==='lyra')p.data={clip:'idle',t:t%5,mirror,gait}
 else p.data={clip:0,t,armed:true,mirror,gait,evalin134:true}
 return p
}

// Neutral skeleton. Solve knees and elbows about explicit poles. The
// native meshes use their authored hinges instead, with these same targets.
export function skeleton({body,t,mirror,gait}){
 const f=body.family,h=f.height,w=gait?.weight||0
 const a=2*Math.PI*((gait?.phase||0)+(mirror?.5:0))
 const sway=w*.024*Math.sin(a),sink=w*(.022+.008*Math.cos(a*2))
 const pelvis=[sway,f.hip-sink,0],shoulder=[sway,f.shoulder-sink,.035*w]
 const neck=[sway,shoulder[1]+f.neck,shoulder[2]+.012]
 const head=[sway,1-f.head-sink,neck[2]+.006]
 const points={pelvis,shoulder,neck,head}
 const yaw=gait?.look||0
 const duck=body.key==='duck'
 const offset=(p,x,y,z)=>[p[0]+x*Math.cos(yaw)+z*Math.sin(yaw),p[1]+y,p[2]+z*Math.cos(yaw)-x*Math.sin(yaw)]
 points.nose=offset(head,0,-.013,duck?.14:.067)
 if(duck)points.jaw=offset(head,0,-.036-.003*Math.sin(3*t),.135)
 for(let i=0;i<2;i++){
  const s=i?-1:1,c=gait?.contacts[i]
  const hip=[sway+s*f.hipWidth,pelvis[1],0]
  const ankle=[s*(f.hipWidth+.021),f.ankle+(c?.rise||0)/h,(c?.z||0)/h]
  const leg=f.hip-f.ankle+.009
  const knee=hinge(hip,ankle,[s*.11,.25,.5],leg*.49,leg*.51)
  const arm=[shoulder[0]+s*f.shoulderWidth,shoulder[1],shoulder[2]]
  const wrist=[arm[0]+s*.035,arm[1]-f.arm*(.97-.36*w),arm[2]+w*(.162-.043*s*Math.cos(a))]
  const elbow=hinge(arm,wrist,[s*.4,.47,-.25],f.arm*.51,f.arm*.49)
  Object.assign(points,{['hip'+i]:hip,['knee'+i]:knee,['ankle'+i]:ankle,['arm'+i]:arm,
   ['elbow'+i]:elbow,['wrist'+i]:wrist,['eye'+i]:offset(head,s*(duck?.045:.025),.008,duck?.058:.048)})
 }
 for(const p of Object.values(points))for(let j=0;j<3;j++)p[j]*=h
 return points
}
