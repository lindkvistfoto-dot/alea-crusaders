import {it,expect} from 'vitest'
import {createBody,sampleBody,matrices,skinPalette,actions,fingers} from '../features/map/prometheus/anatomy-136.js'
const families=['humanoid','duck'],sides=['left','right']
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const len=(a,b)=>Math.hypot(...sub(a,b))
const dot=(a,b)=>a.reduce((r,x,i)=>r+x*b[i],0)
it('counts only articulated joints, in parent-first order',()=>{
 for(const id of families){
  const r=sampleBody(createBody(id),0)
  expect(r.joints.length).toBe(id==='duck'?91:100)
  const names=new Set()
  for(const [i,{name,parent}] of r.joints.entries()){
   expect(names.has(name)).toBe(false)
   if(i)expect(names.has(parent)).toBe(true)
   else expect(parent).toBeNull()
   names.add(name)
  }
  for(const e of r.tips)expect(names.has(e.name)).toBe(false)
  expect(Object.keys(r.points).length).toBe(r.joints.length+r.tips.length)
 }
})
it('keeps limb lengths and support feet even at the limits of the controls',()=>{
 for(const id of families)for(const leg of [.8,1,1.2]){
  const body=createBody(id,{width:1.2,height:1.65,arm:2-leg,leg})
  const f=body.family
  for(const action of actions)for(let i=0;i<32;i++){
   const {points:p}=sampleBody(body,i/8,{action})
   const floor=f.ankle*body.height
   expect(Math.min(p['left.ankle'][1],p['right.ankle'][1])).toBeCloseTo(floor,7)
   for(const side of sides){
    const L=(a,b)=>len(p[side+'.'+a],p[side+'.'+b])/body.height
    const ll=(f.hip-f.ankle+.009)*leg
    expect(L('hip','knee')).toBeCloseTo(ll*.49,7)
    expect(L('knee','ankle')).toBeCloseTo(ll*.51,7)
    expect(L('shoulder','elbow')).toBeCloseTo(body.arm*f.arm*.52,7)
    expect(L('elbow','wrist')).toBeCloseTo(body.arm*f.arm*.48,7)
   }
  }
 }
})
it('keeps a full grip on a cylinder on both sides through forearm roll',()=>{
 for(const id of families)for(const side of sides)for(const roll of [-1.57,-.44,0,.7,1.57]){
  const r=sampleBody(createBody(id),1,{action:'staff',side,roll})
  const {axis,position,radius}=r.sockets[side+'.grip']
  const plane=a=>a.map((x,i)=>x-axis[i]*dot(a,axis))
  for(const finger of fingers){
   const key=side+'.'+finger
   let gap=Infinity
   for(let i=0;i<3;i++){
    const a=plane(sub(r.points[key+i],position))
    const b=plane(sub(r.points[key+(i===2?'Tip':i+1)],position))
    const v=sub(b,a),t=Math.max(0,Math.min(1,-dot(v,a)/dot(v,v)))
    const pad=(finger==='thumb'?.0059:.0049)*(1-.07*i)*radius/.008
    gap=Math.min(gap,Math.hypot(...a.map((x,j)=>x+t*v[j]))-radius-pad)
   }
   expect(Math.abs(gap)).toBeLessThan(.0001)
  }
 }
})
it('drives each finger independently without changing the other hand',()=>{
 for(const id of families)for(const side of sides){
  const body=createBody(id)
  const r=sampleBody(body,.4,{gesture:'open',side})
  for(const [i,f] of fingers.entries()){
   const q=sampleBody(body,.4,{gesture:'custom',side,curls:fingers.map((_,j)=>+(j===i))})
   for(const key of Object.keys(r.points)){
    if(!key.startsWith(side+'.'+f))expect(q.points[key]).toEqual(r.points[key])
   }
   expect(len(q.points[side+'.'+f+'Tip'],r.points[side+'.'+f+'Tip'])).toBeGreaterThan(.01)
  }
 }
})
it('produces identity bind matrices and transforms every pivot to its posed position',()=>{
 for(const id of families){
  const body=createBody(id),rest=sampleBody(body,0,{gesture:'open'}),bind=matrices(rest)
  const identity=skinPalette(bind,bind)
  for(const [i,v] of identity.entries())expect(v).toBeCloseTo(+(i%16%5===0),5)
  for(const action of actions){
   const pose=sampleBody(body,1.24,{action}),m=skinPalette(bind,matrices(pose))
   for(const [i,{name}] of rest.joints.entries()){
    for(let d=0;d<3;d++){
     const v=[...rest.points[name],1].reduce((r,x,j)=>r+x*m[i*16+4*j+d],0)
     expect(v).toBeCloseTo(pose.points[name][d],5)
    }
   }
  }
 }
})
it('rejects invalid dimensions and poses',()=>{
 expect(()=>createBody('duck',{leg:0})).toThrow()
 expect(()=>sampleBody(createBody('humanoid'),1,{roll:NaN})).toThrow()
 expect(()=>skinPalette(...families.map(id=>matrices(sampleBody(createBody(id),0))))).toThrow()
})
it('preserves the full-body pose when inspecting a hand and swings the arms opposite the legs',()=>{
 for(const id of families){
  const b=createBody(id)
  for(const action of actions){
   const f={action,roll:.85,side:'left'}
   const p=sampleBody(b,0,f).points
   expect(sampleBody(b,0,{...f,isolated:true}).points).toEqual(p)
   if(action==='walk')expect((p['left.ankle'][2]-p['right.ankle'][2])*(p['left.wrist'][2]-p['right.wrist'][2])).toBeLessThan(0)
  }
 }
})
