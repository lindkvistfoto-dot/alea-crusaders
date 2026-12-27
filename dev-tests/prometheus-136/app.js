import './style.css'
import {studio} from './stage.js'
import {createBody,sampleBody,matrices,skinPalette} from '../../features/map/prometheus/anatomy-136.js'

document.title='PROMETHEUS 136 · Anatomi'
document.body.id='p136'
const $=id=>document.getElementById(id)
const titles={pair:'Båda',humanoid:'Människa',duck:'Anka'}
const controls={height:['Längd',80,240,'cm'],width:['Axlar & höft',80,120,'%'],arm:['Armarnas längd',80,120,'%'],leg:['Benens längd',80,120,'%']}
const digits=['Tumme','Pekfinger','Långfinger','Ringfinger','Lillfinger']
function slider(id,label,min,max,value,unit){
 return `<label>${label}<input type="range" id="${id}" min="${min}" max="${max}" value="${value}"><output id="${id}Val">${value} ${unit}</output></label>`
}
document.body.innerHTML=`
<main>
<header><div><small>ALEA CRUSADERS　/　PROMETHEUS 136</small><h1>Anatomiverkstaden</h1></div><div id="subjects">
<button id="pair">Båda</button><button id="humanoid">Människa</button><button id="duck">Anka</button></div></header>
<div class="layout">
<section>
<div id="view"><div id="canvas"></div><small id="tag"></small><div id="names"></div></div>
<div class="transport"><button id="play">Pausa</button><input id="seek" aria-label="Tid" type="range" min="0" max="8" value=".16" step=".001"><output id="time">0,16 s</output><select id="speed" aria-label="Hastighet"><option value=".25">¼ ×</option><option value=".5">½ ×</option><option selected value="1">1 ×</option></select></div>
<p id="info" role="status">Förbereder PixiJS 3D …</p>
</section>
<aside>
<small>01　 /　 KAMERA</small>
<div class="row"><button id="front">Fram</button><button id="side">Profil</button><button id="top">80°</button><button id="close">Hand</button></div>
<label>Visa ledkedjor<input type="checkbox" id="wire"></label>
<hr><small>02　 /　 RÖRELSE</small>
<label>Handling<select id="action"><option value="idle">Vila</option><option value="walk" selected>Gång på stället</option><option value="ready">Beredskap</option><option value="bend">Knäböj</option><option value="turn">Bålrotation</option><option value="reach">Sträck fram armen</option><option value="grip">Öppna och slut</option><option value="staff">Greppa skaftet</option></select></label>
<div class="row"><button id="right">Höger hand</button><button id="left">Vänster hand</button></div>
<label>Grepp<select id="gesture"><option value="auto">Följ rörelsen</option><option value="open">Öppen hand</option><option value="fan">Spreta</option><option value="fist">Knytnäve</option><option value="point">Peka</option><option value="custom">Egna fingrar</option></select></label>
${slider('roll','Vridning',-90,90,0,'°')}
<div id="fingers">${digits.map((n,i)=>slider('d'+i,n,0,100,0,'%')).join('')}</div>
<hr><small>03　 /　 PROPORTIONER</small>
<div id="bodyControls">${Object.entries(controls).map(([k,[n,min,max,u]])=>slider(k,n,min,max,100,u)).join('')}</div>
<p id="help"></p>
<div class="row"><button id="reset">Återställ</button><button id="export">Spara rigg</button></div>
</aside>
</div></main>`

