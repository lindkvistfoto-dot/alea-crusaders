import './style.css'
import {pane} from './stage.js'
document.title='Evalin Hugger · PROTEUS 136B.1'
document.body.id='evalin134'
document.body.innerHTML=`
<main>
<header><div><small>ALEA CRUSADERS　 /　 PROTEUS 136B.1</small>
<h1>Evalin Hugger <i>från Caddo</i></h1></div><output id="meter">PixiJS 3D</output></header>
<div class="grid">
<section id="studio">
<div id="portrait"></div>
<small class="tag">02　 /　 KAMERA 2</small>
<div class="rail"><button id="full">Helfigur</button><button id="front">Fram</button><button id="back">Bak</button><button id="low">Underifrån</button><button id="feet">Ben</button><button id="top">80°</button><button id="face">Porträtt</button><button id="side">Profil</button><button id="release">Spjutsläpp</button></div>
</section>
<aside>
<div id="map"></div>
<small>01　 /　 STRIDSVY　80°</small>
<label>Rörelse<select id="action"><option value="idle">På vakt</option><option value="walk">Gång på stället</option><option value="throw">Kast · nytt spjut</option><option value="last">Kast · sista spjutet</option><option value="empty">Tom hand</option><option value="stab">Stöt</option><option value="block">Parera</option><option value="hit">Träff</option></select></label>
<label>Vapenhand<select id="hand"><option>Höger</option><option>Vänster</option></select></label>
<label>Kamera 2<select id="tier"><option value="base3d">BAS</option><option value="real3d">3D</option><option value="max3d" selected>MAX</option></select></label>
<label>Karta<select id="rate"><option value="auto">Auto 60</option><option value="1">Varje bild</option><option value="2">Varannan</option><option value="0">Av</option></select></label>
<label>Ljus<select id="day"><option value="morning">Morgon</option><option value="day">Dag</option><option value="night">Natt</option></select></label>
</aside></div>
<footer><button id="play">Pausa</button><input id="seek" aria-label="Tid" type="range" min="0" max="6" step=".001" value="0"><output id="clock">0,00 s</output><select id="speed" aria-label="Hastighet"><option value=".25">¼ ×</option><option value=".5">½ ×</option><option value="1" selected>1 ×</option></select></footer>
<div id="state" role="status">Förbereder Evalin …</div>
</main>`
const $=id=>document.getElementById(id)
const say=msg=>$('state').textContent=msg
const o={action:'idle',size:1024,day:'morning',mirror:false}
const cache=new Map()
let near,board,t=.84,playing=true,dirty=true,busy=false,previous=0,count=0,since=0,stride=1,frames=0
let api='webgpu'
const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve))
function view(yaw,pitch,span,mid){Object.assign(o,{yaw,pitch,span,mid,release:false});dirty=true}
function play(run){
 if(run&&t>=+$('seek').max)t=0
 playing=run;$('play').textContent=run?'Pausa':'Spela';previous=0}
