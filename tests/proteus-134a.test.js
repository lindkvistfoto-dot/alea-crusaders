import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {evalinModel} from '../features/map/prometheus/evalin-42.js'
import {pose} from '../dev-tests/proteus-134a/motion.js'

const rig=evalinModel(gunzipSync(readFileSync('features/map/prometheus/evalin-42.bin')).buffer)
function sample(t,action,mirror=false,preview=true){
 const f=pose(t,action,mirror)
 return rig.sample(f.clip,t,{...f,evalin134:preview}).slice()
}
it('keeps both hands and every bone finite across the eight studies',()=>{
 for(const a of ['idle','walk','last','throw','hit','block','empty','stab']){
  for(const left of [false,true])for(let i=0;i<100;i++){
   const m=sample(i*.042,a,left)
   if(m.length!==68*12||!m.every(Number.isFinite))throw Error(a+' '+i)
  }
 }
})
it('recovers the same flight without sampling the release frame',()=>{
 const first=sample(1.34,'last')
 sample(1.21,'last')
 expect(sample(1.34,'last')).toEqual(first)
 expect(rig.trace.tip[1]).toBeGreaterThan(3)
})
it('only re-equips when another spear exists',()=>{
 for(const a of ['last','throw']){
  const visible=t=>rig.indexCount(pose(t,a,false))>rig.info.body
  expect([1.2,1.32,1.44,2.2,3].map(visible)).toEqual([true,true,false,a==='throw',a==='throw'])
 }
 expect(sample(3,'last')).toEqual(sample(3,'empty'))
})
it('leads with eyes before the head and preserves planted feet',()=>{
 function bone(m,name){const i=rig.info.bones.findIndex(b=>b.name===name)*12;return m.slice(i,i+12)}
 const old=sample(.36,'idle',false,false),current=sample(.36,'idle')
 expect(bone(old,'eyeL')).not.toEqual(bone(current,'eyeL'))
 for(const t of [.1,.31,.52,.79]){
  sample(t,'walk',false,false)
  const before=rig.trace.feet
  sample(t,'walk')
  rig.trace.feet.flat().forEach((value,i)=>expect(value).toBeCloseTo(before.flat()[i],10))
 }
})
