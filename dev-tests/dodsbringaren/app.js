import {makeBoard} from './board.js';
import {eventPlayer,example} from './outcomes.js';
import {lengthFor} from './score.js';
import {foley} from './sound.js';

const $=q=>document.querySelector(q);
const loading=$('#loading'), scrub=$('#scrub'), pause=$('#pause');
const clips=new Map();
const urls=[new URL('./bygatan.webp',import.meta.url).href,new URL('./mynt.webp',import.meta.url).href];
let stage, context, voice, audible=false;
let k='block', current=0, speed=1, direction=0, zoom=9, take='B', serial=0;
let waiting=false,running=false, raf=0, last;
const size=()=>Math.min(1160,Math.max(740,Math.round($('canvas').clientWidth*(devicePixelRatio||1)*1.25)));
function silence(){
  if(voice){voice.stop();voice.disconnect();voice=null}
}
function playAudio(){
  silence();
  if(!audible||!running||!context)return;
  const buffer=clips.get(k);
  if(current>=buffer.duration)return;
  voice=context.createBufferSource();
  voice.buffer=buffer;voice.playbackRate.value=speed;voice.connect(context.destination);
  voice.start(0,current);
}
function display(){
  stage.draw(current,k,take);
  scrub.max=Math.round(1000*lengthFor(k));
  scrub.value=Math.round(current*1000);
  scrub.style.setProperty('--pct',(current*100/lengthFor(k))+'%');
  $('#time').textContent=current.toFixed(2).replace('.',',')+' s';
  pause.classList.toggle('playing',running);
  pause.setAttribute('aria-label',running?'Pausa':'Spela');
}
function tick(now){
  if(!running)return;
  if(last!=null)current=Math.min(lengthFor(k),current+(now-last)/1000*speed);
  last=now;
  running=current<lengthFor(k);
  display();
  if(running)raf=requestAnimationFrame(tick);
}
function stop(){
  running=false;
  last=null;
  cancelAnimationFrame(raf);
  silence();
}
function run(){
  if(waiting)return;
  stop();
  if(current>=lengthFor(k))current=0;
  running=true;
  playAudio();
  raf=requestAnimationFrame(tick);
}
function select(name,x){
  document.querySelectorAll('[data-'+name+']').forEach(button=>{
    button.setAttribute('aria-pressed',String(button.dataset[name]===String(x)));
  });
}
function show(next){
  waiting=false;k=next;current=0;
  select('k',k);
  $('#bind').setAttribute('aria-pressed',String(k==='bind'));
  run();
}
const receipts=eventPlayer(show);
function test(key){
  if(waiting)receipts.cancel();
  const row=example(key,'preview-'+(++serial));
  receipts.arm(row.id,row.result.resolution_id);
  receipts.committed(row);
}
function camera(){
  stage.prepare(direction,zoom,size());
  $('#mapview').textContent=zoom===9?'STRID':'PERSON';
  select('zoom',zoom);select('d',direction);
  display();
}
function setSpeed(next){
  speed=next;
  if(voice)voice.playbackRate.value=speed;
  select('speed',speed);
}
async function start(){
  await document.fonts.ready;
  stage=await makeBoard($('canvas'),urls,size());
  for(const name of ['miss','block','hit','down','bind'])clips.set(name,foley(name));
  display();
  // Only for the isolated DEV harness. It owns no input locks, database or gameplay state.
  // The host arms the selected action, then supplies a confirmed row from its existing data.
  window.dodsbringarenDEV=Object.freeze({
    arm({id,resolution_id,actor,target,weaponHand}={}){
      receipts.cancel();waiting=false;
      if(!id||!resolution_id||actor!=='Astrid Eldhjärta'||!/^Skelettvakt( \d+)?$/i.test(target||'')||weaponHand!=='left')return false;
      stop();current=0;waiting=true;display();
      receipts.arm(id,resolution_id);return true;
    },
    committed:receipts.committed,
    cancel(){receipts.cancel();waiting=false;stop();current=0;display()},
    state(){return {running,current,k:waiting?null:k,direction,zoom,take,speed,waiting}}
  });
  document.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>test(b.dataset.k));
  document.querySelectorAll('[data-zoom]').forEach(b=>b.onclick=()=>{zoom=+b.dataset.zoom;camera()});
  document.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>{direction=+b.dataset.d;camera()});
  document.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>setSpeed(+b.dataset.speed));
  document.querySelectorAll('[data-take]').forEach(b=>b.onclick=()=>{take=b.dataset.take;select('take',take);if(!waiting)test(k)});
  scrub.oninput=()=>{stop();current=waiting?0:+scrub.value/1000;display()};
  pause.onclick=()=>{if(running){stop();display()}else run()};
  $('#replay').onclick=()=>{if(!waiting)test(k)};
  $('#detail').onclick=()=>{zoom=4;setSpeed(.75);camera();if(!waiting)test(k)};
  $('#bind').onclick=()=>test('bind');
  $('#sound').onclick=async()=>{
    if(!context){
      context=new AudioContext();
      clips.forEach((pcm,key)=>{
        const buffer=context.createBuffer(1,pcm.length,24000);
        buffer.copyToChannel(pcm,0);clips.set(key,buffer);
      });
    }
    await context.resume();
    audible=!audible;$('#sound').textContent=audible?'Ljud på':'Ljud av';
    $('#sound').setAttribute('aria-pressed',String(audible));playAudio();
  };
  document.addEventListener('keydown',e=>{
    if(e.target.matches('button,input,summary')||e.ctrlKey||e.altKey||e.metaKey||e.repeat)return;
    if(e.code==='Space'){e.preventDefault();pause.click()}
    if(/^[1-4]$/.test(e.key))test(['miss','block','hit','down'][+e.key-1]);
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&running){stop();display()}});
  loading.hidden=true;
}
start().catch(e=>{console.error(e);loading.textContent='Kunde inte starta 3D-vyn. Öppna filen i en webbläsare med WebGL.'});