function action(a){
 o.release=false;o.action=$('action').value=a
 $('seek').max=['idle','empty'].includes(a)?12:a==='walk'?4/1.35:4.2
 t=0;dirty=true
}
$('full').onclick=()=>view(16,6,1.88,.77)
$('front').onclick=()=>view(0,0,1.78,.74)
$('back').onclick=()=>view(180,0,1.78,.74)
$('low').onclick=()=>view(148,-19,.83,.956)
$('feet').onclick=()=>view(90,1,.91,.32)
$('top').onclick=()=>view(0,80,2.4,.61)
$('face').onclick=()=>view(12,3,.69,.985)
$('side').onclick=()=>view(90,4,1.92,.76)
$('release').onclick=()=>{
 if(!['throw','last'].includes(o.action))action('last')
 view(82,5,2.64,.8);o.release=true;play(false);t=1.21;dirty=true
}
$('action').onchange=e=>{action(e.target.value);play(true)}
$('hand').onchange=e=>{o.mirror=!!e.target.selectedIndex;dirty=true}
$('day').onchange=e=>{o.day=e.target.value;dirty=true}
$('rate').onchange=()=>{dirty=true;stride=1;$('map').style.visibility=$('rate').value==='0'?'hidden':'visible'}
$('play').onclick=()=>play(!playing)
$('seek').oninput=e=>{play(false);t=+e.target.value;dirty=true}
const host=$('portrait')
host.onpointerdown=e=>{host.setPointerCapture(e.pointerId)}
host.onpointermove=e=>{
 if(!host.hasPointerCapture(e.pointerId))return
 view(o.yaw+e.movementX*.45,Math.max(-20,Math.min(80,o.pitch+e.movementY*.35)),o.span,o.mid)
}
host.onwheel=e=>{
 e.preventDefault()
 view(o.yaw,o.pitch,Math.max(.5,Math.min(3.2,o.span*Math.exp(.001*e.deltaY))),o.mid)
}
const lost=()=>say('Grafiken kopplades från. Ladda om sidan.')
async function open(map,tier){
 const p=await pane(map,tier,api,lost)
 try{
  while(!p.draw(t,o))await raf()
  return p
 }catch(err){p.destroy();throw err}
}
async function change(){
 busy=$('tier').disabled=true
 const key=$('tier').value
 say('Förbereder '+$('tier').selectedOptions[0].text+' …')
 try{
  if(!cache.has(key))cache.set(key,await open(false,key))
  near=cache.get(key)
  host.replaceChildren(near.scene.canvas)
  say('Dra i bilden för att rotera. Rulla för att zooma. Pausa och byt nivå för att jämföra samma pose. Kartan visar BAS.')
 }catch(err){
  if(!near)throw err
  $('tier').value=[...cache].find(([,v])=>v===near)[0]
  say('Nivån kunde inte öppnas. Föregående nivå är kvar. '+err.message)
 }finally{busy=$('tier').disabled=false;dirty=true;previous=0;since=count=0}
}
$('tier').onchange=change
function loop(now){
 if(!busy&&(playing||dirty)&&near.scene.canDraw()){
  if(playing&&previous){
   t+=Math.min(.1,(now-previous)/1000)*+$('speed').value
   if(t>=+$('seek').max&&o.action==='last'){t=+$('seek').max;play(false)}
   else t%=+$('seek').max
  }
  previous=now
  if(near.draw(t,o)){
   const rate=$('rate').value
   const gap=rate==='auto'?stride:+rate
   const mapDue=gap&&(dirty||frames%gap===0)
   dirty=!!(mapDue&&!board.draw(t,o))
   $('seek').value=t
   $('clock').textContent=t.toFixed(2).replace('.',',')+' s'
   frames++
   if(!since){since=now;count=0}
   if(playing&&now-since>=1200){
    const fps=1000*count/(now-since)
    if(rate==='auto')stride=fps<52?Math.min(4,stride+1):fps>58?Math.max(1,stride-1):stride
    $('meter').textContent=api.toUpperCase()+'　·　'+fps.toFixed(1)+' fps　·　'+(gap?'Karta 1/'+gap:'Karta av')
    since=now;count=0
   }
   count++
  }
 }else if(!playing){since=0}
 requestAnimationFrame(loop)
}
async function start(){
 action('idle');t=.84;view(16,6,1.88,.77)
 $('tier').disabled=true
 try{board=await open(true,'base3d')}catch{api='webgl';board=await open(true,'base3d')}
 $('map').append(board.scene.canvas)
 if(board.scene.software)$('tier').value='real3d'
 try{await change()}catch(err){
  $('tier').value='base3d';await change();say('Startar i BAS. '+err.message)
 }
 requestAnimationFrame(loop)
}
start().catch(e=>say('Kunde inte starta PixiJS 3D. '+e.message))
