import {expect,it} from 'vitest'
import {steps,valid,status,nextStep} from '../dev-tests/proteus-132/plan.js'
import {controller} from '../dev-tests/proteus-132/view/adaptive.js'
import {cast,frame} from '../dev-tests/proteus-132/stage.js'

it('runs both perspectives on the locked six-second clock',()=>{
 const o={width:1500,day:'night',torch:true,spell:'wall',yaw:90}
 const items=cast(4.5,o)
 expect(items.map(x=>x.model)).toEqual(['lyra','astrid',...Array(6).fill('guard')])
 expect(new Set(items.map(x=>x.id)).size).toBe(8)
 expect(items[0].data).toMatchObject({t:4.5,spell:'wall',charge:1})
 expect(frame(true,o).cam).toBeUndefined()
 expect(frame(false,o).cam.tx).toBeCloseTo(1)
 expect(frame(true,o).room.lamps).toHaveLength(1)
 expect(frame(false,{...o,torch:false}).room.lamps).toHaveLength(0)
 expect(steps).toHaveLength(5)
})
it('never promotes an incomplete or software run to a GPU result',()=>{
 const r={dual:true,elapsed:60000,drawn:[8,1],frames:3601,intervals:{n:3600,p95:16.7},fps:60,long:0}
 expect(status(r)).toBe('Nära 60 fps')
 for(const x of [{elapsed:59999},{drawn:[7,1]},{drawn:[8,0]},{software:true},{aborted:true},{frames:22}])
  expect(valid({...r,...x})).toBe(false)
})
it('reduces the board before camera 2 and restores the close-up first',()=>{
 expect(nextStep([{to:'bas'},{to:'pixi'}],['pixi','maxi'])).toBe(0)
 expect(nextStep([{to:'pixi'},{to:'maxi'}],['bas','pixi'])).toBe(1)
 const c=controller();c.reset('test')
 for(let i=1;i<=68;i++)expect(c.sample(i*36,'maxi',60)?.to).not.toBe('pixi')
 expect(c.sample(69*36,'maxi',60).to).toBe('pixi')
})
