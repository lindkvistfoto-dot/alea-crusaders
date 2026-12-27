import {afterEach,expect,it,vi} from 'vitest'
import {fits,pressure,profile,steps,verdict} from '../dev-tests/proteus-133/policy.js'
import {engine} from '../dev-tests/proteus-133/engine.js'
import {pane} from '../dev-tests/proteus-132/stage.js'
vi.mock('../dev-tests/proteus-132/stage.js',()=>({pane:vi.fn()}))
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})

function harness(costs={}){
 let time=0
 vi.stubGlobal('requestAnimationFrame',fn=>fn(time+=1000/60))
 const destroy=vi.fn()
 pane.mockImplementation(async(board,tier)=>({
  scene:{canDraw:()=>true,canvas:{tier}},mem:()=>50,destroy,
  draw(t,o,s){
   s.drawn=board?8:1;s.triangles=100
   s.receiveGPU?.(costs[(board?'map':'camera')+tier]??6)
   return true
  }
 }))
 const hosts=[0,1].map(()=>({replaceChildren(x){this.firstChild=x}}))
 const lab=engine(hosts,()=>{},()=>{})
 return {lab,hosts,destroy}
}
const opts={map:'auto',close:'maxi',api:'webgpu',width:1500,shadows:true}
it('selects by measured headroom and holds camera 2 through both hot switches',async()=>{
 const {lab,hosts,destroy}=harness()
 await lab.prepare(opts,()=>{},1.5)
 const camera=hosts[1].firstChild
 expect(lab.active[0].label).toBe('opt')
 const r={...lab.probe(),changes:[]}
 for(let i=0;i<120;i++)lab.step(i/30,opts,r,33.33)
 expect(r.changes.map(c=>c.to)).toEqual(['pixi','bas'])
 expect(hosts[1].firstChild).toBe(camera)
 expect(destroy).not.toHaveBeenCalled()
 expect(pane).toHaveBeenCalledTimes(4)
 for(let i=0;i<300;i++)lab.step(i/60,opts,r,16)
 expect(lab.active[0].label).toBe('bas')
 lab.destroy()
 expect(destroy).toHaveBeenCalledTimes(4)
})
it('avoids costly MAX and never upgrades mid-action',async()=>{
 const {lab}=harness({mapmaxi:25})
 await lab.prepare(opts,()=>{},1.5)
 expect(lab.active.map(p=>p.label)).toEqual(['pixi','maxi'])
})
it('tries reducing camera 2 only after BAS fails',async()=>{
 const {lab}=harness({cameramaxi:21})
 const r=await lab.prepare(opts,()=>{},0)
 expect(r.calibration.map(c=>c.tiers)).toEqual([['pixi','maxi'],['bas','maxi'],['bas','pixi']])
 expect(lab.active.map(p=>p.label)).toEqual(['bas','pixi'])
})
it('keeps reference settings intact and reuses the camera across trials',async()=>{
 const {lab}=harness()
 for(const map of ['maxi','opt','pixi'])await lab.prepare({...opts,map},()=>{},1)
 expect(pane.mock.calls.filter(([board])=>!board)).toHaveLength(1)
 expect(pane.mock.calls[1][5].stride).toBeUndefined()
 expect(pane.mock.calls[2][5].stride).toBe(4)
 expect(pane.mock.calls[0][5].cache).toBe(pane.mock.calls[2][5].cache)
})
it('does not count a single stutter or trust short tests',()=>{
 const watch=pressure()
 expect(Array.from({length:100},(_,i)=>watch(i===7?120:16.67,60)).some(Boolean)).toBe(false)
 expect(fits({count:42,p95:16.7,fps:60,gpu:[null,10]},60)).toBe(true)
 expect(verdict({complete:true,frames:890,elapsed:15000})).toBe('Ofullständigt')
 expect(verdict({software:true})).toBe('Mjukvarurendering')
 expect(steps.map(s=>s[3])).toEqual([1500,1500,1500,1500,1500,1500,1920,2560])
 expect(profile(2560).medium).toEqual([])
})
it('switches ready canvases at five second intervals with no factory calls',async()=>{
 const {lab,hosts,destroy}=harness(),o={...opts,map:'swap',duration:15}
 await lab.prepare(o,()=>{},0)
 const camera=hosts[1].firstChild
 const r={...lab.probe(),frames:1,changes:[],measuredMs:0}
 for(let i=0;i<900;i++){
  r.measuredMs=i*1000/60
  lab.step(i/60,o,r,16.67)
  r.frames++
 }
 expect(r.changes.map(c=>[c.from,c.to,c.gapAfter])).toEqual([['pixi','opt',16.67],['opt','pixi',16.67]])
 expect(hosts[1].firstChild).toBe(camera)
 expect(destroy).not.toHaveBeenCalled()
 expect(pane).toHaveBeenCalledTimes(3)
})
