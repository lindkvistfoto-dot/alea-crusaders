import {createScene} from '../../features/map/prometheus/pixi-scene.js';
import {readback} from '../lyra-139/readback.js';
import {shot,settings,paintLanes} from './trial.js';

const $=id=>document.getElementById(id);
const stage=$('stage'),message=$('message'),picture=$('picture'),grid=$('grid');
const buttons=document.querySelectorAll('button[data-view]');
let view='45',yaw=0,zoom=1,scene,cpu,owner,closeup,running=false,revision=0,drag;
const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
function stop(){
  owner?.abort();
  scene?.destroy();
  scene=null;
  cpu?.destroy();
  cpu=null;
}
async function render(){
  let portrait=view==='portrait';
  if(!cpu&&(!scene||portrait!==closeup)){
    stop();
    closeup=portrait;
    const controller=owner=new AbortController();
    const options={signal:controller.signal,profile:settings(portrait),waitForAll:true,
      lost:()=>controller.abort(Error('Grafikanslutningen bröts. Välj en annan vy.'))};
    try{scene=await createScene({...options,backend:'webgpu'});}
    catch{
      controller.signal.throwIfAborted();
      try{scene=await createScene({...options,backend:'webgl'});}
      catch{
        controller.signal.throwIfAborted();
        const {softwareVillage}=await import('./cpu.js');
        controller.signal.throwIfAborted();
        cpu=softwareVillage();
        if(view==='portrait')view='45';
        portrait=false;
        $('party').checked=false;
        controls();
      }
    }
  }
  const {signal}=owner;
  const limit=cpu?1550:scene.limit;
  const scale=Math.min(devicePixelRatio,limit/Math.max(1,stage.clientWidth,stage.clientHeight));
  const {actors,rect}=shot({view,yaw,zoom,w:Math.round(stage.clientWidth*scale),h:Math.round(stage.clientHeight*scale),
    party:$('party').checked,light:$('day').value,focus:$('focus').value,orb:$('orb').checked,flame:$('flame').checked});
  if(cpu){
    await next();
    signal.throwIfAborted();
    picture.width=rect.w;
    picture.height=rect.h;
    cpu.draw(picture.getContext('2d'),rect);
    picture.hidden=false;
    paintLanes(grid,rect.cam);
    $('status').textContent='Terräng på CPU · Figurer och Kamera 2 kräver WebGPU eller WebGL 2';
    return;
  }
  const sample={},start=performance.now();
  do{
    await next();
    signal.throwIfAborted();
    if(portrait&&performance.now()-start>12000)rect.backdrop.waitForSky=false;
    if(performance.now()-start>240000)throw Error('Grafiken svarar inte. Prova att ladda om vyn.');
  }while(!scene.canDraw()||scene.draw(actors,rect,sample)?.length!==actors.length);
  if(scene.software){
    const image=await readback(scene.canvas,scene.name);
    signal.throwIfAborted();
    picture.width=rect.w;
    picture.height=rect.h;
    picture.getContext('2d').drawImage(image,0,0);
    picture.hidden=false;
  }else{
    // Keep hardware rendering on the GPU during orbit and zoom.
    if(!scene.canvas.isConnected)picture.after(scene.canvas);
    picture.hidden=true;
  }
  paintLanes(grid,rect.cam);
  $('status').textContent=[scene.name,rect.w+' × '+rect.h,actors.length?actors.length+' i MAX':'Terräng',
    ...(sample.triangles?[sample.triangles.toLocaleString('sv-SE')+' figurtrianglar']:[])].join('　·　');
}
function controls(){
  const portrait=view==='portrait';
  for(const button of buttons){
    button.setAttribute('aria-pressed',String(button.dataset.view===view));
    button.disabled=!!cpu&&button.dataset.view==='portrait';
  }
  $('actor').hidden=!portrait;
  for(const id of ['lanes','less','more'])$(id).disabled=portrait;
  $('party').disabled=portrait||!!cpu;
  $('orb').disabled=!!cpu||(portrait?$('focus').value!=='lyra':!$('party').checked);
  grid.style.display=$('lanes').checked&&!portrait?'block':'none';
  grid.removeAttribute('hidden');
}
async function change(){
  revision++;
  controls();
  if(running)return;
  running=true;
  let start;
  do{
    start=revision;
    const show=setTimeout(()=>{message.hidden=false;},280);
    message.textContent=$('party').checked||view==='portrait'?'Laddar scenen i MAX …':'Bygger byn …';
    try{await render();message.hidden=true;}
    catch(error){
      console.error(error);
      message.textContent='Vyn kunde inte ritas. '+error.message;
      message.hidden=false;
      stop();
    }finally{clearTimeout(show);}
  }while(start!==revision);
  running=false;
}
function magnify(k){
  if(view==='portrait')return;
  zoom=Math.max(.65,Math.min(3.2,zoom*k));change();
}
for(const button of buttons)button.onclick=()=>{view=button.dataset.view;yaw=0;zoom=1;change();};
$('less').onclick=()=>magnify(.82);
$('more').onclick=()=>magnify(1/.82);
stage.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.001));};
stage.onpointerdown=e=>{stage.setPointerCapture(e.pointerId);drag={x:e.clientX,yaw};};
stage.onpointermove=e=>{if(drag){yaw=drag.yaw+(drag.x-e.clientX)*.008;change();}};
stage.onlostpointercapture=()=>{drag=undefined;};
document.querySelector('form').onchange=e=>{
  if(e.target.id==='lanes')grid.style.display=$('lanes').checked?'block':'none';
  else change();
};
document.querySelector('form').onreset=()=>{view='45';zoom=1;yaw=0;requestAnimationFrame(change);};
new ResizeObserver(change).observe(stage);
window.addEventListener('pagehide',stop);
window.addEventListener('pageshow',e=>{if(e.persisted)change();});
