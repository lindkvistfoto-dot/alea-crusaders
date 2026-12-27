import {createScene} from '../../features/map/prometheus/pixi-scene.js';
import {unproject} from '../../features/map/prometheus/pixi-camera.js';
import {readback} from '../lyra-139/readback.js';
import {shot,settings,paintLanes} from './trial.js';

const $=id=>document.getElementById(id);
const stage=$('stage'),message=$('message'),picture=$('picture'),grid=$('grid');
const buttons=document.querySelectorAll('button[data-view]');
const detail={
  street:{yaw:.64,zoom:3.35,dx:-2.51,dz:-3.54},
  hjulet:{yaw:.63,zoom:4.83,dx:-2.49,dz:-5.72},
  ivy:{yaw:-.89,zoom:4.18,dx:2.48,dz:2.42}
};
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
$('wind').defaultChecked=!reduced.matches;
let view='45',yaw=0,zoom=1,scene,cpu,owner,closeup,running=false,revision=0,drag;
let dx=0,dz=0,max=true,cam,frame;
const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
function stop(){
  cancelAnimationFrame(frame);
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
        cpu=softwareVillage(max);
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
  const {actors,rect}=shot({view:detail[view]?'29':view,yaw,zoom,dx,dz,max,
    w:Math.round(stage.clientWidth*scale),h:Math.round(stage.clientHeight*scale),
    party:$('party').checked,light:$('day').value,focus:$('focus').value,orb:$('orb').checked,flame:$('flame').checked});
  cam=rect.cam;
  const terrain=max?'Terräng MAX':'GAIA 140';
  if(cpu){
    await next();
    signal.throwIfAborted();
    picture.width=rect.w;
    picture.height=rect.h;
    cpu.draw(picture.getContext('2d'),rect);
    picture.hidden=false;
    paintLanes(grid,rect.cam);
    $('status').textContent=terrain+' · CPU utan materialeffekter · Figurer kräver WebGPU eller WebGL 2';
    return;
  }
  controls();
  const animate=!$('wind').disabled&&$('wind').checked;
  const sample={},start=performance.now();
  if(animate)rect.gaiaTime=start*.001;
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
    // Reuse the submitted view. Pose loading, CPU readback and SVG overlays
    // stay out of the animation loop, including while the tab is hidden.
    if(animate){
      const gust=now=>{
        if(signal.aborted||document.hidden)return;
        if(scene.canDraw()){
          rect.gaiaTime=now*.001;
          scene.draw(actors,rect);
        }
        frame=requestAnimationFrame(gust);
      };
      frame=requestAnimationFrame(gust);
    }
  }
  paintLanes(grid,rect.cam);
  $('status').textContent=[scene.name,rect.w+' × '+rect.h,terrain,
    ...(sample.triangles?[sample.triangles.toLocaleString('sv-SE')+' figurtrianglar']:[])].join('　·　');
}
function controls(){
  const portrait=view==='portrait';
  $('classic').setAttribute('aria-pressed',String(!max));
  $('max').setAttribute('aria-pressed',String(max));
  for(const button of buttons){
    button.setAttribute('aria-pressed',String(button.dataset.view===view));
    button.disabled=!!cpu&&button.dataset.view==='portrait';
  }
  $('actor').hidden=!portrait;
  for(const id of ['lanes','less','more'])$(id).disabled=portrait;
  $('party').disabled=portrait||!!cpu;
  $('wind').disabled=!max||!!cpu||!!scene?.software;
  $('wind').parentElement.hidden=$('wind').disabled;
  $('orb').disabled=!!cpu||(portrait?$('focus').value!=='lyra':!$('party').checked);
  grid.style.display=$('lanes').checked&&!portrait?'block':'none';
  grid.removeAttribute('hidden');
}
async function change(){
  revision++;
  controls();
  if(running)return;
  stage.setAttribute('aria-busy','true');
  running=true;
  let start;
  do{
    start=revision;
    cancelAnimationFrame(frame);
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
  stage.setAttribute('aria-busy','false');
}
function magnify(k){
  if(view==='portrait')return;
  zoom=Math.max(.65,Math.min(9,zoom*k));change();
}
function choose(next){
  view=next;
  ({yaw=0,zoom=1,dx=0,dz=0}=detail[view]||{});
  change();
}
function terrain(next){
  if(next===max)return;
  max=next;
  if(cpu)stop();
  change();
}
$('classic').onclick=()=>terrain(false);
$('max').onclick=()=>terrain(true);
for(const button of buttons)button.onclick=()=>choose(button.dataset.view);
$('less').onclick=()=>magnify(.82);
$('more').onclick=()=>magnify(1/.82);
stage.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.001));};
stage.onpointerdown=e=>{
  stage.setPointerCapture(e.pointerId);
  drag={x:e.clientX,yaw};
  if(e.shiftKey&&view!=='portrait'&&cam){
    const lens=cam,box=stage.getBoundingClientRect();
    const point=p=>unproject(lens,(p.clientX-box.left)*lens.cw/box.width,(p.clientY-box.top)*lens.ch/box.height);
    const [x,z]=point(e);
    Object.assign(drag,{point,x:dx+x,z:dz+z});
  }
};
stage.onpointermove=e=>{
  if(!drag)return;
  if(drag.point){
    const [x,z]=drag.point(e);
    dx=Math.min(6.6,Math.max(-6.6,drag.x-x));
    dz=Math.min(6,Math.max(-6.6,drag.z-z));
  }else yaw=drag.yaw+(drag.x-e.clientX)*.008;
  change();
};
stage.onlostpointercapture=()=>{drag=undefined;};
document.querySelector('form').onchange=e=>{
  if(e.target.id==='lanes')grid.style.display=$('lanes').checked?'block':'none';
  else change();
};
document.querySelector('form').onreset=()=>requestAnimationFrame(()=>{terrain(true);choose('45');});
const first=new URLSearchParams(location.search).get('vy');
if(Object.hasOwn(detail,first))choose(first);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)cancelAnimationFrame(frame);
  else if($('wind').checked&&!$('wind').disabled)change();
});
reduced.onchange=()=>{$('wind').checked=$('wind').defaultChecked=!reduced.matches;change();};
new ResizeObserver(change).observe(stage);
window.addEventListener('pagehide',stop);
window.addEventListener('pageshow',e=>{if(e.persisted)change();});
