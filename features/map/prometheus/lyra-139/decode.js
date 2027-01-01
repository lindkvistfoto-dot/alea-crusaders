// Plain data only. This module is also imported by the decoding worker.
import {hairIndices} from './indices.js'
export const width=2048,limit=65535
const row=width/8

// Combine adjacent runs from a single texture without sorting or changing
// any sample. Two sides per point fit in a 16-bit index. Never cut a fibre.
function packRuns(runs){
 const batches=[]
 for(const {start,count,len} of runs){
  const keep=len<15||6*(len-1)*count<1500
  for(let offset=0;offset<count;){
   let part=batches.at(-1)
   if(!part||part.points+len>32767){
    part={start:start+offset*len,points:0,count:0,layout:[]}
    batches.push(part)
   }
   const size=Math.min(count-offset,Math.floor((32767-part.points)/len))
   part.layout.push({len,count:size,keep})
   part.count+=size
   part.points+=size*len
   offset+=size
  }
 }
 for(const part of batches)part.indices=hairIndices(part.layout)
 return batches
}

// Decode the full samples once. The two cameras own separate GPU resources
// and choose their own indices into this immutable set of samples.
export function decodeHair(part,a){
 const n=part.vertices,b=12*n,c=b+2*n,d=c+12*n
 const height=Math.ceil(n/row)
 const raw=new Uint8Array(width*height*4)
 const words=new Uint32Array(raw.buffer),p=new Float32Array(raw.buffer),axis=new Int16Array(raw.buffer)
 const read=k=>a[k]|(a[k+n]<<8)|(a[k+2*n]<<16)|(a[k+3*n]<<24)
 let x=0,y=0,z=0,minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity
 for(let i=0;i<n;i++){
  const k=8*i
  words[k]=x^=read(i);words[k+1]=y^=read(i+4*n);words[k+2]=z^=read(i+8*n)
  axis[i*16+9]=a[b+i]|(a[b+n+i]<<8)
  words[k+5]=read(c+i);words[k+6]=read(c+4*n+i);words[k+7]=read(c+8*n+i)
  minX=Math.min(minX,p[k]);maxX=Math.max(maxX,p[k])
  minY=Math.min(minY,p[k+1]);maxY=Math.max(maxY,p[k+1])
  minZ=Math.min(minZ,p[k+2]);maxZ=Math.max(maxZ,p[k+2])
 }
 const center={x:(minX+maxX)/2,y:(minY+maxY)/2,z:(minZ+maxZ)/2}
 const size={x:maxX-minX+.01,y:maxY-minY+.01,z:maxZ-minZ+.01}
 const runs=[]
 let j=0
 for(let strand=0;strand<part.strands;strand++){
  const len=a[d+strand*2]|(a[d+strand*2+1]<<8)
  if(len<2||j+len>n)throw Error('Skadad hårkurva')
  // Only consecutive equal-length strands may reuse a pattern. This keeps
  // the source order, including both triangles at every junction.
  let run=runs.at(-1)
  if(!run||run.len!==len||run.points+len>limit){
   run={start:j,len,count:0,points:0}
   runs.push(run)
  }
  run.count++;run.points+=len
  for(let k=0;k<len;k++,j++){
   const l=8*(k?j-1:j),u=8*(k===len-1?j:j+1)
   const X=p[u]-p[l],Y=p[u+1]-p[l+1],Z=p[u+2]-p[l+2],f=32767/(Math.sqrt(X*X+Y*Y+Z*Z)||1)
   axis[16*j+6]=Math.round(X*f)
   axis[16*j+7]=Math.round(Y*f)
   axis[16*j+8]=Math.round(Z*f)
  }
 }
 if(j!==n||2*(j-part.strands)!==part.triangles)throw Error('Ofullständig hårmodell')
 // The 3D tier fits one texture in a 16-bit address space. MAX uses
 // longer, strided curves and keeps its uniform, reusable patterns.
 const packed=n<=limit&&runs.length>1&&part.compact&&runs.every(run=>run.len<=32767)?packRuns(runs):runs
 return {height,raw,center,size,runs:packed}
}


// Undo the lossless byte-plane and XOR coding from the 131 export.
export function decode(part,a,skin){
 if(part.id==='hair')return decodeHair(part,a)
 const n=part.vertices
 if(skin.length!==n*8)throw Error('Fel antal ledvikter')
 const p=new Float32Array(n*3),word=new Uint32Array(p.buffer)
 const axis=new Int16Array(n*4),dye=new Uint8Array(n*4),groups=new Uint8Array(n*4)
 const props=new Uint8Array(n*4),weights=new Uint8Array(n*4),indices=new (n<=65535&&part.triangles%2===0?Uint16Array:Uint32Array)(part.triangles*3)
 const read4=(k,i,w)=>a[k+i]|(a[k+w+i]<<8)|(a[k+w*2+i]<<16)|(a[k+w*3+i]<<24)
 const b=12*n,c=18*n,d=c+12*n
 let x=0,y=0,z=0
 for(let i=0;i<n;i++){
  const t=i*3,r=i*4
  word[t]=x^=read4(0,i,n);word[t+1]=y^=read4(4*n,i,n);word[t+2]=z^=read4(8*n,i,n)
  for(let k=0;k<3;k++)axis[r+k]=a[b+2*k*n+i]|(a[b+(2*k+1)*n+i]<<8)
  for(let k=0;k<4;k++){
   dye[r+k]=a[c+k*n+i];props[r+k]=a[c+(k+8)*n+i]
   groups[r+k]=skin[8*i+k];weights[r+k]=skin[8*i+4+k]
  }
 }
 let j=0
 for(let i=0;i<indices.length;i++){
  indices[i]=j=(j+read4(d,i,indices.length))>>>0
  if(j>=n)throw Error('Lyra 131 · ogiltigt vertexindex')
 }
 return {p,axis,weights,dye,groups,props,indices}
}
