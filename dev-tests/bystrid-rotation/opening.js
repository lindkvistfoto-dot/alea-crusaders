import {prometheus} from '../../features/map/prometheus/controller.js';
import {battleOpening,openingMs} from '../../features/map/prometheus/battle-opening.js';
import {encounter,mount,radius,size} from './trial.js';

const $=id=>document.getElementById(id);
const root=$('combatBody'),map=root.querySelector('svg'),status=$('status');
const progress=root.querySelector('progress'),start=$('start'),skip=$('stop');
const seconds=ms=>(ms/1000).toFixed(1).replace('.',',')+' s';
const trial=encounter();
const opening=battleOpening(()=>!document.hidden);

document.title='Bystrid · Stridens öppning | ALEA Crusaders DEV';
document.querySelector('header p').textContent='156 · Stridens öppning';
$('combatPage').setAttribute('aria-label','Förhandsvisning av stridens öppning');
root.classList.add('opening');
$('combatArtViewer').hidden=true;
$('config').querySelector('fieldset').remove();
root.querySelector('aside p').textContent='Kameran sänks till 38°, kretsar ett varv kring gruppen och återgår till kartvyn. Hoppa över med Esc eller tryck på kartan.';
root.querySelector('.left p').textContent='Visuellt prov med åtta figurer. Inga kampanjdata används.';
root.querySelector('.left p:last-child').remove();
progress.max=openingMs;
progress.setAttribute('aria-label','Kameraåkningens förlopp');
start.textContent='Starta åkningen';
skip.textContent='Hoppa över';
start.disabled=true;
status.textContent='Laddar slagfältet…';
$('current').textContent='Kamera 1 · 360° · 38°';
function report(ms){
  progress.value=ms;
  $('angle').textContent=seconds(ms)+' / '+seconds(openingMs);
}
report(0);

root.gaia={width:size,height:size};
mount(map,trial,1);
const s={root,viewer:'trial',enabled:true,motion:true,fight:trial.fight,actors:trial.actors,actions:trial.actions,
  room:()=>trial.room,roomRadius:radius,cameraVisible:()=>true,visibleFire:()=>true,
  evalinKit:()=>({armed:true,mirror:false,key:'spear'}),timeOfDay:'morning',cameraTheme:'village',
  camera:'map',pitch:80,yaw:0,scenery:{terrain:'3d',objects:'3d'},camera2Mode:'off',opening};
let timer;
function stop(){
  clearInterval(timer);
  opening.clear();
  engine.stop();
}
function fail(){
  stop();
  status.textContent='3D-vyn kunde inte starta. Kontrollera grafikstödet och ladda om sidan.';
  start.disabled=true;start.hidden=false;skip.hidden=true;
}
const engine=prometheus({mode:'real3d',view:()=>s,kitsFor:()=>()=>'right-dual',
  onFallback:reason=>{if(reason)fail();}});
function end(message){
  clearInterval(timer);
  status.textContent=message;
  start.textContent='Spela igen';
  skip.hidden=true;start.hidden=false;
}
$('config').onsubmit=event=>{
  event.preventDefault();
  if(start.disabled||!opening.begin(elapsed=>{
    // A very slow device may hit the production safety timeout mid-orbit.
    if(elapsed<openingMs)return end('Åkningen avbröts efter ett bildstopp');
    report(openingMs);
    end('Tillbaka i kartvyn');
  },()=>end('Åkningen avbröts')))return;
  report(0);
  status.textContent='Ett varv över Skelettbyn';
  start.hidden=true;skip.hidden=false;
  timer=setInterval(()=>report(opening.elapsed),100);
};
skip.onclick=opening.interrupt;
root.querySelector('.combat-board').onpointerdown=opening.interrupt;
document.addEventListener('keydown',e=>{if(e.key==='Escape')opening.interrupt();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)opening.interrupt();});
window.addEventListener('pagehide',stop);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});

const deadline=performance.now()+120000;
timer=setInterval(()=>{
  const scene=engine.stats().scene;
  if(scene?.actors===trial.actors.length&&map.hasAttribute('data-gaia-paved')){
    clearInterval(timer);
    status.textContent='Redo · '+scene.backend+' · 3D';
    start.disabled=false;
  }else if(performance.now()>deadline)fail();
},200);
engine.redraw();
