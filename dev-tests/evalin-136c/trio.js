import {createScene,battleProfile} from '../../features/map/prometheus/pixi-scene.js'
import {presets} from '../../features/map/prometheus/quality.js'
import {evalinFrame} from '../../features/map/prometheus/evalin-events.js'

document.title='Evalin, Astrid och Lyra · DEV 136C'
document.body.innerHTML=`<style>
body{margin:0;background:#0a121b;color:#eee2cb;font:16px system-ui}
#trio{width:min(96vw,1200px);margin:3vh auto;display:block}
#trio header,#trio nav{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
#trio header{justify-content:space-between;margin-bottom:16px}
#trio h1{font:normal clamp(27px,4vw,47px) Georgia;margin:6px 0}
#trio small{font:13px monospace;color:#e3ba80;letter-spacing:1px}
#trio button,#trio select{font:inherit;background:#152733;color:#f4ead6;border:1px solid #576773;border-radius:8px;padding:8px 12px}
#trio button[aria-pressed=true]{background:#e3ba80;color:#142532}
#trio canvas{position:static!important;width:100%!important;height:auto!important;display:block}
#trio figure{background:radial-gradient(ellipse at 48% 42%,#50616a,#1a2e3b 65%,#0d1822);margin:12px 0;border-radius:15px;overflow:hidden;aspect-ratio:7/4}
#trio p{color:#bdced7;font-size:14px}
</style><main id="trio"><header><div><small>ALEA CRUSADERS　 /　 DEV　 /　 136C</small><h1>Astrid, Evalin och Lyra</h1></div>
<nav><button id="near" aria-pressed="true">Kamera 2</button><button id="map" aria-pressed="false">Stridsvy 80°</button></nav></header>
<figure id="stage"></figure><nav>
<select id="tier" aria-label="Grafiknivå"><option value="base3d">BAS</option><option value="real3d" selected>3D · Lyra 131</option><option value="max3d">MAX · Lyra 131</option></select>
<button id="play">Spela</button>
<label>Vinkel <input type="range" min="-180" max="180" value="0" id="yaw"></label>
<select id="day" aria-label="Ljus"><option value="day">Dag</option><option value="morning">Morgon</option><option value="night">Natt</option></select>
<button id="mirror">Byt spjuthand</button></nav>
<p id="info" role="status">Förbereder hjältarna …</p></main>`
const $=id=>document.querySelector('#trio #'+id)
const lyraLabels={pixi:'Lyra 131 · 3D',maxi:'Lyra 131 · MAX',legacy:'Lyra 127'}
let lyraLabel,scene,controller,board=false,t=.84,playing=false,previous=0,dirty=true,mirror=false,backend='webgpu'
const status=s=>$('info').textContent=s
const stop=()=>{controller?.abort();scene?.destroy();scene=null}
async function open(){
 stop()
 const c=controller=new AbortController()
 const profile=battleProfile({...presets[$('tier').value].pixi,camera2:!board})
 lyraLabel=lyraLabels[profile.lyraTier]??'Lyra BAS'
 status('Laddar '+$('tier').selectedOptions[0].text+' …')
 const load=()=>createScene({profile,backend,signal:c.signal,waitForAll:true,lost:()=>status('Grafiken kopplades från. Ladda om sidan.')})
 try{
  let next
  try{next=await load()}catch(e){
   if(c.signal.aborted||backend==='webgl')throw e
   backend='webgl';next=await load()
  }
  if(c.signal.aborted){next.destroy();return}
  scene=next
  $('stage').replaceChildren(scene.canvas)
  dirty=true;previous=0
 }catch(e){if(!c.signal.aborted)status('Kunde inte öppna vyn. '+e.message)}
}
function draw(){
 const w=1120,h=640,span=board?3.6:2.86,D=7,pitch=.12
 const rect={w,h,width:span*w/h,height:span,r:1,cx:0,cy:board?.16:0,timeOfDay:$('day').value,room:{lamps:[]},cameraTheme:'forest'}
 if(!board)rect.cam={mode:'portrait',mid:1.04,focus:'evalin',D,cw:w,ch:h,F:D*h/span,s:Math.sin(pitch),c:Math.cos(pitch),tx:0,tz:1,fov:360/Math.PI*Math.atan(span/(2*D))}
 const cast=['astrid','evalin','lyra'].map((model,i)=>({
  id:model,model,x:(i-1)*1.48,y:i===1?.32:0,r:1,t:0,angle:-Number($('yaw').value)*Math.PI/180,life:{time:t},kit:'right-dual',kind:'miss',
  data:i===1?evalinFrame(t*1000,0,null,{armed:true,mirror}):i===2?{clip:'idle',t:t%5,mirror:false}:undefined
 }))
 const sample={}
 if(scene.draw(cast,rect,sample)?.length===3){
  dirty=false
  status(scene.name+'   ·   '+lyraLabel+'   ·   3 av 3 hjältar   ·   '+sample.triangles.toLocaleString('sv-SE')+' trianglar   ·   Fristående prov med stridsvyns PixiJS-renderare.')
 }
}
function tick(now){
 if(scene&&(playing||dirty)&&scene.canDraw()){
  if(playing&&previous)t+=Math.min(.08,(now-previous)*.001)
  previous=now
  try{draw()}catch(e){stop();status('Kunde inte visa alla hjältar. '+e.message);console.error(e)}
 }
 requestAnimationFrame(tick)
}
for(const id of ['near','map'])$(id).onclick=()=>{
 board=id==='map'
 for(const k of ['near','map'])$(k).setAttribute('aria-pressed',String(k===id))
 open()
}
$('tier').onchange=open
$('day').onchange=$('yaw').oninput=()=>{dirty=true}
$('mirror').onclick=()=>{mirror=!mirror;dirty=true}
$('play').onclick=()=>{playing=!playing;previous=0;$('play').textContent=playing?'Pausa':'Spela'}
open();requestAnimationFrame(tick)
