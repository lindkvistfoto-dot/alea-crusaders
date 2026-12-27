import {createScene} from '../../features/map/prometheus/pixi-scene.js';
import {mobileHDR} from '../../features/map/prometheus/hdr-guard.js';
import {sceneryProfile} from '../../features/map/prometheus/scenery-quality.js';
import {unproject} from '../../features/map/prometheus/pixi-camera.js';
import {readback} from '../lyra-139/readback.js';
import {shot,settings,paintLanes} from './trial.js';
import {passage} from './passage.js';
import {cameraFrames} from './orbit.js';
import {performanceMeter} from './performance.js';

const $=id=>document.getElementById(id);
const stage=$('stage'),message=$('message'),picture=$('picture'),grid=$('grid');
const buttons=document.querySelectorAll('button[data-view]');
const detail={
  street:{yaw:.64,zoom:3.35,dx:-2.51,dz:-3.54},
  hjulet:{yaw:.63,zoom:4.83,dx:-2.49,dz:-5.72},
  foremal:{yaw:-.18,zoom:3.15,dx:.27,dz:-1.94},
  ivy:{yaw:-.89,zoom:4.18,dx:2.48,dz:2.42}
};
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
// Trial-only comparisons. Never persist overrides to the player's graphics settings.
const query=new URLSearchParams(location.search),first=query.get('vy');
$('measure').checked=query.get('mat')==='1';
$('strands').checked=query.get('har')==='1';
const coarse=matchMedia('(pointer: coarse)').matches;
const meter=performanceMeter(),reading=$('reading'),times=$('times');
let reportAt=0,settle;
function resetMeter(){
  meter.reset();
  reportAt=0;
  reading.textContent='Spela eller vrid för att mäta';
  times.hidden=true;
}
resetMeter();
function report(now){
  if(now<reportAt)return;
  const stats=meter.read(now);
  if(!stats)return;
  reportAt=now+300;
  const ms=v=>v==null?'–':v.toFixed(1).replace('.',',')+' ms';
  reading.textContent=Math.round(stats.fps)+' fps · P95 '+Math.round(stats.p95)+' ms';
  times.hidden=false;
  times.textContent='Senaste prov · CPU '+ms(stats.cpu)+' · GPU '+ms(stats.gpu)+' · Väntan på GPU '+stats.blocked+' gånger';
}
const hdrGuard=query.get('hdr')==='1'||(query.get('hdr')!=='0'&&mobileHDR());
const backends=query.get('backend')==='webgl'?['webgl']:['webgpu','webgl'];
const levels={base:'Bas','3d':'3D',max:'MAX'};
for(const [id,key] of [['figures','figurer'],['terrain','terrang'],['objects','objekt']]){
  const value=query.get(key)==='bas'?'base':query.get(key);
  if([...$(id).options].some(o=>o.value===value))$(id).value=value;
}
function quality(){
  const figures=$('figures').value,terrain=$('terrain').value,objects=$('objects').value;
  const scenery={terrain,objects};
  const profile=sceneryProfile(settings(false,figures),scenery);
  return {figures,scenery,profile,relief:terrain!=='140'};
}
$('wind').defaultChecked=!reduced.matches;
let view='45',yaw=0,zoom=1,scene,cpu,owner,sceneKey,running=false,revision=0,drag;
let dx=0,dz=0,cam,motion,moved=false;
let walk,elapsed=0,playing=false;
function position(u){
  const percent=Math.round(u*100);
  if($('percent').textContent!==percent+' %')$('percent').textContent=percent+' %';
  $('progress').value=u*100;
}
function restart(){
  walk=view==='steg'?passage($('walker').value,$('route').value):undefined;
  if(!walk)return;
  elapsed=walk.duration*$('progress').valueAsNumber/100;
  position(elapsed/walk.duration);
}
const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
function stop(){
  clearTimeout(settle);
  motion?.stop();
  motion=null;
  owner?.abort();
  scene?.destroy();
  scene=null;
  cpu?.destroy();
  cpu=null;
}
function failure(error){
  console.error(error);
  message.textContent='Vyn kunde inte ritas. '+error.message;
  message.hidden=false;
  stop();
}
function overlay(){
  if(cam&&$('lanes').checked&&!cam.face)paintLanes(grid,cam);
}
function move(){
  moved=true;
  if(motion)motion.request();
  else if(!running)change();
}
async function render(version){
  let portrait=view==='portrait';
  const {figures,scenery,profile,relief}=quality();
  const key=figures+'-'+portrait;
  if(!cpu&&(!scene||key!==sceneKey)){
    stop();
    sceneKey=key;
    const controller=owner=new AbortController();
    const options={signal:controller.signal,profile:{...settings(portrait,figures),hdrGuard},waitForAll:true,
      lost:()=>controller.abort(Error('Grafikanslutningen bröts. Välj en annan vy.'))};
    for(const backend of backends){
      try{scene=await createScene({...options,backend});break;}
      catch{controller.signal.throwIfAborted();}
    }
    if(!scene){
      const {softwareVillage}=await import('./cpu.js');
      controller.signal.throwIfAborted();
      cpu=softwareVillage(relief,profile);
      if(view==='portrait'||walk||view==='foremal'){view='45';walk=undefined;dx=dz=yaw=0;zoom=1;}
      portrait=false;
      $('party').checked=false;
      controls();
    }
  }
  if(version!==revision)return;
  const {signal}=owner;
  const limit=cpu?1550:scene.limit;
  const scale=Math.min(devicePixelRatio,limit/Math.max(1,stage.clientWidth,stage.clientHeight));
  const {actors,rect,aim}=shot({view:detail[view]?'29':view,yaw,zoom,dx,dz,max:relief,figures,scenery,
    showObjects:view==='foremal',walk,elapsed,footing:relief&&$('footing').checked,
    w:Math.round(stage.clientWidth*scale),h:Math.round(stage.clientHeight*scale),
    party:view!=='foremal'&&$('party').checked,light:$('day').value,focus:$('focus').value,orb:$('orb').checked,flame:$('flame').checked});
  cam=rect.cam;
  moved=false;
  function aimLatest(){
    if(!moved)return;
    aim(yaw,zoom,dx,dz);
    cam=rect.cam;
    moved=false;
  }
  const terrain=relief?'Terräng '+levels[profile.terrainTier]+' · Objekt '+levels[profile.objectTier]:'GAIA 140';
  if(cpu){
    await next();
    signal.throwIfAborted();
    if(version!==revision)return;
    aimLatest();
    picture.width=rect.w;
    picture.height=rect.h;
    cpu.draw(picture.getContext('2d'),rect);
    picture.hidden=false;
    overlay();
    $('status').textContent=terrain+' · CPU utan materialeffekter · Figurer kräver WebGPU eller WebGL 2';
    return;
  }
  controls();
  const animate=!$('wind').disabled&&$('wind').checked;
  const compare=!$('strands').disabled&&$('strands').checked;
  const measure=()=>$('measure').checked&&(moved||walk&&playing);
  rect.strandTrial=!!(compare&&playing);
  function status(sample){
    $('status').textContent=[scene.name,rect.w+' × '+rect.h,terrain,
      ...(hdrGuard&&profile.shadows?['HDR-skydd']:[]),
      ...(walk?[scene.software?'Dra reglaget för att stega':'Gångprov · halv fart']:[]),
      ...(rect.strandTrial?['Lättare hår']:[]),
      ...(sample.triangles?[sample.triangles.toLocaleString('sv-SE')+' figurtrianglar']:[])].join('　·　');
  }
  const sample={},start=performance.now();
  if(animate)rect.gaiaTime=start*.001;
  do{
    await next();
    signal.throwIfAborted();
    if(version!==revision)return;
    aimLatest();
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
    let restore=false;
    motion=cameraFrames({
      scene,failed:failure,
      needed:()=>!signal.aborted&&!document.hidden&&revision===version&&(restore||moved||animate||walk&&playing),
      blocked(now){if(measure())meter.blocked(now);},
      draw(now,dt){
        const turning=moved,record=measure(),start=record?performance.now():0;
        const before=rect.strandTrial;
        if(compare&&!playing){
          if(turning){
            clearTimeout(settle);
            rect.strandTrial=true;
            // Restore the detailed strands even if both play and wind are off.
            settle=setTimeout(()=>{restore=true;motion?.request();},240);
          }else if(restore)rect.strandTrial=false;
          restore=false;
        }
        const switched=before!==rect.strandTrial;
        const probe=record||switched?{}:undefined;
        aimLatest();
        if(animate)rect.gaiaTime=now*.001;
        if(walk&&playing){
          elapsed+=dt*.5;
          const {actor,u}=walk.sample(elapsed);
          actors[0]=actor;
          position(u);
        }
        if(!scene.draw(actors,rect,probe)){
          moved=turning;
          rect.strandTrial=before;
          restore=switched&&!turning;
          return;
        }
        if(turning)overlay();
        if(record){
          meter.record(now,probe,performance.now()-start);
          report(now);
        }
        if(switched)status(probe);
      }
    });
  }
  overlay();
  status(sample);
}
function controls(){
  const portrait=view==='portrait';
  const {relief,profile}=quality();
  $('objects').disabled=!relief;
  for(const button of buttons){
    button.setAttribute('aria-pressed',String(button.dataset.view===view));
    button.disabled=!!cpu&&['portrait','steg','foremal'].includes(button.dataset.view);
  }
  $('actor').hidden=!portrait;
  $('steps').hidden=!walk;
  if(scene?.software)playing=false;
  $('play').hidden=!!scene?.software;
  $('play').textContent=playing?'Pausa':'Spela';
  $('footing').disabled=!relief;
  $('footing').parentElement.hidden=!relief;
  const staticOnly=!!(cpu||scene?.software);
  $('measure').parentElement.hidden=staticOnly;
  reading.hidden=staticOnly||!$('measure').checked;
  if(reading.hidden)times.hidden=true;
  $('strands').disabled=staticOnly||!coarse||!walk||!profile.astridMax||$('walker').value!=='astrid';
  $('strands').parentElement.hidden=$('strands').disabled;
  for(const id of ['party','orb'])$(id).parentElement.hidden=!!walk||view==='foremal';
  for(const id of ['lanes','less','more'])$(id).disabled=portrait;
  $('party').disabled=portrait||!!cpu;
  $('wind').disabled=!relief||profile.terrainTier==='base'||!!cpu||!!scene?.software;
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
    clearTimeout(settle);
    motion?.stop();
    motion=null;
    moved=false;
    const show=setTimeout(()=>{message.hidden=false;},280);
    message.textContent=walk||$('party').checked||view==='portrait'?'Laddar scenen …':'Bygger byn …';
    try{await render(start);message.hidden=true;}
    catch(error){failure(error);}
    finally{clearTimeout(show);}
    // Software readback can finish after another move. Submit its latest
    // pose next, without cancelling the image already being transferred.
  }while(start!==revision||moved&&!motion);
  running=false;
  stage.setAttribute('aria-busy','false');
}
function magnify(k){
  if(view==='portrait')return;
  zoom=Math.max(.65,Math.min(9,zoom*k));move();
}
function choose(next){
  resetMeter();
  view=next;
  restart();
  playing=!!walk&&!reduced.matches&&!scene?.software;
  ({yaw=0,zoom=1,dx=0,dz=0}=detail[view]||{});
  change();
}
$('levels').onchange=()=>{
  resetMeter();
  playing=false;
  if(cpu)stop();
  change();
};
for(const button of buttons)button.onclick=()=>choose(button.dataset.view);
$('less').onclick=()=>magnify(.82);
$('more').onclick=()=>magnify(1/.82);
stage.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.001));};
stage.onpointerdown=e=>{
  if(drag||!e.isPrimary)return;
  stage.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,yaw};
  if(e.shiftKey&&view!=='portrait'&&cam){
    const lens=cam,box=stage.getBoundingClientRect();
    const point=p=>unproject(lens,(p.clientX-box.left)*lens.cw/box.width,(p.clientY-box.top)*lens.ch/box.height);
    const [x,z]=point(e);
    Object.assign(drag,{point,x:dx+x,z:dz+z});
  }
};
stage.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  if(drag.point){
    const [x,z]=drag.point(e);
    dx=Math.min(6.6,Math.max(-6.6,drag.x-x));
    dz=Math.min(6,Math.max(-6.6,drag.z-z));
  }else yaw=drag.yaw+(drag.x-e.clientX)*.008;
  move();
};
stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
  if(drag?.id===e.pointerId)drag=undefined;
};
$('play').onclick=()=>{playing=!playing;if(playing)resetMeter();change();};
$('progress').oninput=()=>{
  playing=false;
  elapsed=walk.duration*$('progress').valueAsNumber/100;
  position(elapsed/walk.duration);
  change();
};
document.querySelector('form').onchange=e=>{
  if(e.target.id==='progress')return;
  if(e.target.id==='measure'){resetMeter();controls();return;}
  if(e.target.id!=='lanes')resetMeter();
  if(e.target.id==='walker'||e.target.id==='route')restart();
  // Freeze at the identical pose to compare contact with the flat rig.
  if(e.target.id==='footing')playing=false;
  if(e.target.id==='lanes'){
    grid.style.display=$('lanes').checked?'block':'none';
    overlay();
  }
  else change();
};
document.querySelector('form').onreset=()=>requestAnimationFrame(()=>{
  $('figures').value='max';
  $('terrain').value=$('objects').value='auto';
  if(cpu)stop();
  choose('45');
});
if(first==='steg'){
  for(const [key,id] of [['figur','walker'],['bana','route']]){
    if([...$(id).options].some(o=>o.value===query.get(key)))$(id).value=query.get(key);
  }
  $('footing').checked=query.get('mark')!=='0';
  if(query.has('steg'))$('progress').value=query.get('steg');
  choose(first);
  if(query.has('steg'))playing=false;
}else if(Object.hasOwn(detail,first))choose(first);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){motion?.stop();motion=null;drag=undefined;}
  else if(moved||walk&&playing||$('wind').checked&&!$('wind').disabled||scene&&!scene.software)change();
});
reduced.onchange=()=>{if(reduced.matches)playing=false;$('wind').checked=$('wind').defaultChecked=!reduced.matches;change();};
new ResizeObserver(change).observe(stage);
window.addEventListener('pagehide',stop);
window.addEventListener('pageshow',e=>{if(e.persisted)change();});
