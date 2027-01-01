import {Geometry3D,Box,FlatMaterial} from '@pixi/3d'
import {Buffer,BufferUsage,Texture,BufferImageSource} from 'pixi.js'
import {width,limit} from './decode.js'
export {decodeHair} from './decode.js'


// A hair station has two ribbon sides. Share its original 32 bytes between
// the sides. Eight nearest-fetched RGBA8 texels transfer bytes, not colour.
// No resampling, no alpha conversion, and no new quantisation.
export function hairContext(stride=1){
 return {patterns:new Map(),addresses:null,stride}
}

const vertexUsage=BufferUsage.VERTEX|BufferUsage.COPY_DST
const indexUsage=BufferUsage.INDEX|BufferUsage.COPY_DST

function addresses(points){
 const data=new Uint8Array(8*points)
 for(let j=0;j<points;j++){
  const i=j*8
  data[i]=data[i+4]=j&255
  data[i+1]=data[i+5]=j>>8
  data[i+6]=255
 }
 return new Buffer({data,usage:vertexUsage})
}

function pattern(length,strands,big,step){
 const Type=big?Uint32Array:Uint16Array
 const indices=new Type(Math.ceil((length-1)/step)*strands*6)
 let k=0
 for(let j=0;j<strands;j++){
  const start=j*length*2,end=start+(length-1)*2
  // Always join the last sample to its own tip, including a partial step.
  for(let i=start;i<end;i+=step*2){
   const t=Math.min(i+step*2,end)
   indices[k++]=i;indices[k++]=i+1;indices[k++]=t
   indices[k++]=t;indices[k++]=i+1;indices[k++]=t+1
  }
 }
 return new Buffer({data:indices,usage:indexUsage})
}

export function ribbons({height,raw,center,size,runs},context){
 const bounds3D=Box.fromCenterSize(center,size)
 const source=new BufferImageSource({resource:raw,width,height,format:'rgba8unorm',
  alphaMode:'no-premultiply-alpha',scaleMode:'nearest',autoGenerateMipmaps:false})
 const texture=new Texture({source})
 context.addresses??=addresses(limit)
 return runs.map(({start,len,count,points,layout,indices})=>{
  const step=len>=32?context.stride:1
  const big=points>32767,key=len*2+Number(big)
  let buffer=indices?new Buffer({data:indices,usage:indexUsage}):context.patterns.get(key)
  if(!buffer){
   buffer=pattern(len,Math.floor((big?limit:32767)/len),big,step)
   context.patterns.set(key,buffer)
  }
  const triangles=indices?indices.length/3:Math.ceil((len-1)/step)*count*2
  const geo=new Geometry3D({indices:buffer,indexCount:triangles*3,bounds3D,dynamic:true,
   attributes:{aPosition:{buffer:context.addresses,format:'unorm8x4',stride:4,offset:0}}})
  geo.originalTriangles=triangles
  geo.hairData={texture,start,len,count,points,layout}
  return geo
 })
}

// Reuse the baseColor slot (uMaterialTexture0). The custom opaque hair shader
// supplies finalColor and alpha already. Keeping the original two texture slots
// preserves Pixi's opaque order at equal depth where hair and skin touch.
// The shader obtains the original position bits, normalized axis, side radius,
// and the same three unorm8x4 attributes before applying the existing BRDF.
const fetchGPU=`
 let idx = u32(material.startPoint)+u32(round(input.aPosition.x*255.0))+(u32(round(input.aPosition.y*255.0))<<8u);
 let loc = vec2<i32>(i32(idx&255u)*8,i32(idx>>8u));
 let xBits = pack4x8unorm(textureLoad(uMaterialTexture0,loc,0));
 let yBits = pack4x8unorm(textureLoad(uMaterialTexture0,loc+vec2<i32>(1,0),0));
 let zBits = pack4x8unorm(textureLoad(uMaterialTexture0,loc+vec2<i32>(2,0),0));
 position = vec4<f32>(bitcast<vec3<f32>>(vec3<u32>(xBits,yBits,zBits)),1.0);
 let xy = unpack2x16snorm(pack4x8unorm(textureLoad(uMaterialTexture0,loc+vec2<i32>(3,0),0)));
 let zw = unpack2x16snorm(pack4x8unorm(textureLoad(uMaterialTexture0,loc+vec2<i32>(4,0),0)));
 let basis08 = vec4<f32>(xy,zw.x,select(zw.y,-zw.y,input.aPosition.z>0.5));
`
const fetchGL=`
 uint idx = uint(material.startPoint)+uint(round(aPosition.x*255.0))+(uint(round(aPosition.y*255.0))<<8u);
 ivec2 loc = ivec2(int(idx & 255u)*8,int(idx>>8u));
 uint xBits = lyraWord(texelFetch(uMaterialTexture0,loc,0));
 uint yBits = lyraWord(texelFetch(uMaterialTexture0,loc+ivec2(1,0),0));
 uint zBits = lyraWord(texelFetch(uMaterialTexture0,loc+ivec2(2,0),0));
 position = vec4(uintBitsToFloat(uvec3(xBits,yBits,zBits)),1.0);
 vec2 xy = unpackSnorm2x16(lyraWord(texelFetch(uMaterialTexture0,loc+ivec2(3,0),0)));
 vec2 zw = unpackSnorm2x16(lyraWord(texelFetch(uMaterialTexture0,loc+ivec2(4,0),0)));
 vec4 basis08 = vec4(xy,zw.x,aPosition.z>0.5?-zw.y:zw.y);
`
const glHeader=`
 uint lyraWord(vec4 rgba){
  uvec4 p=uvec4(round(rgba*255.0));
  return p.x|(p.y<<8u)|(p.z<<16u)|(p.w<<24u);
 }
`
function packedBit(standard){
 if(standard.textures.join(',')!=='poseMap,agxMap')throw Error('Oväntad texturordning för håret')
 const vertex=(gpu)=>{
  const src=gpu?standard.gpu.vertex:standard.gl.vertex
  const beforeTransform=(gpu?fetchGPU:fetchGL)+src.beforeTransform.replaceAll(gpu?'input.aBasis':'aBasis','basis08')
  const end=['vDye','vStudio','vDetail'].map((name,i)=>gpu
   ?`output.${name}=textureLoad(uMaterialTexture0,loc+vec2<i32>(${i+5},0),0);`
   :`${name}=texelFetch(uMaterialTexture0,loc+ivec2(${i+5},0),0);`).join('\n')
  return {beforeTransform,end:end+(gpu?'output.vPose139=posed139;output.vStudio=vec4<f32>(rest131,1.);':'vPose139=posed139;vStudio=vec4(rest131,1.);')}
 }
 return {name:standard.name+'_128C',bindings:{material:{...standard.bindings.material,startPoint:'f32'}},
  textures:[...standard.textures],interStage:standard.interStage,
  gpu:{...standard.gpu,vertex:vertex(true)},gl:{...standard.gl,header:glHeader,vertex:vertex(false)}}
}
export function compactHairMaterial(geo,original){
 const {texture,start}=geo.hairData
 const bit=packedBit(original.extraBits[0])
 const m=new FlatMaterial({baseColorTexture:texture,textures:{poseMap:original.textures.poseMap,agxMap:original.textures.agxMap},extraBits:[bit]})
 m.colorSpace='linear';m.state.culling=false;m.data.startPoint=start
 return m
}
