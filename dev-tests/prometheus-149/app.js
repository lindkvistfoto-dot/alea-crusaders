import {presets} from '../../features/map/prometheus/quality.js';
import {actorOf,availableFor,clipFor,clipName,defenceFor,groups,rehearsal} from './rehearsal.js';
import {speedStudio} from './studio.js';

const byId=id=>document.getElementById(id);
const stage=byId('stage'),overlay=byId('overlay'),retry=byId('retry');
const quality=byId('quality'),theme=byId('theme'),mirror=byId('mirror');
const timebar=byId('time'),play=byId('play'),loop=byId('loop');
const moves=byId('moves'),roles=byId('roles'),angles=byId('angles');
const defence=byId('defence'),attacker=byId('attacker');
const query=new URLSearchParams(location.search);
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const names={astrid:'Astrid Eldhjärta',guard:'Skelettvakt',evalin:'Evalin Hugger'};
const symbols={guard:'◇',victory:'♛','air-path':'◎',series:'▷','spear-flourish':'⟳'};
const clamp=(x,low,high)=>Math.max(low,Math.min(x,high));
const stamp=n=>n.toFixed(2).replace('.',',');
function preset(control,value,fallback){
  control.value=[...control.options].some(o=>o.value===value)?value:fallback;
}
preset(quality,query.get('quality'),matchMedia('(pointer: coarse)').matches?'high3d':'real3d');
preset(theme,query.get('theme'),'village');
mirror.checked=query.get('hand')==='left';
attacker.checked=query.get('solo')!=='1';
const initial=clipFor(query.get('move'),query.get('role'));
let role=actorOf(initial,query.get('role')),clip=initial;
let time=0,playing=false,repeat=true,view='cinema',yaw=0,pitch=8,zoom=1,drag;
let scene,request,scope,last,waiting,attempt;
const cache={astrid:'guard',evalin:'spear-flourish',guard:'guard'};
let timeline;
const studio=speedStudio(query,initial,start=>{
  syncTimeline();
  durations();
  if(start)seek(0,playing||!reduced);
  else{last=undefined;clock();writeURL();}
});

function writeURL(){
  const url=new URL(location.href);
  url.search=new URLSearchParams({move:clip.id,quality:quality.value});
  if(role==='guard')url.searchParams.set('role',role);
  if(mirror.checked)url.searchParams.set('hand','left');
  if(clip.attack&&!attacker.checked)url.searchParams.set('solo','1');
  if(theme.value!=='village')url.searchParams.set('theme',theme.value);
  studio.write(url.searchParams,!playing);
  if(!playing)url.searchParams.set('at',time.toFixed(3));
  history.replaceState(null,'',url);
}
function tick(){
  if(!request&&scene&&!document.hidden)request=requestAnimationFrame(draw);
}
function pause(value){
  playing=!value;
  play.textContent=playing?'Pausa':'Spela';
  last=undefined;
  tick();
}
function seek(seconds,run=false){
  time=clamp(seconds,0,clip.duration);
  pause(!run);
  clock();
  writeURL();
}
function clock(){
  const at=timeline.playTime(time);
  timebar.value=at;
  byId('clock').value=stamp(at)+' / '+stamp(timeline.duration)+' s';
}
function syncTimeline(){
  timeline=studio.clock(clip);
  timebar.max=timeline.duration;
  const peak=clip.impact??clip.peak;
  byId('mark').hidden=!peak;
  if(peak)byId('mark').style.left=100*timeline.playTime(peak)/timeline.duration+'%';
}
function durations(){
  for(const button of moves.querySelectorAll('button[data-move]')){
    button.querySelector('em').textContent=stamp(studio.duration(clipFor(button.dataset.move)))+' s';
  }
}
function pressed(group,key,value){
  for(const button of group.querySelectorAll('button'))
    button.setAttribute('aria-pressed',String(button.dataset[key]===value));
}
function list(){
  pressed(roles,'role',role);
  const old=moves.scrollTop;
  moves.replaceChildren();
  for(const [name,items] of groups){
    const choices=items.filter(c=>availableFor(c,role));
    if(!choices.length)continue;
    const heading=document.createElement('h3');
    heading.textContent=name;
    moves.append(heading);
    for(const c of choices){
      const button=document.createElement('button'),icon=document.createElement('b'),end=document.createElement('em');
      icon.textContent=symbols[c.id]||'→';
      if(c.kind){
        const angle=c.kind==='thrust'?-32*c.y:Math.atan2(-c.y,mirror.checked?-c.x:c.x)*180/Math.PI;
        icon.style.transform='rotate('+angle+'deg)';
      }
      icon.setAttribute('aria-hidden','true');
      end.textContent=stamp(studio.duration(c))+' s';
      button.dataset.move=c.id;
      if(c.attack)button.setAttribute('aria-label',clipName(c,mirror.checked));
      button.append(icon,clipName(c.attack?clipFor(c.attack):c,mirror.checked),end);
      moves.append(button);
    }
  }
  pressed(moves,'move',clip.id);
  moves.scrollTop=old;
}
function choose(next,who,at,run=at==null&&!reduced){
  const change=who!==role;
  if(at==null)studio.reset();
  // On a phone the movement list is below the picture. Bring frame one
  // into view before starting the clock, even for the last thrust.
  const frame=byId('frame');
  if(moves.children.length&&frame.getBoundingClientRect().top<0)
    frame.scrollIntoView({block:'start',behavior:'instant'});
  role=who;
  clip=next;
  studio.select(clip);
  cache[role]=clip.id;
  // A duel can keep both actors warm. Switching may also load Evalin.
  // Release the previous MAX model and its GPU resources before loading another.
  if(change&&quality.value==='max3d')open();
  if(change||!moves.children.length){list();moves.scrollTop=0;}
  pressed(moves,'move',clip.id);
  if(moves.scrollHeight>moves.clientHeight)
    moves.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
  defence.hidden=!clip.attack;
  if(clip.attack)pressed(defence,'defence',clip.kind);
  byId('actor').textContent=names[role];
  byId('title').textContent=clipName(clip,mirror.checked);
  syncTimeline();
  const peak=clip.impact??clip.peak;
  seek(at??(reduced?peak||0:0),run);
}

