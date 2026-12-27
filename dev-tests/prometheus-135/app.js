import './style.css'
import {individual} from '../../features/map/prometheus/rig-family.js'
import {readPack} from '../proteus-132/pack.js'
import {open} from './stage.js'
document.title='PROMETHEUS 135 · Riggfamiljer'
document.body.id='p135'
document.body.innerHTML=`
<main>
<header><div><small>ALEA CRUSADERS　/　PROMETHEUS　135 A–G</small>
<h1>Riggverkstaden</h1></div><output id="meter">PixiJS 3D</output></header>
<nav id="pick"></nav><input hidden type="file" id="file131" accept=".html">
<div class="layout">
<section id="view"><div id="canvas"></div><small id="tag"></small><div id="names"></div></section>
<aside>
<small>01　 /　 KAMERA</small>
<label>Detalj<select id="tier"><option value="base3d">BAS</option><option value="real3d">3D</option><option value="max3d">MAX</option></select></label>
<div class="row"><button id="front">Fram</button><button id="side">Profil</button><button id="board">80°</button></div>
<label>Vinkel<input id="yaw" type="range" min="-180" max="180" value="12"></label>
<label>Zoom<input id="zoom" type="range" min=".65" max="2.5" step=".01" value="1"></label>
<hr><small>02　 /　 RÖRELSE</small>
<label>Handling<select id="action"><option value="studio" hidden>MA01C</option><option value="idle">Vila</option><option value="ready">Beredskap</option><option value="walk" selected>Gång på stället</option><option value="scan">Se sig om</option></select></label>
<label>Spegelvänd<input type="checkbox" id="mirror"></label>
<hr><small>03　 /　 INDIVID</small>
<div id="measure"></div>
<div class="row"><button id="reset">Återställ</button><button id="compare">Original</button></div>
<p id="note"></p>
</aside>
</div>
<footer><button id="play">Pausa</button><input id="seek" type="range" aria-label="Tid" min="0" max="8" value=".84" step=".01"><output id="clock"></output>
<select aria-label="Hastighet" id="speed"><option value=".25">¼ ×</option><option value=".5">½ ×</option><option value="1" selected>1 ×</option></select></footer>
<p id="state" role="status"></p></main>`
const $=id=>document.getElementById(id)
const labels={humanoid:'Människa',duck:'Anka',astrid:'Astrid',lyra:'Lyra',evalin:'Evalin'}
const groups={families:['humanoid','duck'],heroes:['astrid','lyra','evalin']}
const names={families:'Grundriggar',heroes:'Hjältarna',...labels,studio:'Lyra 131'}
const sizes={height:['Längd',.8,2.4],width:['Bredd',.75,1.25],depth:['Djup',.75,1.25]}
const o={action:'walk',mirror:false,original:false,pitch:6,yaw:12,zoom:1}
let ids,selection,playing=true,t=.84,prev=0,dirty=true,pane,key,loading=false,error=false
const say=s=>$('state').textContent=s
const change=()=>{dirty=true;error=false;prev=0}
const play=v=>{playing=v;$('play').textContent=v?'Pausa':'Spela';prev=0}
for(const [id,title] of Object.entries(names)){
 const btn=document.createElement('button')
 btn.textContent=title;btn.id='pick-'+id;btn.onclick=async()=>{
  if(id==='studio'&&!window.lyra?.maxi){
   if(!window.loadStudio135){$('file131').click();return}
   say('Läser Lyra 131 …')
   try{await window.loadStudio135()}catch(e){say(e.message);return}
  }
  select(id)
 }
 $('pick').append(btn)
}
$('file131').onchange=async e=>{
 try{await readPack(e.target.files[0]);select('studio')}catch(err){say(err.message)}
}
for(const [id,[label,min,max]] of Object.entries(sizes)){
 $('measure').insertAdjacentHTML('beforeend',`<label>${label}<input type="range" id="${id}" min="${min}" max="${max}" step=".01"><output id="${id}Val"></output></label>`)
 $(id).oninput=()=>{o[id]=+$(id).value;describe();change()}
}
function describe(){
 const single=ids.length===1
 const b=individual(ids[0],single?o:{})
 $('tag').textContent=(o.pitch===80?'01　/　80°':'02　/　KAMERA 2')+(o.original?'　·　ORIGINAL':'　·　135')
 $('names').replaceChildren()
 for(const id of ids){
  const item=document.createElement('span'),body=individual(id,single?o:{})
  item.textContent=labels[id]+'　'+Math.round(body.height*100)+' cm'
  $('names').append(item)
 }
 $('note').textContent=single?b.family.name+(b.skin?'　·　'+b.skin.joints+' leder i modellen':'　·　Neutral provdocka'):
 'Välj en figur för att ändra måtten. Alla står på samma markplan.'
 for(const id of Object.keys(sizes)){
  $(id).disabled=!single||o.original
  $(id+'Val').textContent=single?Math.round(o[id]*100)+(id==='height'?' cm':' %'):'–'
 }
 $('compare').disabled=!b.skin
 $('compare').textContent=o.original?'Visa 135':'Original'
 $('compare').classList.toggle('on',o.original)
 if(o.studio)$('note').textContent='HUMANOID 01 · Lyra 131 · 57 leder · MA01C'
 $('action').disabled=o.original||o.studio
 $('tier').disabled=!b.skin
 if(!b.skin)$('tier').value='base3d'
 $('play').disabled=o.original
}
function reset(){
 const body=individual(ids[0])
 for(const id of Object.keys(sizes))$(id).value=o[id]=body[id]
 o.original=false;describe();change()
}
function select(id){
 o.studio=id==='studio'
 selection=id;ids=o.studio?['lyra']:groups[id]||[id]
 $('seek').max=o.studio?6:8
 t%=+$('seek').max
 if(o.studio||$('action').value==='studio'){
  $('action').value=o.studio?'studio':'idle'
  o.action='idle'
 }
 for(const k of Object.keys(names))$('pick-'+k).classList.toggle('on',id===k)
 o.zoom=1;$('zoom').value=1
 reset()
}
$('reset').onclick=reset
$('compare').onclick=()=>{
 play(false)
 const next=!o.original
 reset()
 o.original=next;o.action='idle';$('action').value=o.studio?'studio':'idle'
 describe();change()
}
$('play').onclick=()=>play(!playing)
$('seek').oninput=e=>{play(false);t=+e.target.value;change()}
$('action').onchange=e=>{o.action=e.target.value;play(true);change()}
$('mirror').onchange=e=>{o.mirror=e.target.checked;change()}
$('tier').onchange=change
for(const id of ['yaw','zoom'])$(id).oninput=()=>{o[id]=+$(id).value;change()}
function camera(yaw,pitch){
 $('yaw').value=o.yaw=yaw;o.pitch=pitch;describe();change()
}
$('front').onclick=()=>camera(0,5)
$('side').onclick=()=>camera(90,5)
$('board').onclick=()=>camera(0,80)
$('view').onpointerdown=e=>$('view').setPointerCapture(e.pointerId)
$('view').onpointermove=e=>{
 if($('view').hasPointerCapture(e.pointerId))camera(((o.yaw+e.movementX*.5+540)%360)-180,o.pitch)
}
function fail(e){
 error=true;play(false);say('Kunde inte rita vyn. Välj BAS eller en annan figur. '+e.message)
}
async function load(tier,board,next){
 loading=true
 try{
  pane?.destroy();pane=null;key=null
  say('Förbereder PixiJS 3D …')
  pane=await open(tier,board,()=>fail(Error('Grafiken kopplades från.')),o.studio,say)
  key=next
  $('canvas').replaceChildren(pane.scene.canvas)
  change()
 }catch(e){fail(e)}finally{loading=false}
}
function loop(now){
 requestAnimationFrame(loop)
 if(error||loading)return
 const tier=individual(ids[0]).skin?$('tier').value:'base3d'
 const board=o.pitch===80,next=tier+board+o.studio
 if(next!==key)return void load(tier,board,next)
 if(!dirty&&!playing)return
 try{
  if(playing&&prev)t=(t+Math.min(.1,(now-prev)/1000)*+$('speed').value)%+$('seek').max
  const stats=pane.draw(ids,t,o)
  if(!stats){prev=0;if(dirty)say('Läser in '+names[selection]+' …');return}
  prev=now
  $('clock').textContent=t.toFixed(2).replace('.',',')+' s'
  $('seek').value=t
  if(dirty){
   $('meter').textContent=pane.scene.name+'　·　'+stats.triangles.toLocaleString('sv-SE')+' trianglar'
   say(o.original?'Original. Visa 135 vid samma tidpunkt för jämförelse.':
    'Dra för att vrida figurerna. Original återställer måtten och pausar i vila. MAX för tre hjältar kräver mycket grafikminne.')
  }
  dirty=false
 }catch(e){fail(e)}
}
select('families')
requestAnimationFrame(loop)
