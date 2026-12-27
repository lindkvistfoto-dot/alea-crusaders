import {readFileSync as read} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {it,expect} from 'vitest'
import {unpackMaxSurface} from '../features/map/prometheus/max-mesh.js'
import {shapeDuckLegs} from '../features/map/prometheus/evalin-anatomy.js'
import {evalinModel} from '../features/map/prometheus/evalin-42.js'
import {refine} from '../features/map/prometheus/evalin-detail.js'
import {evalinFrame} from '../features/map/prometheus/evalin-events.js'

function pose(t,action,mirror){
 const clip={last:42,throw:42,stab:1,hit:'hit',block:'block'}[action]
 const data=evalinFrame(t*1000,0,clip?{clip,start:0,end:2580,angle:0}:null,
   {armed:action!=='last'&&action!=='empty',mirror})
 if(action==='walk')data.gait={phase:t*1.35,weight:1,stride:.29,look:0}
 data.evalin134=true
 return data
}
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

it('disables both Fresnel endpoints on Evalin plumage and fabric, in WebGL and WebGPU',async()=>{
 const {finish}=await import('../features/map/prometheus/pixi-surfaces.js')
 const material=name=>finish('evalin',{name,evalin134:true,evalin136:true,evalinMax:true},true)
 for(const name of Object.keys(max.triangles).concat('featherCoverts')){
  for(const api of ['gl','gpu']){
   const code=material(name)[api].fragment.material
   expect(code.includes('f90=0.0;')).toBe(/^(feather|cloth)/.test(name))
   if(name.startsWith('feather'))expect(code).toContain(api==='gl'?'fresnelF0=vec3(0.0);':'fresnelF0=vec3<f32>(0.0);')
  }
 }
})

it('keeps the web and beak tip fixed and adds real wrist and cheek geometry',()=>{
 const scales={positions:new Float32Array([.23,.09,.46,.21,.08,.01])}
 const beak={positions:new Float32Array([.08,.09,1.08,0,.285,1.03]),colors:new Float32Array(8)}
 const body=[{name:'scales',data:scales},{name:'beak',data:beak}]
 refine(body)
 expect(scales.positions[0]).toBeGreaterThan(.23)
 expect(scales.positions[5]).toBeCloseTo(.01,7)
 expect(beak.positions[0]).toBeLessThan(.08)
 expect(beak.positions[4]).toBeCloseTo(.285,7)
 const {data}=body[2]
 expect(data.indices.length/3).toBe(11760)
 expect(data.indices.every(i=>i<data.positions.length/3)).toBe(true)
 expect(data.normals.every(Number.isFinite)).toBe(true)
 expect([...new Set(data.joints)].sort((a,b)=>a-b)).toEqual([0,5,11,28])
})

it('loads 136C on the board and camera 2, sharing geometry but not pose or weapon state',async()=>{
 const {battleModels}=await import('../features/map/prometheus/pixi-scene.js')
 const {presets}=await import('../features/map/prometheus/quality.js')
 const {Container3D}=await import('@pixi/3d')
 const {vi}=await import('vitest')
 const reads=[]
 vi.stubGlobal('fetch',async url=>{
  if(typeof url!=='string')return new Response(read(url))
  reads.push(url.split('/').pop())
  return new Response(read(new URL('..'+url,import.meta.url)))
 })
 const controller=new AbortController(),shared={}
 const roots=[new Container3D(),new Container3D()]
 const views=roots.map((root,i)=>battleModels({root},controller.signal,
   {...presets.base3d.pixi,camera2:i===1},undefined,shared))
 try{
  const draw=()=>views.map((view,i)=>view.update([{id:'duck',model:'evalin',x:0,y:0,angle:0,
    data:{clip:0,t:.84,armed:i===0,mirror:i===1}}],{cx:0,cy:0,r:1}).length)
  await vi.waitFor(()=>expect(draw()).toEqual([1,1]),{timeout:15000})
  const meshes=roots.map(root=>root.children[0].children)
  const [a,b]=meshes.map(ms=>ms.find(m=>m.label==='body/featherCoverts'))
  expect(a.geometry.attributes.aPosition.buffer.data===b.geometry.attributes.aPosition.buffer.data).toBe(true)
  expect(a.skeleton===b.skeleton).toBe(false)
  expect(meshes.map(ms=>ms.some(m=>m.label.startsWith('spear/')&&m.visible))).toEqual([true,false])
  expect(reads.sort()).toEqual(levels.bas.batches.flat().sort())
 }finally{
  controller.abort()
  views.forEach(v=>v.destroy())
  vi.unstubAllGlobals()
 }
},25000)
