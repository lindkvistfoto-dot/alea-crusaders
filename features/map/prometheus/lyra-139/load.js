import {Geometry3D,Box} from '@pixi/3d'
import {Buffer,BufferUsage,Texture,BufferImageSource} from 'pixi.js'
import {ribbons,hairContext} from './hair.js'
import {partReader} from './reader.js'
import pixi from './pixi.json'
import maxi from './maxi.json'
import lookup from './lookup.json'
import {yieldToPage} from '../max-stream.js'

// PROTEUS 133 keeps MAX materials, face, eyes and every hair strand.
// Only the tactical camera may borrow the lower-density body surfaces.
const clothing=new Set(['body','boots','skirt','cloak','hood','sjal','belt','lace','sleeves'])
const boardParts=new Map(pixi.parts.filter(p=>clothing.has(p.id)).map(p=>[p.id,p]))
export function lyraStride(tier,profile={}){
 if(tier!=='maxi'||profile.board151!==true||profile.camera2)return 1
 const width=profile.boardWidth151??1890
 return width>1920?2:width>1500?3:4
}

// Share the immutable typed arrays between cameras, never GPU handles,
// pose textures or material bindings. Cancellation only affects one reader.
const stores=new WeakMap()
function storeFor(owner){
 if(!owner)return new Map()
 if(!stores.has(owner))stores.set(owner,new Map())
 return stores.get(owner)
}
export function assets(shared,signal){
 const meshes=storeFor(shared)
 // Images and clips have identical source bytes across 3D and MAX.
 // A mixed pair must not pin the lens's MAX meshes to a 3D board.
 const common=shared?.lyraCommon?storeFor(shared.lyraCommon):meshes
 async function inflate(names){
  signal.throwIfAborted()
  const pieces=await Promise.all(names.map(async name=>{
   const r=await fetch('/features/map/prometheus/lyra-139/'+name,{signal})
   if(!r.ok)throw Error('Lyra 131 · '+name+' · '+r.status)
   return r.blob()
  }))
  const data=new Blob(pieces).stream().pipeThrough(new DecompressionStream('gzip'),{signal})
  return new Uint8Array(await new Response(data).arrayBuffer())
 }
 async function once(key,make){
  signal.throwIfAborted()
  const cache=typeof key==='string'?common:meshes
  const prev=cache.get(key)
  if(prev){
   try{
    const value=await prev.task
    signal.throwIfAborted()
    return value
   }catch(e){
    signal.throwIfAborted()
    if(!prev.signal.aborted)throw e
    if(cache.get(key)===prev)cache.delete(key)
    return once(key,make)
   }
  }
  const task=make(),entry={task,signal}
  cache.set(key,entry)
  try{return await task}
  catch(e){if(cache.get(key)===entry)cache.delete(key);throw e}
 }
 async function image(name){
  const {width,height,blocks}=lookup[name]
  const resource=await once(name,()=>inflate(blocks))
  if(resource.length!==width*height*4)throw Error('Lyra 131 · '+name)
  return new Texture({source:new BufferImageSource({resource,width,height,format:'rgba8unorm',
    scaleMode:'linear',alphaMode:'no-premultiply-alpha',autoGenerateMipmaps:false})})
 }
 async function motion(){
  const data=await once('motion',()=>inflate(lookup.motion))
  if(data.length!==241*462*4)throw Error('MA01C · pose data')
  return new Float32Array(data.buffer)
 }
 async function build(tier,accept,profile){
  const stride=lyraStride(tier,profile)
  const manifest=tier==='maxi'?maxi:pixi,context=hairContext(stride)
  let sourceTriangles=0,strands=0
  const reader=partReader(signal)
  try{
   for(const original of manifest.parts){
    const p=stride>=3?boardParts.get(original.id)??original:original
    const hair=p.id==='hair'
    const data=await once(p,async()=>{
     const [a,skin]=await Promise.all([inflate(p.blocks),hair?null:inflate(p.weights)])
     if(a.length!==p.expanded)throw Error('Lyra 131 · '+p.id)
     return reader.read(hair&&tier==='pixi'?{...p,compact:true}:p,a,skin)
    })
    signal.throwIfAborted()
    const geometries=hair?ribbons(data,context):[geometry(data)]
    let triangles=0
    for(const g of geometries){
     accept(g,p.id,manifest.hairRadiusScale||1)
     // Validate the source independently of the shorter draw range.
     triangles+=hair?2*(g.hairData.points-g.hairData.count):g.indices.length/3
    }
    if(triangles!==p.triangles)throw Error('Lyra 131 · '+p.id)
    sourceTriangles+=original.triangles
    strands+=p.strands||0
    await yieldToPage()
   }
  }finally{reader.close()}
  if(sourceTriangles!==manifest.total||strands!==manifest.fibres)throw Error('Ofullständig Lyra 131')
 }
 return {image,motion,build}
}

function attr(data,format,stride){
 return {buffer:new Buffer({data,usage:BufferUsage.VERTEX|BufferUsage.COPY_DST}),format,stride,offset:0}
}

function geometry({p,axis,weights,dye,groups,props,indices}){
 const bounds3D=Box.fromCenterSize({x:0,y:.95,z:0},{x:2.5,y:2.5,z:2.5})
 return new Geometry3D({indices,bounds3D,dynamic:true,attributes:{
  aPosition:attr(p,'float32x3',12),aBasis:attr(axis,'snorm16x4',8),
  aWeight:attr(weights,'unorm8x4',4),aDye:attr(dye,'unorm8x4',4),
  aStudio:attr(groups,'unorm8x4',4),aDetail:attr(props,'unorm8x4',4)
 }})
}