function message(text,error=false){
  overlay.textContent=text;
  overlay.hidden=!text;
  retry.hidden=!error;
  stage.setAttribute('aria-busy',String(!!text&&!error));
}
function close(){
  cancelAnimationFrame(request);
  request=last=waiting=undefined;
  scope?.abort();
  scene?.destroy();
  scene=null;
  stage.replaceChildren();
}
async function open(backend=navigator.gpu?'webgpu':'webgl'){
  close();
  const controller=scope=new AbortController(),{signal}=controller;
  delete byId('status').dataset.triangles;
  byId('status').textContent='';
  message('Förbereder scenen …');
  function failed(error){
    if(signal.aborted)return;
    if(backend==='webgpu')return open('webgl');
    console.error(error);
    close();
    const unavailable=/no available renderer|webgl2 setup/i.test(error?.message||'');
    message(unavailable?'För 3D krävs WebGL 2 eller WebGPU. Kontrollera webbläsarens grafikacceleration.':
      'Kunde inte visa figuren. Prova att starta om i 3D.',true);
    retry.textContent=unavailable?'Försök igen':'Försök med 3D';
  }
  attempt=failed;
  try{
    const profile={...presets[quality.value].pixi,camera2:true};
    const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
    if(signal.aborted)return;
    const next=await createScene({profile,signal,backend,lost:failed,waitForAll:true});
    if(signal.aborted)return next.destroy();
    // A software WebGPU adapter can submit textures without presenting the
    // canvas. Keep the requested quality but use WebGL on those machines.
    if(backend==='webgpu'&&next.software){
      next.destroy();
      return open('webgl');
    }
    stage.replaceChildren(next.canvas);
    scene=next;
    tick();
  }catch(error){failed(error);}
}
function draw(now){
  request=undefined;
  if(!scene||document.hidden)return;
  try{
    const width=stage.clientWidth,height=stage.clientHeight;
    if(!width||!height)return;
    const max=Math.min(scene.limit,presets[quality.value].pixi.limit);
    const scale=Math.min(devicePixelRatio,max/Math.max(width,height));
    const w=Math.round(width*scale),h=Math.round(height*scale);
    const elapsed=playing&&last!=null?Math.min(.08,(now-last)/1000):0;
    const next=studio.frame(clip,time,elapsed,repeat);
    const frame=rehearsal({clip,time:next.time,role,w,h,mirror:mirror.checked,solo:!attacker.checked,
      theme:theme.value,view,yaw,pitch,zoom,reduced});
    const sample={};
    const ready=scene.draw(frame.items,frame.rect,sample);
    if(!ready?.length){
      waiting??=now;
      if(ready)last=undefined;
      if(ready&&now-waiting>250)message('Laddar '+names[role]+' …');
      if(now-waiting>90000)throw Error('Modellen kunde inte laddas');
      return tick();
    }
    waiting=undefined;
    last=now;
    time=next.time;
    if(studio.commit(next))syncTimeline();
    yaw=frame.yaw;
    pitch=frame.pitch;
    if(!overlay.hidden)message('');
    const title=clipName(frame.move,mirror.checked);
    if(byId('title').textContent!==title)byId('title').textContent=title;
    if(byId('status').dataset.triangles!==String(sample.triangles)){
      byId('status').dataset.triangles=sample.triangles;
      byId('status').textContent=scene.name+' · '+sample.triangles.toLocaleString('sv-SE')+' trianglar';
    }
    clock();
    if(next.stop){pause(true);writeURL();}
    if(playing)tick();
  }catch(error){attempt(error);}
}

