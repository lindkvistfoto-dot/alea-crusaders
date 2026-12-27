import {readFileSync as read} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {it,expect} from 'vitest'
import {unpackMaxSurface} from '../features/map/prometheus/max-mesh.js'
import {shapeDuckLegs} from '../features/map/prometheus/evalin-anatomy.js'
import {evalinModel} from '../features/map/prometheus/evalin-42.js'
import {pose} from '../dev-tests/proteus-134a/motion.js'
import {createBody,sampleBody} from '../features/map/prometheus/anatomy-136.js'
const root='features/map/prometheus/'
const max=JSON.parse(read(root+'evalin-max/manifest.json'))
const levels=JSON.parse(read(root+'evalin-136b/manifest.json'))
const decode=parts=>new Uint8Array(gunzipSync(Buffer.concat(parts))).buffer
for(const [tier,m] of Object.entries(levels))it(tier+' retains all MAX surfaces, packed normals and hand morph',()=>{
 const counts={}
 let bytes=0
 for(const list of m.batches){
  const packed=list.map(name=>{
   const buf=read(root+'evalin-136b/'+name)
   expect(name).toContain(createHash('sha256').update(buf).digest('hex').slice(0,16))
   bytes+=buf.length
   return buf
  })
  for(const [name,data] of unpackMaxSurface(decode(packed),'evalin')){
   counts[name]=(counts[name]||0)+data.indices.length/3
   if(name==='grip')expect(data.morphTargets?.length).toBeGreaterThan(0)
   const z=data.positions.slice()
   shapeDuckLegs(data)
   expect(data.positions.every((v,i)=>Number.isFinite(v)&&(z[i-i%3+2]<.318||v===z[i]))).toBe(true)
   expect(data.normals.buffer.data.includes(-32768)).toBe(false)
  }
 }
 expect(bytes).toBe(m.bytes)
 expect(counts).toEqual(m.triangles)
 expect(Object.keys(counts).sort()).toEqual(Object.keys(max.triangles).sort())
 expect(Object.values(counts).reduce((a,b)=>a+b)).toBe(m.total)
 expect(levels.bas.total).toBeLessThan(levels.real.total)
 expect(levels.real.total).toBeLessThan(max.total)
},20000)
it('moves the swept-back calf onto the ankle-knee line and widens the web',()=>{
 const positions=new Float32Array([.141,-.017,.063,.14,-.042,.16,.105,.042,.328,.20,.09,.00131])
 shapeDuckLegs({positions,colors:new Float32Array(16),normals:{buffer:{data:new Int16Array(16)}}})
 expect(positions[1]).toBeCloseTo(-.017,5)
 expect(positions[4]).toBeCloseTo(-.017+.059*(.16-.063)/(.328-.063),2)
 expect(positions[9]).toBeGreaterThan(.208)
 expect(positions[11]).toBeGreaterThanOrEqual(0)
 expect(positions[11]).toBeLessThan(.0001)
})
it('keeps each generic shin straight throughout the stride',()=>{
 for(let i=0;i<48;i++){
  const p=sampleBody(createBody('duck'),i/24,{action:'walk'}).points
  for(const side of ['left.','right.']){
   const get=k=>p[side+k]
   for(let j=0;j<3;j++)expect(get('shin')[j]).toBeCloseTo((get('knee')[j]+get('ankle')[j])/2,7)
   expect(Math.abs(get('toe0Tip')[0]-get('toe2Tip')[0])).toBeGreaterThan(.12)
  }
 }
})
it('samples all actions on both hands and preserves the release',()=>{
 const rig=evalinModel(decode([read(root+'evalin-42.bin')]))
 for(const mirror of [true,false])for(const action of ['walk','empty','idle','hit','block','stab','throw','last']){
  for(let i=0;i<40;i++){
   const t=i*.07,frame=pose(t,action,mirror)
   const rows=rig.sample(frame.clip,t,{...frame,evalin136:true}).slice()
   expect(rows.every(Number.isFinite)).toBe(true)
   if(frame.clip===42&&frame.u>=-.5&&frame.u<=.4)expect(rows).toEqual(rig.sample(frame.clip,t,frame))
  }
 }
})

it('disables both Fresnel endpoints on Evalin feathers only, in WebGL and WebGPU',async()=>{
 const {finish}=await import('../features/map/prometheus/pixi-surfaces.js')
 const material=name=>finish('evalin',{name,evalin134:true,evalin136:true,evalinMax:true},true)
 for(const name of Object.keys(max.triangles)){
  for(const api of ['gl','gpu']){
   const code=material(name)[api].fragment.material
   expect(code.includes('f90=0.0;')).toBe(name.startsWith('feather'))
   if(name.startsWith('feather'))expect(code).toContain(api==='gl'?'fresnelF0=vec3(0.0);':'fresnelF0=vec3<f32>(0.0);')
  }
 }
})
