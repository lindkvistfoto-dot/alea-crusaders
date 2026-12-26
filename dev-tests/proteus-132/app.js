import './style.css'
import {panel} from './panel.js'
import {readPack} from './pack.js'
import {pane} from './stage.js'
import {steps,status,nextStep} from './plan.js'
import {titles} from './view/actor.js'
import {stats,downloadBench} from './view/bench.js'
import {controller} from './view/adaptive.js'
import floor from '../party-panel/scene/kryptan.webp?inline'

document.title='PROTEUS 132 · Strid i Kryptan'
document.body.id='trial132'
document.body.innerHTML=panel
const $=id=>document.getElementById(id),v=id=>$(id).value
const say=s=>$('state').textContent=s
const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve))
const panes=[],controls=[controller(),controller()],results=[]
const hosts=[$('board'),$('portrait')]
const setting=['map','close','width','shadows','api','start']
let busy=false,running=false,playing=false,dirty=false,abort=false,broken=false
let t=1.5,last=0,live=[],active,trial=null
const options=()=>({map:v('map'),close:v('close'),width:+v('width'),api:v('api'),
 shadows:$('shadows').checked,day:v('day'),spell:v('spell'),torch:$('torch').checked,
 yaw:+v('yaw'),target:+v('target')})
if(!navigator.gpu)$('api').value='webgl'
function ready(){
 $('pack').hidden=true
 $('start').disabled=false
 say('Lyra 131 är laddad. Starta scenen för att kontrollera båda vyerna.')
}
if(window.lyra&&window.binary&&window.rigData)ready()
$('file').onchange=async()=>{
 say('Verifierar modellfilen …')
 try{await readPack($('file').files[0]);ready()}catch(e){say(e.message)}
}
const art='url("'+floor+'")'
$('board').style.backgroundImage='linear-gradient(#0b101a40,#0b101a40),'+art
$('board').style.backgroundSize='100% 100%, 441.05% 467.64%'
$('board').style.backgroundPosition='center, 15.28% 54.29%'
function lock(){
 for(const id of setting)$(id).disabled=busy||running
 $('tools').disabled=busy||running||!active
 $('stop').hidden=!running
 $('json').disabled=!results.length
}
function reset(fresh=false){
 last=0;live=[]
 controls.forEach(c=>c.reset('132',fresh))
}
function play(on){
 playing=on;reset()
 $('play').textContent=on?'Pausa':'Spela'
}
function stop(){abort=true;play(false)}
function failed(error){
 stop();broken=true;dirty=false
 console.error(error)
 say('Provet stoppades. '+(error?.message||'Grafikenheten kopplades från.')+' Prova BAS eller WebGL 2.')
}
function dispose(i){
 const p=panes[i]
 if(!p)return
 const c=p.scene.canvas
 const image=document.createElement('canvas')
 image.width=c.width;image.height=c.height;image.style.cssText=c.style.cssText
 image.getContext('2d').drawImage(c,0,0)
 hosts[i].replaceChildren(image)
 p.destroy();panes[i]=null
}
function tag(){
 const [a,b]=panes
 $('boardTag').textContent='80° · '+titles[a.tier]+' · 8 figurer'
 $('lensTag').textContent=b?'Kamera 2 · '+titles[b.tier]:''
 $('lens').hidden=!b
 document.querySelector('.views').classList.toggle('solo',!b)
 $('device').textContent='PixiJS 3D · '+a.scene.name+(panes.some(p=>p?.scene.software)?' · mjukvarurendering':'')
 $('meter').textContent=panes.filter(Boolean).reduce((n,p)=>n+p.triangles,0).toLocaleString('sv-SE')+' trianglar · '+Math.round(panes.filter(Boolean).reduce((n,p)=>n+p.mem(),0)/1048576)+' MiB i Pixi'
}
async function configure(o,auto=false){
 busy=true;lock()
 const begin=performance.now()
 try{
  for(const [i,tier] of [o.map,o.close].entries()){
   const key=JSON.stringify([tier,o.api,o.shadows])
   if(!broken&&panes[i]?.key===key)continue
   dispose(i)
   if(tier==='off')continue
   say('Förbereder '+titles[tier]+' …')
   const p=await pane(!i,tier,o,say,failed)
   p.key=key;panes[i]=p
  }
  broken=false
  for(const p of panes)if(p){
   p.sample={drawn:0,triangles:0}
   const timeout=performance.now()+240000
   while(!p.draw(t,o,p.sample)){
    if(broken||performance.now()>timeout)throw Error('Kunde inte färdigställa 3D-vyn.')
    await raf()
   }
   p.triangles=p.sample.triangles
  }
  for(const [i,p] of panes.entries())if(p)hosts[i].replaceChildren(p.scene.canvas)
  active=o
  tag();reset(!auto);dirty=false
  say('Redo · '+Math.round(performance.now()-begin)+' ms för att förbereda vyerna')
 }finally{busy=false;lock()}
}
function change(o,auto=false){return configure(o,auto).catch(failed)}
$('start').onclick=()=>{play(false);change(options())}
$('play').onclick=()=>play(!playing)
$('time').oninput=()=>{play(false);t=+v('time')/100;dirty=true}
for(const id of ['day','torch','spell','yaw','target'])$(id).oninput=()=>{
 if(!active)return
 Object.assign(active,{day:v('day'),torch:$('torch').checked,spell:v('spell'),yaw:+v('yaw'),target:+v('target')})
 dirty=true;reset(true)
}
$('stop').onclick=stop
$('json').onclick=()=>downloadBench({version:132,created:new Date().toISOString(),results},'PROTEUS_132.json')
function updateTime(){
 $('time').value=Math.floor(t*100)
 $('sec').textContent=t.toFixed(2).replace('.',',')+' s'
}
function feedback(now){
 const tiers=[active.map,active.close]
 const advice=panes.map((p,i)=>p&&controls[i].sample(now,tiers[i],active.target))
 const i=nextStep(advice,tiers)
 if(i===undefined)return
 const key=i?'close':'map',to=advice[i].to
 $(key).value=to
 const event={at:t,key,from:tiers[i],to}
 const record=trial,begin=performance.now()
 if(record)record.changes.push(event)
 change({...active,[key]:to},true).then(()=>{event.ms=performance.now()-begin})
}
function tick(now){
 requestAnimationFrame(tick)
 if(!active||broken||busy||running&&!trial||document.hidden||!(playing||dirty))return
 try{
  if(panes.some(p=>p&&!p.scene.canDraw()))return
  const gap=last?now-last:0
  if(playing)t=(t+gap/1000)%6
  const start=performance.now(),record=trial
  for(const [i,p] of panes.entries())if(p){
   const sample=record?{token:record.id,phase:1,receiveGPU:ms=>record.gpu[i].push(ms)}:null
   if(!p.draw(t,active,sample||undefined))return
   if(record)record.drawn[i]=sample.drawn
  }
  dirty=false;updateTime()
  if(record){
   if(!record.start)record.start=now
   const age=now-record.start
   if(age>=2000){
    record.times.push(now);record.cpu.push(performance.now()-start)
    if(record.times.length%10===1)say(record.title+' · '+Math.max(0,Math.ceil((62000-age)/1000))+' s kvar')
    if(now-record.times[0]>=60000){play(false);record.done=true;return}
   }
  }
  if(playing){
   last=now
   if(gap)live.push(gap)
   if(live.length>=30){
    const s=stats(live);live=[]
    if(!record)say((1000/s.mean).toFixed(1)+' fps · P95 '+s.p95.toFixed(1)+' ms')
   }
   if(active.target)feedback(now)
  }
 }catch(e){failed(e)}
}
requestAnimationFrame(tick)
function result(r){
 const {times,cpu,gpu,start,done,...row}=r
 const intervals=times.slice(1).map((t,i)=>t-times[i])
 row.elapsed=times.length?times.at(-1)-times[0]:0
 row.frames=times.length;row.intervals=stats(intervals)
 row.long=intervals.filter(x=>x>50).length
 row.fps=row.elapsed?1000*intervals.length/row.elapsed:null
 row.cpuMs=stats(cpu);row.gpuMs=gpu.map(stats)
 row.aborted=!done||abort
 row.memoryBytes=panes.map(p=>p?.mem())
 row.finalTiers=[active.map,active.close]
 row.verdict=status(row)
 results.push(row)
 $('results').textContent=results.map(x=>x.title+'   ·   '+x.verdict+'   ·   '+(x.fps?x.fps.toFixed(1)+' fps   ·   P95 '+x.intervals.p95.toFixed(1)+' ms   ·   '+x.long+' över 50 ms':'utan bildmått')).join('\n')
}
async function measure(all){
 play(false);running=true;abort=false;lock()
 const selected=options()
 const tests=all?steps:[['Eget prov',selected.map,selected.close,selected.target]]
 try{
  for(const [name,map,close,target] of tests){
   if(abort)break
   t=1.5
   const o={...selected,map,close,target}
   for(const k of ['map','close','target'])$(k).value=o[k]
   await configure(o)
   if(abort)break
   say(name+' · uppvärmning')
   trial={id:Date.now(),title:name,config:{...o},api:panes[0].scene.name,dual:!!panes[1],software:panes.some(p=>p?.scene.software),
    times:[],gpu:[[],[]],cpu:[],drawn:[],changes:[],triangles:panes.map(p=>p?.triangles)}
   play(true)
   while(!trial.done&&!abort)await raf()
   while(busy)await raf()
   result(trial);trial=null
  }
  if(!broken)say(abort?'Avbrutet. Delresultat kan sparas.':'Klart. Spara JSON för jämförelsen.')
 }catch(e){failed(e)}
 finally{play(false);trial=null;running=false;lock()}
}
$('suite').onclick=()=>measure(true)
$('single').onclick=()=>measure(false)
document.addEventListener('visibilitychange',()=>{if(document.hidden&&running)stop();reset()})
window.addEventListener('pagehide',()=>{stop();for(const p of panes)p?.destroy()})
