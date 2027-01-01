import {Mesh3D} from '@pixi/3d'
import {buildSurfaces} from '../ally-surface.js'
import {assets} from './load.js'
import {compactHairMaterial} from './hair.js'
import {makeMaterial} from './shader.js'
import {performer,dm,floor} from './motion.js'
import {preparation} from '../ma01c.js'
import {hitPulse} from '../hit-zone-pulse.js'
import {createPreparationMotion} from '../ma01c-motion.js'

// Preserve the combat skeleton for hit anchors, movement and the equipped
// staff. The portrait uses its original dual-quaternion weights and MA01C.
export async function createLyra({rig,profile,signal,sharedModel,upload,actorSkin,addSurface,castingHand}){
 const source=assets(sharedModel,signal)
 const tier=profile.lyraTier
 const actor=actorSkin(rig.info.n),{node}=actor
 const textures=new Set(),mats=new Set(),materials=new Map(),meshes=[]
 const pose40=createPreparationMotion(rig)
 let effect,scale=1
 function destroy(){
  effect?.destroy()
  actor.destroy()
  for(const mat of mats)if(!mat.destroyed)mat.destroy()
  for(const tex of textures)tex.destroy(true)
 }
 try{
  const clip=await source.motion()
  const motion=performer(clip)
  textures.add(motion.texture)
  const maps=[]
  for(const key of ['agx','glint','outer']){
   const tex=await source.image(key)
   textures.add(tex);maps.push(tex)
  }
  await source.build(tier,(g,id,radius)=>{
   let mat=materials.get(id)
   if(!mat){
    mat=makeMaterial(id,motion.texture,...maps,tier==='maxi'?'full':'weft',true,true)
    materials.set(id,mat);mats.add(mat)
   }
   if(g.hairData){
    textures.add(g.hairData.texture)
    mat=compactHairMaterial(g,mat);mats.add(mat)
   }
   scale=radius
   const mesh=new Mesh3D({geometry:g,material:mat,castShadow:id!=='glass'&&id!=='hair',receiveShadow:false})
   mesh.label='131/'+id
   meshes.push(mesh)
   node.addChild(mesh)
  },profile)
  // The rig packer appends the staff as one contiguous indexed range.
  const {num,palmOrigin,staff}=rig.info
  const start=rig.attributes[3].findIndex((bone,i)=>i%4===0&&bone===staff)/4
  let from=num
  while(from>0&&rig.faces[from-1]>=start)from--
  if(start<0||from===num||from%3)throw Error('Lyra · stav saknas')
  // Keep the existing MAX wood, gold and gemstone finish. Split just the
  // staff on its original joint, without decoding another full body.
  const parts=buildSurfaces('lyra',{...rig,info:{...rig.info,body:from}},true,true)
  if(!parts?.length)throw Error('Lyra · stavmaterial saknas')
  actor.key='lyra';actor.max=true
  const staffMeshes=parts.map(part=>{
   const mesh=addSurface(actor,part)
   mesh.label='131/staff/'+part.name
   return mesh
  })
  const hand=palmOrigin&&castingHand(node,rig.info)
  const pulse=profile.camera2?hitPulse(meshes,false,true):null
  await upload?.(node)
  signal.throwIfAborted()
  function prepareFire(){
    effect??=preparation(node,rig,profile,signal,actorSkin);
    effect.warm();
    return effect;
  }
  let receiver,heat
  function pose(frame,marker={},rect={}){
   const {clip,t,mirror,preparation:prep}=frame
   const rows=rig.sample(clip,t,frame)
   const hands=motion.pose(rows,prep,mirror,frame.ground)
   if(prep){
    pose40(prep.age,rows)
    effect??=preparation(node,rig,profile,signal,actorSkin)
   }
   for(const mesh of staffMeshes)mesh.visible=!prep
   if(frame.failure)effect??=preparation(node,rig,profile,signal,actorSkin)
   actor.update(rows,mirror)
   hand?.(rows,prep?{angle:frame.angle}:frame,marker)
   effect?.update(frame,rows,marker,hands)
   const source=marker.preparation||marker.hand||[0,0,0]
   const side=mirror?-1:1,cy=Math.cos(node.rotation.y),sy=Math.sin(node.rotation.y)
   const age=prep?.age??t,phase=age%6/6,angle=phase*Math.PI*2
   const pulse=1+.057*Math.sin(19*angle+.65)+.048*Math.sin(9*angle)+.035*Math.cos(33*angle+1)+.059*Math.sin(4*angle)
   const k=Math.max(0,Math.min(1,(age-.09)/.38))
   const fire=prep?(prep.kind==='wall'?34:27)*pulse*k*k*(3-2*k):clip==='fire'?12*(frame.charge||0):0
   const {cam,timeOfDay}=rect
   const dark=timeOfDay==='night',dusk=timeOfDay==='evening'||timeOfDay==='dawn'
   // The studio key is relative to the face, independent of the map sun
   // used for cast shadows. Match 131 at 24 degrees in morning light.
   const key=(dusk?54:24)*Math.PI/180*(timeOfDay==='evening'||timeOfDay==='afternoon'?-1:1)
   const x=(cam?.tx??0)*(cam?.c??.17365),z=(cam?.tz??1)*(cam?.c??.17365)
   const params={angle,follow:1+3*(frame.failure?.flash||0),radiusScale:scale,side139:side,cy,sy,
    ex:(x*cy-z*sy)*side,ey:cam?.s??.98481,ez:x*sy+z*cy,
    lx:source[0]*side/dm,ly:source[1]/dm+floor,lz:source[2]/dm,flame:fire,
    sky:dark?.33:dusk?.64:1,keyGain:dark?.29:dusk?.84:1.55,
    sideGain:dark?.11:dusk?.29:.43,rimGain:dark?.53:.82,
    sunX:Math.sin(key)*side,sunZ:Math.cos(key),
    exposure0:1,hairGain:1,faceGain:1,weaveGain:1,eyeGain:1}
   for(const mat of mats)Object.assign(mat.data,params)
   receiver=prep||frame.failure||frame.charge?null:params
   heat=0
  }
  // The battle shader has one calibrated fire lobe in studio coordinates.
  // Borrow it for the strongest visible elemental when the hand is free.
  // pose() resets all uniforms before each draw, including on slot reuse.
  function reflectFire(source,scale){
   if(!receiver)return
   const x=source.x-node.position.x,y=source.y-node.position.y,z=source.z-node.position.z
   const reach=3.45*scale
   const falloff=1-(x*x+(y-1.25)**2+z*z)/(reach*reach)
   if(!(falloff>0))return
   const power=Math.min(12,source.power*scale*scale*3)*falloff*falloff
   if(!(power>heat))return
   heat=power
   const {cy,sy,side139}=receiver
   const lx=(x*cy-z*sy)*side139/dm,ly=y/dm+floor,lz=(x*sy+z*cy)/dm
   for(const {data} of mats){
    data.lx=lx;data.ly=ly;data.lz=lz;data.flame=power
   }
  }
  // Convert the corrected combat palette back to the portrait rig's
  // Z-up rows. Never overwrite cached animation samples.
  let adjusted
  function syncImpact(mirror,lag=0){
   const m=actor.skeleton.inverseBindMatrices
   adjusted??=new Float32Array(rig.info.n*12)
   for(let j=0,i=0;j<m.length;j+=16,i+=12)for(let k=0;k<4;k++){
    adjusted[i+k]=m[j+4*k]*(mirror?-1:1)
    adjusted[i+k+4]=-m[j+4*k+2]
    adjusted[i+k+8]=m[j+4*k+1]
   }
   motion.pose(adjusted,null,mirror)
   if(lag)for(const mat of mats)mat.data.follow=1+2.6*lag
  }
  pose({clip:'idle',t:0})
  return {node,pose,reflectFire,syncImpact,pulse,destroy,prepareFire,skeleton:actor.skeleton,get staffVisible(){return !!staffMeshes[0]?.visible;}}
 }catch(e){destroy();throw e}
}
