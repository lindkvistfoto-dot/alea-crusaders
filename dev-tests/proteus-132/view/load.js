import {Geometry3D,Box} from '@pixi/3d'
import {Buffer,BufferUsage,Texture,ImageSource} from 'pixi.js'
export async function meta(kind){
 if(window.lyra) return window.lyra[kind]
 const path=kind==='maxi'?'assets':'lower/'+kind
 return (await fetch('./'+path+'/manifest.json')).json()
}
function inline(s){
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s)
 const text=atob(s),n=text.length,bytes=new Uint8Array(n)
 for(let i=0;i<n;i++)bytes[i]=text.charCodeAt(i)
 return bytes
}
export async function image(name){
 const blob=window.small?new Blob([inline(window.small[name])],{type:'image/png'}):await (await fetch((name==='outer'?'./skin/':'./optics/')+name+'.png')).blob()
 const resource=await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
 const source=new ImageSource({resource,autoGenerateMipmaps:false})
 source.scaleMode='linear'
 return new Texture({source})
}
export async function resource(name){
 return window.rigData?new Blob([inline(window.rigData[name])]):await (await fetch('./tmp/bones/'+name)).blob()
}
async function raw(part,cache){
 if(!cache)return decode(part)
 let pending=cache.get(part.path)
 if(!pending){
  pending=decode(part).catch(e=>{cache.delete(part.path);throw e})
  cache.set(part.path,pending)
 }
 return pending
}
async function decode(part){
 const blob=window.binary?new Blob([inline(window.binary[part.path])]):await (await fetch((part.path.includes('/')?'./lower/':'./assets/')+part.path)).blob()
 if(part.bytes!==blob.size)throw Error('Fel på modelldelen '+part.id)
 const z=await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 if(z.byteLength!==part.expanded)throw Error(part.path)
 return new Uint8Array(z)
}
function attr(data,format,stride){
 return {buffer:new Buffer({data,usage:BufferUsage.VERTEX|BufferUsage.COPY_DST}),format,stride,offset:0}
}
export async function model(part,cache){
 const a=await raw(part,cache)
 const hair=part.id==='hair',n=part.vertices,v=hair?n*2:n
 const p=new Float32Array(v*3),word=new Uint32Array(p.buffer)
 const axis=new Int16Array(v*4),dye=new Uint8Array(v*4),groups=new Uint8Array(v*4),props=new Uint8Array(v*4)
 const weights=new Uint8Array(v*4)
 const indices=new Uint32Array(part.triangles*3)
 const read4=(k,i,w)=>a[k+i]|(a[k+w+i]<<8)|(a[k+w*2+i]<<16)|(a[k+w*3+i]<<24)
 const b=12*n,c=b+(hair?2:6)*n,d=c+12*n
 let x=0,y=0,z=0
 for(let i=0;i<n;i++){
  const j=hair?2*i:i,t=j*3,r=j*4
  word[t]=x^=read4(0,i,n);word[t+1]=y^=read4(4*n,i,n);word[t+2]=z^=read4(8*n,i,n)
  if(hair){
   word[t+3]=x;word[t+4]=y;word[t+5]=z
   axis[r+3]=a[b+i]|(a[b+n+i]<<8)
   axis[r+7]=-axis[r+3]
  }else{
   axis[r]=a[b+i]|(a[b+n+i]<<8)
   axis[r+1]=a[b+2*n+i]|(a[b+3*n+i]<<8)
   axis[r+2]=a[b+4*n+i]|(a[b+5*n+i]<<8)
  }
  for(let k=0;k<4;k++){
   dye[r+k]=a[c+k*n+i];groups[r+k]=a[c+(k+4)*n+i];props[r+k]=a[c+(k+8)*n+i]
   if(hair){dye[r+k+4]=dye[r+k];groups[r+k+4]=groups[r+k];props[r+k+4]=props[r+k]}
  }
 }
 if(!hair){
  let j=0
  for(let i=0;i<indices.length;i++)indices[i]=j=(j+read4(d,i,indices.length))>>>0
 }else{
  let j=0,m=0
  for(let strand=0;strand<part.strands;strand++){
   const len=a[d+strand*2]|(a[d+strand*2+1]<<8)
   for(let k=0;k<len;k++,j++){
    const l=6*(k?j-1:j),u=6*(k===len-1?j:j+1)
    const X=p[u]-p[l],Y=p[u+1]-p[l+1],Z=p[u+2]-p[l+2],f=32767/(Math.sqrt(X*X+Y*Y+Z*Z)||1)
    axis[8*j]=axis[8*j+4]=Math.round(X*f)
    axis[8*j+1]=axis[8*j+5]=Math.round(Y*f)
    axis[8*j+2]=axis[8*j+6]=Math.round(Z*f)
    if(k){
     const t=j*2
     indices[m++]=t-2;indices[m++]=t-1;indices[m++]=t
     indices[m++]=t;indices[m++]=t-1;indices[m++]=t+1
    }
   }
  }
  if(j!==n||m!==indices.length)throw Error('Skadad hårkurva')
 }
 const pack=await resource(part.path+'.gz.bin')
 const skin=new Uint8Array(await new Response(pack.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
 if(skin.length!==n*8)throw Error('Fel antal ledvikter')
 const bits=new Uint32Array(skin.buffer),ix=new Uint32Array(groups.buffer),w=new Uint32Array(weights.buffer)
 for(let i=0;i<n;i++){ix[i]=bits[2*i];w[i]=bits[2*i+1]}
 let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity
 for(let i=0;i<p.length;i+=3){
  minX=Math.min(minX,p[i]);maxX=Math.max(maxX,p[i])
  minY=Math.min(minY,p[i+1]);maxY=Math.max(maxY,p[i+1])
  minZ=Math.min(minZ,p[i+2]);maxZ=Math.max(maxZ,p[i+2])
 }
 const bounds3D=Box.fromCenterSize({x:(minX+maxX)/2,y:(minY+maxY)/2,z:(minZ+maxZ)/2},{x:maxX-minX+.01,y:maxY-minY+.01,z:maxZ-minZ+.01})
 return new Geometry3D({indices,bounds3D,dynamic:true,attributes:{
  aPosition:attr(p,'float32x3',12),aBasis:attr(axis,'snorm16x4',8),
  aWeight:attr(weights,'unorm8x4',4),aDye:attr(dye,'unorm8x4',4),aStudio:attr(groups,'unorm8x4',4),aDetail:attr(props,'unorm8x4',4)
 }})
}

import {ribbons,hairContext} from './hair.js'
export {hairContext,compactHairMaterial} from './hair.js'
export async function models(part,compact=true,shared=true,context=hairContext()){
 return compact&&part.id==='hair'?ribbons(part,await raw(part,context.cache),shared,context):[await model(part,context.cache)]
}