roles.onclick=e=>{
  const who=e.target.closest('button')?.dataset.role;
  if(!who||who===role)return;
  const shared=who!=='evalin'&&role!=='evalin'&&actorOf(clip,'guard')==='guard';
  choose(shared?clip:clipFor(cache[who]),who,shared&&!playing?time:undefined);
};
moves.onclick=e=>{
  const id=e.target.closest('button')?.dataset.move;
  if(id)choose(clipFor(id,role),role);
};
defence.onclick=e=>{
  const kind=e.target.dataset.defence;
  if(!kind||kind===clip.kind)return;
  const next=defenceFor(clip.attack,kind);
  if(next)choose(next,role,time,playing);
};
function camera(mode){
  view=mode;zoom=1;
  pressed(angles,'view',view);
  tick();
}
angles.onclick=e=>{if(e.target.dataset.view)camera(e.target.dataset.view);};
function magnify(factor){zoom=clamp(zoom*factor,.55,2.7);tick();}
byId('plus').onclick=()=>magnify(1.13);
byId('minus').onclick=()=>magnify(1/1.13);
stage.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0012));};
stage.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return;
  stage.setPointerCapture(e.pointerId);
  drag={x:e.clientX,y:e.clientY,yaw,pitch,id:e.pointerId};
};
stage.onpointermove=e=>{
  if(e.pointerId!==drag?.id)return;
  view='free';pressed(angles,'view',view);
  yaw=drag.yaw+(e.clientX-drag.x)*230/stage.clientWidth;
  pitch=clamp(drag.pitch+(e.clientY-drag.y)*125/stage.clientHeight,-10,86);
  tick();
};
stage.onlostpointercapture=()=>{drag=undefined;};
function restart(){studio.reset();syncTimeline();seek(0,true);}
play.onclick=()=>!playing&&time>=clip.duration&&!studio.firstTake?restart():seek(time,!playing);
byId('again').onclick=restart;
loop.onclick=()=>{repeat=!repeat;loop.setAttribute('aria-pressed',String(repeat));};
timebar.oninput=()=>seek(timeline.sourceTime(timebar.valueAsNumber));
mirror.onchange=()=>{list();writeURL();tick();};
attacker.onchange=()=>{writeURL();tick();};
quality.onchange=()=>{writeURL();open();};
theme.onchange=()=>{writeURL();tick();};
retry.onclick=()=>{quality.value='high3d';writeURL();open();};
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.target.matches('select,input'))return;
  if(e.code==='Space'&&!e.target.matches('button'))play.click();
  else if(e.key==='ArrowRight'||e.key==='ArrowLeft')
    seek(timeline.sourceTime(timeline.playTime(time)+(e.key==='ArrowRight'?1:-1)/60));
  else return;
  e.preventDefault();
});
new ResizeObserver(tick).observe(stage);
document.addEventListener('visibilitychange',()=>{last=waiting=undefined;tick();});
window.addEventListener('pagehide',close);
window.addEventListener('pageshow',e=>{if(e.persisted)open();});
const at=query.has('at')?Number(query.get('at')):NaN;
camera(view);
choose(initial,role,Number.isFinite(at)?at:undefined);
open();
