// Run from the repository root with meshoptimizer 1.3.0 (locked dependency).
// Use the original A94M byte planes, skin weights and grip morph. Select
// existing vertices on each material independently; never merge cloth with skin.
import {MeshoptSimplifier as M} from 'meshoptimizer'
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {unpackMaxSurface} from '../../../features/map/prometheus/max-mesh.js'
const src='features/map/prometheus/evalin-max/',dest='features/map/prometheus/evalin-136b/'
mkdirSync(dest,{recursive:true})
const manifest=JSON.parse(read(src+'manifest.json'))
const result={bas:{batches:[],triangles:{},total:0,bytes:0},real:{batches:[],triangles:{},total:0,bytes:0}}
await M.ready
function pack(groups){
 const specs=[],blocks=[]
 for(const [name,d,meta,idx] of groups){
  const [remap,n]=M.compactMesh(idx)
  const src=new Uint32Array(n)
  for(let i=0;i<remap.length;i++)if(remap[i]!==0xffffffff)src[remap[i]]=i
  function plane(Type,width,v,stride=width,conv=x=>x){
   const t=new Type(width*n)
   for(let i=0;i<n;i++)for(let j=0;j<width;j++)t[width*i+j]=conv(v[stride*src[i]+j])
   const input=new Uint8Array(t.buffer),out=Buffer.alloc(input.length),step=width*Type.BYTES_PER_ELEMENT
   for(let i=0,k=0;i<step;i++)for(let j=i;j<out.length;j+=step)out[k++]=input[j]
   blocks.push(out)
  }
  plane(Float32Array,3,d.positions)
  plane(Int16Array,3,d.normals.buffer.data,4)
  plane(Uint8Array,3,d.colors,4,x=>Math.round(x**(1/2.2)*255))
  plane(Uint8Array,4,d.joints)
  plane(Uint16Array,4,d.weights,4,x=>Math.round(Math.min(x,1)*65535))
  const stream=Buffer.alloc(idx.length*5)
  let at=0,base=0
  for(let i=0;i<idx.length;i++){
   const delta=idx[i]-(i%3?idx[i-1]:base)
   if(!(i%3))base=idx[i]
   let u=((delta<<1)^(delta>>31))>>>0
   while(u>=128){stream[at++]=(u&127)|128;u>>>=7}
   stream[at++]=u
  }
  blocks.push(stream.subarray(0,at))
  const targets=(d.morphTargets||[]).map((v,i)=>{
   const target=[meta.keys[i]]
   for(const a of [v.positions,v.normals])if(a){
    let scale=1e-10
    for(const x of a)scale=Math.max(scale,Math.abs(x)/32767)
    plane(Int16Array,3,a,3,x=>Math.round(x/scale));target.push(scale)
   }
   return target
  })
  specs.push([[name,meta.roughness,meta.metallic],n,idx.length,at,targets])
 }
 const header=Buffer.from(JSON.stringify(specs)),magic=Buffer.alloc(8)
 magic.write('A94M');magic.writeUInt32LE(header.length,4)
 return gzipSync(Buffer.concat([magic,header,...blocks]),{level:6})
}
for(const batch of manifest.batches){
 const raw=gunzipSync(Buffer.concat(batch.map(n=>read(src+n))))
 const groups=unpackMaxSurface(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'evalin')
 for(const [tier,report] of Object.entries(result)){
  const real=tier==='real'
  const lod=groups.map(([name,d,meta])=>{
   const feather=name.startsWith('feather')
   const ratio=real?(feather?.078:.052):(feather?.019:.010)
   const count=3*Math.max(60,Math.floor(d.indices.length/3*ratio))
   const [idx]=M.simplify(new Uint32Array(d.indices),d.positions,3,count,real?.016:.04,['Permissive','Prune'])
   if(!idx.length)throw Error('Missing '+name)
   report.triangles[name]=(report.triangles[name]||0)+idx.length/3
   report.total+=idx.length/3
   return [name,d,meta,idx]
  })
  const packed=pack(lod),names=[]
  for(let i=0;i<packed.length;i+=850000){
   const part=packed.subarray(i,i+850000)
   const file=tier+'-'+lod[0][0]+'-'+createHash('sha256').update(part).digest('hex').slice(0,16)+'.bin'
   write(dest+file,part);names.push(file)
  }
  report.batches.push(names);report.bytes+=packed.length
  console.log(tier,lod[0][0],lod.reduce((s,g)=>s+g[3].length/3,0),packed.length)
 }
}
write(dest+'manifest.json',JSON.stringify(result,null,2)+'\n')
console.log('totals',result.bas.total,result.real.total)
