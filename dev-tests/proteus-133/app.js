import './style.css'
import {panel} from './panel.js'
import {readPack} from '../proteus-132/pack.js'
import {stats,downloadBench} from '../proteus-132/view/bench.js'
import {steps,names,verdict} from './policy.js'
import {engine} from './engine.js'
import floor from '../party-panel/scene/kryptan.webp?inline'

document.title='PROTEUS 133 · Kamera 2'
document.body.id='trial132'
document.body.innerHTML=panel
const $=id=>document.getElementById(id),v=id=>$(id).value
const say=s=>$('state').textContent=s
const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve))
const results=[],settings=['map','close','width','shadows','api','start']
let busy=false,running=false,playing=false,dirty=false,abort=false,broken=false
let t=1.5,last=0,live=[],active,trial=null,setup
const lab=engine([$('board'),$('portrait')],say,failed)
const options=()=>({map:v('map'),close:v('close'),width:+v('width'),api:v('api'),
 shadows:$('shadows').checked,day:v('day'),spell:v('spell'),torch:$('torch').checked,
 yaw:+v('yaw'),duration:+v('duration')})
if(!navigator.gpu)$('api').value='webgl'
function ready(){
 $('pack').hidden=true
 $('start').disabled=false
 say('Starta 3D för att förbereda vyerna.')
}
if(window.lyra&&window.binary&&window.rigData)ready()
$('file').onchange=async()=>{
 say('Verifierar modellfilen …')
 try{await readPack($('file').files[0]);ready()}catch(e){say(e.message)}
}
$('board').style.backgroundImage='linear-gradient(#0b101a40,#0b101a40),url("'+floor+'")'
$('board').style.backgroundSize='100% 100%, 441.05% 467.64%'
$('board').style.backgroundPosition='center, 15.28% 54.29%'
function lock(){
 for(const id of settings)$(id).disabled=busy||running
 $('tools').disabled=busy||running||!active
 $('stop').hidden=!running
 $('json').disabled=!results.length
}
function reset(){last=0;live=[];lab.reset()}
function play(on){
 playing=on;reset()
 $('play').textContent=on?'Pausa':'Spela'
}
function stop(){abort=true;play(false)}
function failed(error){
 stop();broken=true;dirty=false
 console.error(error)
 say('Provet stoppades. '+(error?.message||'Grafikenheten kopplades från.')+' Ladda om och prova BAS eller WebGL 2.')
}
function check(){
 if(abort||broken)throw new DOMException('Avbrutet','AbortError')
}
const tiers=()=>lab.active.map(p=>p?.label||'off')
const triangles=()=>lab.active.map(p=>p?.triangles||0)
function tag(){
 const [a,b]=lab.active
 $('boardTag').textContent='80° · '+names[a.label]+' · 8 figurer'
 $('lensTag').textContent=b?'Kamera 2 · '+names[b.label]:''
 $('lens').hidden=!b
 document.querySelector('.views').classList.toggle('solo',!b)
 $('device').textContent='PixiJS 3D · '+a.scene.name+(lab.active.some(p=>p?.scene.software)?' · mjukvarurendering':'')
 $('meter').textContent=triangles().reduce((n,t)=>n+t,0).toLocaleString('sv-SE')+' trianglar · '+Math.round(lab.memory()/1048576)+' MiB inkl. reserv'
}
function updateTime(){
 $('time').value=Math.floor(t*100)
 $('sec').textContent=t.toFixed(2).replace('.',',')+' s'
}
async function prepare(o){
 busy=true;lock()
 try{
  setup=await lab.prepare(o,check,t)
  active=o

  tag();reset();updateTime();dirty=false
  say('Redo · '+(setup.setupMs/1000).toFixed(1)+' s förberedelse')
 }finally{busy=false;lock()}
}
$('start').onclick=async()=>{
 play(false);abort=broken=false
 try{await prepare(options())}catch(e){failed(e)}
}
$('play').onclick=()=>play(!playing)
$('time').oninput=()=>{play(false);t=+v('time')/100;dirty=true}
for(const id of ['day','torch','spell','yaw'])$(id).oninput=()=>{
 if(id==='yaw')$('deg').textContent=v('yaw')+'°'
 if(!active)return
 Object.assign(active,{day:v('day'),torch:$('torch').checked,spell:v('spell'),yaw:+v('yaw')})
 dirty=true;reset()
}
$('stop').onclick=stop
$('json').onclick=()=>downloadBench({version:133,created:new Date().toISOString(),results},'PROTEUS_133.json')
function tick(now){
 requestAnimationFrame(tick)
 if(!active||broken||busy||running&&!trial||document.hidden||!(playing||dirty))return
 try{
  const gap=last?now-last:0,next=playing?(t+gap/1000)%6:t
  const start=performance.now(),record=trial,old=lab.active
  if(record)record.measuredMs=record.times.length?now-record.times[0]:0
  if(!lab.step(next,active,record,gap))return
  t=next
  if(old!==lab.active)tag()
  dirty=false;updateTime()
  if(record){
   if(!record.start)record.start=now
   const age=now-record.start
   if(age>=2000){
    record.times.push(now);record.cpu.push(performance.now()-start)
    record.frames++
    if(record.frames%10===1)say(record.title+' · '+Math.max(0,Math.ceil(active.duration-(age-2000)/1000))+' s kvar')
    if(now-record.times[0]>=1000*active.duration){play(false);record.done=true;return}
   }
  }
  if(playing){
   last=now
   if(gap)live.push(gap)
   if(live.length>=30){
    const s=stats(live);live=[]
    if(!record)say((1000/s.mean).toFixed(1)+' fps · P95 '+s.p95.toFixed(1)+' ms')
   }
  }
 }catch(e){failed(e)}
}
requestAnimationFrame(tick)
function result(r){
 const {times,cpu,gpu,start,done,drains,...row}=r
 const intervals=times.slice(1).map((t,i)=>t-times[i])
 row.elapsed=times.length?times.at(-1)-times[0]:0
 row.intervals=stats(intervals)
 row.long=intervals.filter(x=>x>50).length
 row.fps=row.elapsed?1000*intervals.length/row.elapsed:null
 row.cpuMs=stats(cpu);row.gpuMs=gpu.map(stats)
 row.aborted=!done||abort
 row.memoryBytes=lab.active.map(p=>p?.mem())
 row.residentBytes=lab.memory()
 row.finalTiers=tiers();row.finalTriangles=triangles()
 row.verdict=verdict(row)
 results.push(row)
 $('results').textContent=results.map(x=>x.title+'   ·   '+x.verdict+'   ·   '+(x.fps?x.fps.toFixed(1)+' fps   ·   P95 '+x.intervals.p95.toFixed(1)+' ms   ·   '+x.long+' över 50 ms':'utan bildmått')).join('\n')
}
async function measure(all){
 play(false);running=true;abort=broken=false;lock()
 const selected=options()
 const tests=all?steps:[['Eget prov',selected.map,selected.close,selected.width]]
 try{
  for(const [name,map,close,width] of tests){
   check()
   t=1.5
   const o={...selected,map,close,width}
   for(const k of ['map','close','width'])$(k).value=o[k]
   await prepare(o)
   check()
   say(name+' · uppvärmning')
   trial={...lab.probe(),...setup,id:Date.now(),title:name,config:{...o},api:lab.active[0].scene.name,dual:!!lab.active[1],software:lab.active.some(p=>p?.scene.software),
    times:[],frames:0,cpu:[],changes:[],initialTiers:tiers(),triangles:triangles()}
   play(true)
   while(!trial.done&&!abort)await raf()
   const record=trial;trial=null
   await Promise.all(record.drains.map(f=>f?.()))
   result(record)
  }
  if(!broken)say(abort?'Avbrutet. Delresultat kan sparas.':'Klart. Spara JSON för jämförelsen.')
 }catch(e){if(e.name==='AbortError'&&!broken)say('Avbrutet.');else failed(e)}
 finally{play(false);trial=null;running=false;lock()}
}
$('suite').onclick=()=>measure(true)
$('single').onclick=()=>measure(false)
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)stop();reset()})
window.addEventListener('pagehide',()=>{stop();lab.destroy()})
