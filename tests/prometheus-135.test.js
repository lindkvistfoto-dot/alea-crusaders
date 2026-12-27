import {it,expect} from 'vitest'
import {readFileSync as read} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {individual,motion,bind,skeleton} from '../features/map/prometheus/rig-family.js'
import {lyraModel} from '../features/map/prometheus/lyra-40.js'
import {evalinModel} from '../features/map/prometheus/evalin-42.js'
import {walkAstrid} from '../features/map/prometheus/humanoid-walk.js'
const raw=n=>gunzipSync(read('features/map/prometheus/'+n+'.bin')).buffer
const lyra=lyraModel(raw('lyra-40')),evalin=evalinModel(raw('evalin-42'))
const ids=['astrid','lyra','evalin']
it('selects anatomy separately from the native bind and costume',()=>{
 for(const id of ids){
  const b=individual(id)
  expect(b.family).toBe(individual(id==='evalin'?'duck':'humanoid').family)
  expect(b.scale).toEqual([1,1,1])
 }
 expect(lyra.info.n).toBe(individual('lyra').skin.joints)
 expect(evalin.info.n).toBe(individual('evalin').skin.joints)
 expect(individual('duck').skin).toBeNull()
 expect(individual('duck').family.hip).toBeLessThan(individual('humanoid').family.hip)
})
it('scales from the ground without rewriting the family',()=>{
 for(const id of [...ids,'humanoid','duck']){
  const base=individual(id)
  const resized=individual(id,{height:base.height*1.5,width:1.1,depth:.9})
  resized.scale.forEach((v,i)=>expect(v).toBeCloseTo([1.65,1.5,1.35][i],12))
  expect(resized.family).toBe(base.family)
  expect(individual(id)).toEqual(base)
 }
 for(const v of [0,-1,Infinity,NaN])expect(()=>individual('duck',{height:v})).toThrow()
 expect(()=>individual('unknown')).toThrow()
})
it('preserves both segment lengths through a full cycle and keeps a support foot',()=>{
 for(const id of ['duck','humanoid']){
  const b=individual(id),f=b.family
  for(let i=0;i<80;i++){
   const frame=motion(b,i/100,'walk'),p=skeleton(frame)
   expect(Math.min(p.ankle0[1],p.ankle1[1])).toBeCloseTo(f.height*f.ankle,7)
   for(const side of [0,1]){
    const len=(a,c)=>Math.hypot(...p[a+side].map((x,j)=>x-p[c+side][j]))/f.height
    const leg=f.hip-f.ankle+.009
    expect(len('hip','knee')).toBeCloseTo(leg*.49,6)
    expect(len('knee','ankle')).toBeCloseTo(leg*.51,6)
    expect(len('arm','elbow')).toBeCloseTo(f.arm*.51,6)
    expect(len('elbow','wrist')).toBeCloseTo(f.arm*.49,6)
   }
  }
 }
})
it('shares timing and reverses the lead foot exactly once',()=>{
 for(const id of ids){
  const b=individual(id)
  for(const a of ['ready','scan'])expect(motion(b,.5,a).gait.contacts.every(c=>!c.z&&!c.lift&&!c.roll)).toBe(true)
  expect(motion(b,.075,'walk',true).gait.contacts[0]).toEqual(motion(b,.075,'walk').gait.contacts[1])
 }
})
it('retains the original rest palettes and passes walk targets to each skin',()=>{
 for(const [id,rig] of [['evalin',evalin],['lyra',lyra]]){
  for(const mirror of [false,true])for(const t of [.2,.73,1.04,2.4]){
   const b=individual(id)
   const f=bind(motion(b,t,'idle',mirror)).data
   const ref=id==='lyra'?rig.sample('idle',t,{mirror}):rig.sample(0,t,{mirror,armed:true,evalin134:true})
   const saved=ref.slice()
   expect(rig.sample(f.clip,f.t,f)).toEqual(saved)
   for(const action of ['ready','walk','scan']){
    const d=bind(motion(b,t,action,mirror)).data
    const m=rig.sample(d.clip,d.t,d)
    expect(m.every(Number.isFinite)).toBe(true)
    expect(m.some((x,i)=>x!==saved[i])).toBe(true)
   }
  }
 }
})
it('solves the 76-joint humanoid with either lead from fresh matrices',()=>{
 const b=individual('astrid')
 for(const action of ['ready','walk','scan'])for(const mirror of [false,true]){
  const m=Float32Array.from({length:76*16},(_,i)=>+(i%16%5===0))
  const old=m.slice()
  walkAstrid(m,bind(motion(b,.56,action,mirror)).gait,mirror)
  expect(m.every(Number.isFinite)).toBe(true)
  expect(m.some((x,i)=>x!==old[i])).toBe(true)
 }
})
