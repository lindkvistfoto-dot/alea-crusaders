import {Mesh3D,Container3D} from '@pixi/3d'
import {meta,image,models,hairContext,compactHairMaterial} from './load.js'
import {makeMaterial} from './shader.js'
import {performer} from './motion.js'
import {makeFire} from '../fire/effect.js'
import {environment} from '../../../features/map/prometheus/pixi-environment.js'
export const titles={bas:'BAS',pixi:'3D',maxi:'MAX'}
export async function makeActor(signal,board,tier,shadows,progress,options={}){
 const [rig,agx,glint,skin]=await Promise.all([performer(),image('agx'),image('glint'),image('outer')])
 const node=new Container3D(),root=node.addChild(new Container3D())
 const dm=.096, height=1.625
 root.scale.set(dm);root.position.set(-.05,height,-.21)
 const fire=await makeFire({root},board?22:40)
  const meshes=[],mats=new Set(),tex=new Set(),buf=new Set()
  let kind,triangles,bytes,strands,scale
  function clear(){
   for(const g of meshes){const geometry=g.geometry;g.destroy();geometry.destroy(false)}
   for(const b of buf)b.destroy()
   for(const m of mats)m.destroy()
   for(const t of tex)t.destroy(true)
   mats.clear();buf.clear();tex.clear();meshes.length=0
  }
  async function load(next){
   if(next===kind)return
   if(!Object.hasOwn(titles,next))throw Error('Profil saknas')
   const manifest=await meta(next),context=hairContext()
   context.stride=options.stride||1
   context.cache=options.cache
   const medium=options.medium?.length?await meta('pixi'):null
   kind=null;triangles=bytes=strands=0
   scale=manifest.hairRadiusScale||1
   const materials=new Map()
   for(const [idx,source] of manifest.parts.entries()){
    const p=medium&&options.medium.includes(source.id)?medium.parts.find(a=>a.id===source.id):source
    signal.throwIfAborted()
    progress((board?'Karta':'Kamera 2')+' · '+titles[next]+'   '+(idx+1)+' / 29')
    if(options.yield&&idx%3===0)await options.yield()
    const group=await models(p,true,true,context)
    if(!materials.has(p.id)){
     const mat=makeMaterial(p.id,rig.texture,agx,glint,skin,next==='bas'?'fineGrain':next==='pixi'?'weft':'full',true,true)
     materials.set(p.id,mat);mats.add(mat)
    }
    for(const g of group){
     let m=materials.get(p.id)
     for(const b of [g.indexBuffer,...Object.values(g.attributes).map(a=>a.buffer)])if(!buf.has(b)){buf.add(b);bytes+=b.data.byteLength}
     if(g.hairData){
      const texture=g.hairData.texture
      if(!tex.has(texture)){tex.add(texture);bytes+=texture.source.resource.byteLength}
      m=compactHairMaterial(g,m);mats.add(m)
     }
     const mesh=new Mesh3D({geometry:g,material:m,castShadow:!!shadows&&!g.hairData&&p.id!=='glass',receiveShadow:false})
     meshes.push(root.addChild(mesh));triangles+=g.originalTriangles??(g.indices.length/3)
    }
    strands+=p.strands||0
   }
   if((!options.stride&&triangles!==manifest.triangles)||strands!==manifest.fibres||!(triangles>0))throw Error('Fel på detaljnivå')
   kind=next
  }

 function destroy(){
  clear()
  node.destroy({children:true,geometry:true,material:true})
  for(const t of [rig.texture,agx,glint,skin])t.destroy(true)
 }
 try{await load(tier);signal.throwIfAborted()}catch(e){destroy();throw e}
 function pose(o,marker){
  const motion=rig.pose(o.t),light=fire(motion,o.spell)
  const x=dm*light.lx-.05,y=height+dm*light.ly,z=dm*light.lz-.21
  if(light.flame)marker.preparation=[x,y,z]
  const env=environment(o.day),night=o.day==='night'
  const gain=o.torch?.26+.04*Math.sin(o.t*18):0
  const params={...light,lx:x,ly:y,lz:z,angle:motion.phase*2*Math.PI,follow:1,
   sunX:env.dir[0],sunZ:env.dir[2],sky:night?.68:1.13,keyGain:night?.82:1.75,
   sideGain:(night?.13:.43)+gain,rimGain:night?.54:.82,exposure0:1.24,hairGain:1,
   faceGain:1,weaveGain:1,eyeGain:1,radiusScale:scale}
  for(const m of mats)Object.assign(m.data,params)
 }
 return {node,pose,destroy}
}
