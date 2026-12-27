import {pane} from '../proteus-132/stage.js'
import {stats} from '../proteus-132/view/bench.js'
import {profile,names,fits,pressure} from './policy.js'
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
const pause=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0))

// Render slots are separate Pixi instances. Decoded immutable Lyra bytes are
// shared on the CPU. GPU resources, transforms and uniforms stay device-local.
export function engine(hosts,say,fail){
 const pool=new Map(),cache=new Map()
 let active=[],fallback=[],pressureCheck=pressure(),token=0
 const key=(i,tier,o)=>[i,tier,o.api,o.shadows,tier==='opt'?o.width:0].join('/')
 const memory=()=>[...pool.values()].reduce((s,p)=>s+p.mem(),0)
 const dispose=p=>{pool.delete(p.key);p.destroy()}
 function show(pair){
  for(const [i,p] of pair.entries()){
   const host=hosts[i]
   if(p&&host.firstChild!==p.scene.canvas)host.replaceChildren(p.scene.canvas)
   if(!p)host.replaceChildren()
  }
  active=pair;pressureCheck=pressure()
 }
 async function load(i,tier,o,check,time){
  if(tier==='off')return null
  const k=key(i,tier,o)
  if(pool.has(k)){const p=pool.get(k);p.fresh=false;return p}
  const options={cache,yield:pause,...(tier==='opt'?profile(o.width):{})}
  say('Förbereder '+names[tier]+' …')
  const p=await pane(!i,tier==='opt'?'maxi':tier,o,say,fail,options)
  p.key=k;p.label=tier;p.fresh=true
  pool.set(k,p)
  const limit=performance.now()+240000
  try{
   const sample={}
   while(!p.draw(time,o,sample)){
    check()
    if(performance.now()>limit)throw Error('Modellen tog för lång tid att ladda.')
    await frame()
   }
   p.triangles=sample.triangles
  }catch(e){dispose(p);throw e}
  return p
 }
 function draw(pair,t,o,record){
  if(pair.some(p=>p&&!p.scene.canDraw()))return false
  for(const [i,p] of pair.entries())if(p){
   const sample=record?{token:record.token,phase:1,receiveGPU:ms=>record.gpu[i].push(ms)}:{}
   if(!p.draw(t,o,sample))return false
   p.triangles=sample.triangles
   if(record){
    if(sample.drawn!==(i?1:8))record.complete=false
    record.drawn[i]=sample.drawn
    if(sample.drain)record.drains[i]=sample.drain
   }
  }
  return true
 }
 async function warm(pair,o,count,check){
  const times=[],record=probe()
  const start=performance.now()
  let skip=count?8:0
  while(times.length<=count){
   check()
   const now=await frame()
   if(performance.now()-start>240000)throw Error('Tidsgräns för kalibrering.')
   if(!draw(pair,(1.5+times.length/60)%6,o,skip?null:record))continue
   if(skip){skip--;continue}
   times.push(now)
  }
  await Promise.all(record.drains.map(f=>f?.()))
  const gaps=times.slice(1).map((t,i)=>t-times[i])
  return {count,tiers:pair.map(p=>p?.label||'off'),fps:count?1000*count/(times.at(-1)-times[0]):null,
   p95:stats(gaps)?.p95,gpu:record.gpu.map(values=>stats(values)?.median??null)}
 }
 function probe(){return {gpu:[[],[]],token:++token,drawn:[],drains:[],complete:true}}
 async function prepare(o,check,time){
  const start=performance.now(),calibration=[]
  const auto=o.map==='auto',swap=o.map==='swap'
  const allowed=new Set([key(1,o.close,o),...(auto?['bas','pixi','opt']:swap?['pixi','opt']:[o.map]).map(k=>key(0,k,o))])
  // Retire idle profiles before loading. Keep the currently visible scene
  // intact until the first frame from its replacement is available.
  for(const p of pool.values())if(!active.includes(p)&&!allowed.has(p.key))dispose(p)
  const close=await load(1,o.close,o,check,time)
  const candidates=[]
  let chosen=null
  for(const name of auto?['pixi','opt','bas']:swap?['pixi','opt']:[o.map]){
   check()
   if(name==='opt'&&auto&&!chosen)continue
   const pair=[await load(0,name,o,check,time),close]
   if(auto&&pair.some(p=>p?.scene.software))throw Error('Auto kräver hårdvaruacceleration. Välj ett manuellt läge.')
   say((auto?'Kalibrerar ':'Förbereder ')+names[name]+' · Kamera 2 '+names[o.close])
   if(swap){
    await warm(pair,o,3,check)
    candidates.push(pair)
    chosen??=pair
    continue
   }
   if(!auto){chosen=pair;break}
   const report=await warm(pair,o,42,check)
   calibration.push(report)
   if(name==='bas'&&!chosen||name!=='bas'&&fits(report,60))chosen=pair
   candidates.push(pair)
  }
  if(auto&&!calibration.some(r=>fits(r,60))&&o.close==='maxi'){
   say('Kontrollerar BAS med Kamera 2 i 3D')
   const pair=[chosen[0],await load(1,'pixi',o,check,time)]
   const report=await warm(pair,o,42,check)
   calibration.push(report)
   if(fits(report,60)||report.fps>calibration.at(-2).fps*1.1)chosen=pair
  }
  check()
  const byTier=tier=>candidates.find(pair=>pair[0].label===tier)
  fallback=chosen[0].label==='opt'?[byTier('pixi'),byTier('bas')]:chosen[0].label==='pixi'?[byTier('bas')]:[]
  fallback=swap?[byTier("opt")]:fallback.filter(Boolean)
  for(const p of chosen)if(p&&(swap||auto||!p.fresh)){
   const sample={}
   while(!p.draw(time,o,sample)){check();await frame()}
   p.triangles=sample.triangles
  }
  const kept=new Set([chosen,...fallback].flat())
  for(const p of pool.values())if(!kept.has(p))dispose(p)
  show(chosen)
  for(const p of chosen)if(p)p.fresh=false
  return {calibration,setupMs:performance.now()-start}
 }
 function step(t,o,record,gap){
  if(active.some(p=>p&&!p.scene.canDraw()))return false
  const swap=o.map==='swap'&&record?.frames>0&&record.measuredMs>=5000*(record.changes.length+1)&&record.measuredMs<o.duration*1000-250
  const change=swap||o.map==='auto'&&fallback.length&&pressureCheck(gap,60,record?.gpu.map(a=>stats(a.slice(-6))?.median||0))
  const pair=change?fallback[0]:active
  if(!draw(pair,t,o,record))return false
  const previous=record?.changes.at(-1)
  if(previous&&previous.gapAfter===undefined)previous.gapAfter=gap
  if(change){
   const from=active[0].label
   fallback.shift();if(swap)fallback.push(active);show(pair)
   record?.changes.push({from,to:pair[0].label,atFrame:record.frames,measuredMs:record.measuredMs,gapBefore:gap})
  }
  return true
 }
 return {prepare,probe,step,memory,get active(){return active},
  reset(){pressureCheck=pressure()},destroy(){for(const p of pool.values())dispose(p);cache.clear()}}
}
