import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {it,expect} from 'vitest'
import {evalinModel} from '../features/map/prometheus/evalin-42.js'
import {spearFlourishDuration} from '../features/map/prometheus/evalin-flourish.js'

const raw=gunzipSync(readFileSync('features/map/prometheus/evalin-42.bin'))
const rig=evalinModel(new Uint8Array(raw).buffer)
const bones=Object.fromEntries(rig.info.bones.map((b,i)=>[b.name,i]))
const opts={source_type:'character',evalin134:true,evalin136:true,armed:true,motion:'spear-flourish'}
const sample=(motionTime,extra)=>rig.sample(0,142,{...opts,motionTime,...extra})
const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))

// Evaluate the actual skinning palette, undoing the map's Y reflection.
function point(rows,name,[x,y,z]){
  return [0,1,2].map(k=>{
    const j=12*bones[name]+4*k
    return (k===1?-1:1)*(rows[j]*x+rows[j+1]*y+rows[j+2]*z+rows[j+3])
  })
}

it('turns the real shaft three times and lets the free hand unwind at every pass',()=>{
  let last,angle=0,previousTip
  const catches=[],previousWrist=[]
  for(let n=0;n<=360;n++){
    const t=n/100,rows=sample(t)
    expect(rows.every(Number.isFinite)).toBe(true)
    const shaft=z=>point(rows,'finery',[-.201,.084,z])
    const tip=shaft(1.272),butt=shaft(-.111)
    expect(distance(tip,butt)).toBeCloseTo(1.383,5)
    expect(Math.min(tip[2],butt[2])).toBeGreaterThan(.07)
    if(previousTip)expect(distance(tip,previousTip)).toBeLessThan(.11)
    previousTip=tip
    const {palms}=rig.trace
    expect(Math.max(...palms.map(p=>p.close))).toBeCloseTo(1,6)
    for(const [i,palm] of palms.entries()){
      // No wrist flips at the catches. Follow each local Y (grip) axis.
      const offset=12*bones['w'+i]
      const axis=[1,5,9].map(j=>rows[offset+j])
      if(previousWrist[i])expect(distance(axis,previousWrist[i])).toBeLessThan(.25)
      previousWrist[i]=axis
      if(palm.close<1)continue
      expect(distance(palm.grip,shaft(palm.at))).toBeLessThan(.0001)
      if(t<.39)continue
      const wrist='w'+i,[x,y,z]=rig.info.bones[bones[wrist]].origin
      const socket=point(rows,wrist,[x+(i?.016:-.016),y+.016,z-.053])
      expect(distance(socket,shaft(palm.at))).toBeLessThan(.0001)
    }
    if(t<.86||t>2.86)continue
    const a=Math.atan2(tip[0]-butt[0],tip[2]-butt[2])
    if(last!==undefined)angle+=Math.atan2(Math.sin(a-last),Math.cos(a-last))
    last=a
    const open=palms.findIndex(h=>h.close<.1)
    if(open!==-1&&catches.at(-1)!==1-open)catches.push(1-open)
  }
  expect(angle/(2*Math.PI)).toBeCloseTo(3,1)
  expect(catches).toEqual([0,1,0,1,0,1])
})

it('steps out, plants both webs and locks the point forward with two hands',()=>{
  sample(0)
  const idle=rig.trace
  sample(2.84)
  expect(rig.trace.feet[1][2]-idle.feet[1][2]).toBeGreaterThan(.09)
  sample(spearFlourishDuration)
  const {feet,root,palms,tip,axis}=rig.trace
  for(const [i,foot] of feet.entries())expect(foot[2]).toBeCloseTo(idle.feet[i][2],5)
  expect(feet[1][1]-idle.feet[1][1]).toBeGreaterThan(.12)
  expect(root[2]).toBeLessThan(idle.root[2]-.07)
  expect(palms.map(p=>p.close)).toEqual([1,1])
  expect(distance(palms[0].grip,palms[1].grip)).toBeGreaterThan(.4)
  expect(axis[1]).toBeGreaterThan(.6)
  expect(tip[1]).toBeGreaterThan(.85)
})

it('starts exactly in idle, supports seeking and stays clear of attacks, empty hands and gait',()=>{
  const idle=rig.sample(0,0,{...opts,motion:null}).slice()
  expect(sample(-1)).toEqual(idle)
  const spin=sample(1.74).slice(),lock=sample(spearFlourishDuration).slice()
  expect(sample(78)).toEqual(lock)
  expect(sample(1.74,{mirror:true})).toEqual(spin) // actor skinning mirrors the complete pose
  expect(rig.sample(0,1.74,opts)).toEqual(spin)
  for(const [clip,extra] of [[42,{u:.11}],[9,{u:-.31}],['hit',{u:.28}],[0,{armed:false}],
    [0,{walk:[.2,1]}],[0,{gait:{phase:.2,weight:1,stride:.29}}]]){
    const frame={...opts,...extra,motionTime:1.74}
    const expected=rig.sample(clip,.8,{...frame,motion:null}).slice()
    expect(rig.sample(clip,.8,frame)).toEqual(expected)
    expect(rig.trace.palms).toBeUndefined()
  }
})

it('keeps the normal armed pose for non-player ducks even on the heroes side',()=>{
  const idle=rig.sample(0,142,{...opts,motion:null}).slice()
  for(const source_type of ['npc','monster',undefined]){
    expect(sample(1.74)).not.toEqual(idle)
    expect(sample(1.74,{source_type,side:'heroes'})).toEqual(idle)
    expect(rig.trace.palms).toBeUndefined()
  }
})
