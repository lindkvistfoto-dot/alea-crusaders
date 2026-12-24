import {createScene} from '../../features/map/prometheus/pixi-scene.js';
import {groundMatrix} from '../../features/map/prometheus/pixi-camera.js';
import {presets} from '../../features/map/prometheus/quality.js';
import {advance,framing,walker} from './walk.js';

const $=id=>document.getElementById(id);
const choice=name=>document.querySelector('input[name="'+name+'"]:checked');
const stage=$('stage'),floor=$('floor'),slider=$('phase'),toggle=$('toggle'),slow=$('slow');
const controller=new AbortController(),loading=$('loading');
let model,hand,scene,rect,previous,raf,manualYaw=false;
let cycle=0,phase=slider.valueAsNumber/100,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
function release(){
  controller.abort();
  cancelAnimationFrame(raf);
  scene?.destroy();
}
function failed(){
  release();
  loading.textContent='3D kunde inte visas. Kontrollera grafikstödet och ladda om sidan.';
  loading.hidden=false;
}
function schedule(){
  if(scene&&!controller.signal.aborted&&!document.hidden&&!raf)raf=requestAnimationFrame(tick);
}
function tick(now){
  raf=0;
  if(!rect)return;
  try{
    const next=playing&&previous!=null?advance(phase,now-previous,$('pace').valueAsNumber,slow.ariaPressed==='true'):phase;
    const pose=walker(model,hand,next);
    if(!scene.draw([pose],rect)?.length)return schedule(); // Loading or GPU busy, even on a paused seek.
    if(!loading.hidden)loading.hidden=true;
    phase=next;previous=now;
    floor.style.backgroundPositionY=(-2*pose.gait.stride*phase%.6)*rect.cam.k+'px';
    if(playing){
      cycle=Math.floor(phase);
      slider.value=Math.round((phase-cycle)*100);
      schedule();
    }
  }catch{failed();}
}
function refresh(){
  previous=null;
  toggle.textContent=playing?'Pausa':'Spela';
  $('steps').textContent=$('pace').value+' steg/min';
  $('tilt').textContent=$('pitch').value+'°';
  const selected=choice('model');
  if(model!==selected.value){
    model=selected.value;
    loading.textContent='Förbereder '+selected.parentElement.textContent+'…';
    loading.hidden=false;
  }
  $('weapon').disabled=model==='lyra';
  hand=choice('hand').value;
  // Keep the sword or staff out of the face until the viewer chooses an angle.
  if(!manualYaw)$('yaw').value=model==='lyra'||hand==='left'?-35:35;
  $('angle').textContent=$('yaw').value+'°';
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h)return;
  rect=framing(w,h,$('yaw').valueAsNumber,$('pitch').valueAsNumber,devicePixelRatio,model);
  floor.style.transform='matrix3d('+groundMatrix(rect.cam).join(',')+')';
  floor.style.backgroundSize=rect.cam.k*.6+'px '+rect.cam.k*.6+'px';
  schedule();
}

toggle.onclick=()=>{playing=!playing;refresh();};
slow.onclick=()=>{slow.ariaPressed=String(slow.ariaPressed!=='true');refresh();};
slider.oninput=()=>{
  playing=false;
  phase=cycle+slider.valueAsNumber/100;
  refresh();
};
$('yaw').oninput=()=>{manualYaw=true;};
document.querySelector('aside').oninput=refresh;
new ResizeObserver(refresh).observe(stage);
document.addEventListener('visibilitychange',refresh);
window.addEventListener('pagehide',event=>{if(!event.persisted)release();});

async function start(){
  refresh();
  const options={signal:controller.signal,profile:presets.film3d.pixi,waitForAll:true,lost:failed};
  try{scene=await createScene({...options,backend:'webgpu'});}
  catch{scene=await createScene({...options,backend:'webgl'});}
  stage.append(scene.canvas);
  $('status').textContent='PixiJS 3D · Film · '+scene.name;
  schedule();
}
start().catch(failed);