let engine,t=.16,last=0,run=true,dirty=true
const o={action:'walk',gesture:'auto',curls:[0,0,0,0,0],side:'right',id:'pair',pitch:6,yaw:12,zoom:1,bones:false,isolated:false,roll:0}
const bodies={humanoid:{height:1.8,width:1,arm:1,leg:1},duck:{height:1.2,width:1,arm:1,leg:1}}
const activeIds=()=>o.id==='pair'?['humanoid','duck']:[o.id]
function refresh(){
 dirty=true
 for(const k of Object.keys(titles))$(k).classList.toggle('on',o.id===k)
 for(const k of ['right','left'])$(k).classList.toggle('on',o.side===k)
 $('close').classList.toggle('on',o.isolated)
 $('close').textContent=o.isolated?'Helbild':'Hand'
 $('gesture').disabled=o.action==='staff'
 $('fingers').hidden=o.gesture!=='custom'||o.action==='staff'
 $('bodyControls').hidden=o.id==='pair'
 $('help').textContent=o.id==='pair'?'Välj en figur för att ändra kroppsmått.':'Längden avser upprätt kropp. Armarna och benen kan ändras var för sig.'
 $('action').value=o.action;$('gesture').value=o.gesture
 for(const k of ['height','width','arm','leg'])if(o.id!=='pair'){
  o[k]=bodies[o.id][k]
  $(k).value=Math.round(o[k]*100)
  $(k+'Val').textContent=$(k).value+' '+controls[k][3]
 }
 $('tag').textContent=(o.isolated?'HAND　/　'+(o.side==='right'?'HÖGER':'VÄNSTER'):'HELFIGUR')+'　·　'+Math.round(o.pitch)+'°'
 $('names').replaceChildren()
 for(const id of activeIds()){
  const span=document.createElement('span')
  span.textContent=(id==='duck'?'DUCK 02 · 91 leder':'HUMANOID 02 · 100 leder')+(o.isolated?'':' · '+Math.round((o.id==='pair'?(id==='duck'?1.2:1.8):o.height)*100)+' cm')
  $('names').append(span)
 }
}
function camera(yaw,pitch,isolated=false){
 o.yaw=yaw;o.pitch=pitch;o.zoom=1;o.isolated=isolated
 refresh()
}
function play(next){run=next;last=0;$('play').textContent=run?'Pausa':'Spela'}
for(const id in titles)$(id).onclick=()=>{o.id=id;camera(o.yaw,o.pitch,id!=='pair'&&o.isolated)}
$('front').onclick=()=>camera(0,0)
$('side').onclick=()=>camera(90,4)
$('top').onclick=()=>camera(0,80)
$('close').onclick=()=>{
 if(o.isolated)return camera(14,6)
 if(o.id==='pair')o.id='humanoid'
 if(o.action!=='staff'&&o.gesture==='auto')o.action='grip'
 camera(20,8,true)
}
$('wire').onchange=e=>{o.bones=e.target.checked;refresh()}
$('action').onchange=e=>{
 o.action=e.target.value;o.gesture='auto'
 if(o.isolated&&!['grip','staff'].includes(o.action))camera(12,6)
 play(true);refresh()
}
$('gesture').onchange=e=>{o.gesture=e.target.value;refresh()}
for(const side of ['right','left'])$(side).onclick=()=>{o.side=side;refresh()}
$('roll').oninput=e=>{o.roll=e.target.value*Math.PI/180;$('rollVal').textContent=e.target.value+'°';dirty=true}
digits.forEach((_,i)=>$('d'+i).oninput=e=>{
 o.curls[i]=e.target.value/100;$('d'+i+'Val').textContent=e.target.value+' %';dirty=true
})
for(const k in controls)$(k).oninput=e=>{bodies[o.id][k]=e.target.value/100;refresh()}
$('reset').onclick=()=>{
 for(const id of activeIds())bodies[id]={height:id==='duck'?1.2:1.8,width:1,arm:1,leg:1}
 Object.assign(o,{gesture:'auto',roll:0,side:'right',action:'walk',bones:false})
 $('wire').checked=false
 for(const id of ['roll','d0','d1','d2','d3','d4']){$(id).value=0;$(id).oninput({target:$(id)})}
 t=.16;camera(12,6);play(true)
}
$('seek').oninput=e=>{play(false);t=+e.target.value;dirty=true}
$('play').onclick=()=>play(!run)
$('view').onpointerdown=e=>$('view').setPointerCapture(e.pointerId)
$('view').onpointermove=e=>{
 if(!$('view').hasPointerCapture(e.pointerId))return
 o.yaw+=e.movementX*.36;o.pitch=Math.max(-82,Math.min(89,o.pitch+e.movementY*.35));refresh()
}
$('view').onwheel=e=>{e.preventDefault();o.zoom=Math.min(3,Math.max(.55,o.zoom*Math.exp(-.001*e.deltaY)));dirty=true}
$('export').onclick=()=>{
 const rigs=activeIds().map(id=>{
  const body=createBody(id,o.id==='pair'?{}:o)
  const rest=sampleBody(body,0,{gesture:'open'}),pose=sampleBody(body,t,o)
  const bind=matrices(rest),sample=matrices(pose)
  return {body,joints:pose.joints,tips:pose.tips,points:pose.points,sockets:pose.sockets,
   bindWorld:[...bind.world],poseWorld:[...sample.world],skin:[...skinPalette(bind,sample)]}
 })
 const url=URL.createObjectURL(new Blob([JSON.stringify({version:136,units:'metres',axes:'Y up, Z forward',layout:'column-major 4x4',time:t,settings:o,rigs})],{type:'application/json'}))
 const a=document.createElement('a');a.href=url;a.download='PROMETHEUS_136_'+o.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
function tick(now){
 if(run&&last)t=(t+Math.min(.1,(now-last)/1000)*+$('speed').value)%8
 last=now
 if(run||dirty){
  engine.draw(o,t);dirty=false
  $('seek').value=t;$('time').textContent=t.toFixed(2).replace('.',',')+' s'
 }
 requestAnimationFrame(tick)
}
refresh()
studio($('canvas')).then(s=>{
 engine=s
 $('info').textContent='PixiJS 3D · '+s.backend+'　/　Dra för att rotera. Rulla för att zooma. Tidslinjen pausar rörelsen.'
 requestAnimationFrame(tick)
}).catch(e=>{$('info').textContent='Kunde inte starta 3D. '+e.message})
