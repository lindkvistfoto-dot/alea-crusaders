// Run restore.mjs in Lyra_131_Proteus/source first. Invoke with that directory
// as the argument from the repository root. pngjs is a packing tool only.
// The runtime consumes linear, non-premultiplied RGBA8 lookup tables.
const {readFileSync:read,writeFileSync:write,mkdirSync}=require('node:fs')
const {join}=require('node:path')
const {createHash}=require('node:crypto')
const {gzipSync}=require('node:zlib')
const {PNG}=require('pngjs')
const src=process.argv[2],out='features/map/prometheus/lyra-139'
const digest=data=>createHash('sha256').update(data).digest('hex')
const file=path=>read(join(src,path))
const pack=raw=>gzipSync(raw,{level:9})
mkdirSync(out,{recursive:true})
function blocks(data){
 const chunks=[]
 for(let i=0;i<data.length;i+=960000){
  const block=data.subarray(i,i+960000),name=digest(block).slice(0,20)+'.bin'
  write(join(out,name),block)
  chunks.push(name)
 }
 return chunks
}
for(const [tier,dir,total] of [['pixi','lower/',2512948],['maxi','assets/',11371488]]){
 const input=JSON.parse(file(dir+(tier==='pixi'?'pixi/':'')+'manifest.json'))
 const parts=input.parts.map(({id,path,vertices,triangles,expanded,bytes,strands,sha256})=>{
  const data=file(dir+path)
  if(digest(data)!==sha256||data.length!==bytes)throw Error(path)
  const weights=id==='hair'?undefined:blocks(file('tmp/bones/'+path+'.gz.bin'))
  return {id,vertices,triangles,expanded,bytes,strands,blocks:blocks(data),weights}
 })
 if(parts.reduce((n,p)=>n+p.triangles,0)!==total)throw Error(tier)
 const {fibres,hairRadiusScale}=input
 write(join(out,tier+'.json'),JSON.stringify({total,fibres,hairRadiusScale,parts},null,2)+'\n')
}
const lookup={motion:blocks(pack(file('tmp/bones/take.bin')))}
for(const name of ['outer','agx','glint']){
 const {width,height,data}=PNG.sync.read(file((name==='outer'?'skin/':'optics/')+name+'.png'))
 lookup[name]={width,height,blocks:blocks(pack(data))}
}
write(join(out,'lookup.json'),JSON.stringify(lookup,null,2)+'\n')
