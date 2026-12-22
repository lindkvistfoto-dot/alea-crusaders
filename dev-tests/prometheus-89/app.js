import {frameMeter} from '../../features/map/prometheus/frame-meter.js';
import {showReport} from '../../features/map/prometheus/measurement-ui.js';
import {framing,perspectiveLayer} from '../../features/map/prometheus/pixi-camera.js';
import {cameraMarkers} from '../../features/map/prometheus/pixi-markers.js';
import {presets} from '../../features/map/prometheus/quality.js';
import {advance,center,duration,modes,positions,poses,radius,verdict,warmup} from './trial.js';

const $=id=>document.getElementById(id);
const map=$('map'),board=$('board'),progress=document.querySelector('progress');
const profile=presets.film3d.pixi;
const number=n=>n.toLocaleString('sv-SE',{maximumFractionDigits:1});
let active,viewer,report;

// Static, approved test map copied by the DEV build. No signed map URLs,
// player identities, login, storage or communication with the parent page.
const art=new Image();
art.src=import.meta.env.DEV?'../party-panel/scene/kryptan.webp':'../../preview/party-panel/scene/kryptan.webp';
$('floor').setAttribute('href',art.src);
for(const {x,y,id,model} of positions){
  const enemy=model==='guard';
  const hex=Array.from({length:6},(_,i)=>[x+radius*.94*Math.sin(i*Math.PI/3),y+radius*.94*Math.cos(i*Math.PI/3)].join(',')).join(' ');
  const color=enemy?'#ef927a':'#93dbb8';
  $('figures').insertAdjacentHTML('beforeend',
    '<g class="combat-token-group '+(enemy?'foe':'hero')+'" data-token-id="'+id+'">'+
    '<polygon points="'+hex+'" fill="'+color+'" fill-opacity=".09" stroke="'+color+'" stroke-width=".52"/>'+
    '<g data-icarus="ground" data-preparing="0" data-size="'+radius+'" data-x="'+x+'" data-y="'+y+'"></g>'+
    '<g class="combat-indicator-status" transform="translate('+x+' '+(y+radius*.3)+') scale('+(radius/42)+')">'+
    '<rect class="combat-indicator-bar-track" x="-17" y="0" width="34" height="5" rx="2.5"/>'+
    '<rect class="combat-indicator-bar-fill" x="-16" y="1" width="32" height="3" rx="1.5"/></g></g>');
}
function layout(){
  const [w,h]=modes[$('resolution').value];
  const height=Math.max(6.7,11.4*h/w)*radius/.91,width=height*w/h;
  board.style.aspectRatio=w+' / '+h;
  board.style.maxWidth='min(100%,'+(w/h*68)+'vh)';
  map.setAttribute('viewBox',[center[0]-width/2,center[1]-height/2,width,height].join(' '));
}
function release(){
  if(!viewer)return;
  const old=viewer;viewer=null;
  old.abort.abort();
  old.markers.clear();
  old.layer?.remove();
  old.scene?.destroy();
}
function reset(){
  release();layout();
  $('summary').hidden=true;$('save').hidden=true;
  $('status').textContent='Redo för prov';$('engine').textContent='Mål 60 bilder/s';
  $('fps').textContent='–';$('time').textContent='62 s';progress.value=0;
}
function controls(running){
  $('go').hidden=running;$('stop').hidden=!running;
  $('backend').disabled=running;$('resolution').disabled=running;
}
async function finish(run,reason){
  if(active!==run||run.ending)return;
  run.ending=true;
  cancelAnimationFrame(run.raf);
  clearTimeout(run.deadline);
  $('stop').disabled=true;
  const data=await run.meter.finish();
  const row=data.scene.find(r=>r.phase==='stress');
  const complete=reason==='complete'&&!!row;
  const elapsed=run.elapsed;
  report={version:89,mode:'film3d',camera:'fight',width:run.w,height:run.h,reason,elapsed,
    duration,warmup,actors:8,measured:run.steadyAt==null?0:run.last-run.steadyAt,results:data};
  $('outcome').textContent=verdict(row,elapsed,complete);
  const score=row?.steady;
  $('score').textContent=score?.interval?
    'Efter uppvärmning · '+number(score.fps)+' bilder/s · P95 '+number(score.interval.p95)+' ms · '+
      number(100*score.over50/score.interval.count)+' % av intervallen över 50 ms.':
    'För få bilder efter uppvärmning. Kör hela provet i en synlig flik.';
  $('fps').textContent=score?.interval?number(score.fps):'–';
  $('report').replaceChildren();showReport($('report'),data,{mode:'film3d'});
  $('summary').hidden=false;$('save').hidden=!row;
  const messages={complete:'Prov klart',hidden:'Avbrutet när fliken doldes',stopped:'Avbrutet',
    lost:'Grafikmotorn tappade kontakten',unavailable:'Kunde inte starta grafikmotorn. Prova WebGL 2.',
    timeout:'Ingen färdig bild inom 90 s',map:'Kartan kunde inte läsas in',failed:'Provet avbröts av ett renderingsfel'};
  $('status').textContent=messages[reason];
  if(!complete)release();
  active=null;$('stop').disabled=false;controls(false);
}
function tick(run,now){
  if(run.ending||active!==run)return;
  try{
    if(document.hidden)return void finish(run,'hidden');
    const {scene,layer,meter,w,h}=run;
    meter.scenePulse(now);
    if(now+1>=run.due){
      const sample=meter.sceneSample('stress',1,now,60);
      const ms=run.start==null?0:now-run.start;
      const items=poses(ms);
      const rect=framing(map,items,profile,'fight');
      if(!rect)throw Error('Missing arena');
      rect.w=w;rect.h=h;
      const ready=scene.draw(items,rect,sample);
      if(!ready)meter.sceneNote('queue');
      else if(ready.length!==8)meter.sceneNote('assets');
      else{
        layer.place(rect.cam);
        run.markers.show(map,rect,ready);
        meter.sceneFrame(sample,scene.name,w,h,8);
        const clock=advance(run,now);
        run.last=now;run.lastItems=ready;
        if(!ms){
          clearTimeout(run.deadline);
          run.update=now;
          $('engine').textContent=scene.name+' · 8 figurer';
          $('status').textContent='Uppvärmning';
        }
        if(ms)run.frames++;
        if(now-run.update>=500){
          $('fps').textContent=number(1000*run.frames/(now-run.update));
          $('time').textContent=Math.ceil(Math.max(0,duration+warmup-clock)/1000)+' s';
          $('status').textContent=ms<warmup?'Uppvärmning':'Mäter bildflyt';
          progress.value=clock/1000;run.frames=0;run.update=now;
        }
        if(clock>=duration+warmup){
          progress.value=progress.max;$('time').textContent='0 s';
          return void finish(run,'complete');
        }
        run.due=run.due&&now-run.due<1000/60?run.due+1000/60:now+1000/60;
      }
    }
    if(now-run.last>90000)return void finish(run,'timeout');
    run.raf=requestAnimationFrame(t=>tick(run,t));
  }catch(error){console.warn(error);void finish(run,'failed');}
}
async function start(){
  if(active||document.hidden)return;
  reset();controls(true);
  $('status').textContent='Laddar figurer och ljus…';
  const [w,h]=modes[$('resolution').value];
  const run=active=viewer={w,h,abort:new AbortController(),meter:frameMeter(),
    markers:cameraMarkers(),elapsed:0,due:0,frames:0,last:performance.now()};
  const {signal}=run.abort;
  run.deadline=setTimeout(()=>finish(run,'timeout'),90000);
  try{
    await art.decode().catch(()=>{throw Error('map');});
    const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
    const preference=$('backend').value;
    for(const backend of preference==='auto'?['webgpu','webgl']:[preference]){
      if(signal.aborted||run.ending)return;
      try{
        run.scene=await createScene({profile,backend,signal,waitForAll:true,lost:()=>finish(run,'lost')});
        break;
      }catch(error){
        if(!signal.aborted&&backend===preference)console.warn(error);
      }
    }
    if(run.ending||signal.aborted){run.scene?.destroy();return;}
    if(!run.scene)return void finish(run,'unavailable');
    run.layer=perspectiveLayer(map,run.scene.canvas);
    run.meter.start();run.last=performance.now();
    run.raf=requestAnimationFrame(t=>tick(run,t));
  }catch(error){void finish(run,error.message==='map'?'map':'failed');}
}
$('config').addEventListener('submit',e=>{e.preventDefault();void start();});
$('resolution').addEventListener('change',reset);
$('backend').addEventListener('change',reset);
$('stop').addEventListener('click',()=>{if(active)void finish(active,'stopped');});
new ResizeObserver(()=>{
  if(active||!viewer?.lastItems)return;
  const rect=framing(map,viewer.lastItems,profile,'fight');
  if(!rect)return;
  viewer.layer.place(rect.cam);
  viewer.markers.show(map,rect,viewer.lastItems);
}).observe(board);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&active)void finish(active,'hidden');
});
window.addEventListener('pagehide',()=>{
  if(active)void finish(active,'hidden');
  release();
});
$('save').addEventListener('click',()=>{
  if(!report)return;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
  a.download='PROMETHEUS_89_'+report.width+'x'+report.height+'.json';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
});
reset();
