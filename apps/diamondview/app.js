import * as T from 'three';
import {buildField,sunlight} from './field.js';
import {addPark} from './park.js';
import {play,clock,events,createPlay,situation} from './game.js';
import {cameraRig,cameras} from './camera.js';
import {createEcho,caption} from './echo.js';

const $=id=>document.getElementById(id);
const canvas=$('field');
const echo=createEcho();
const icons={
  play:'<path fill="currentColor" stroke="none" d="M6 3.8 20 12 6 20.2Z"/>',
  pause:'<path stroke-width="4" d="M8 5v14M16 5v14"/>',
  restart:'<path d="M4 10a8.4 8.4 0 1 1 1.4 7M4 4v6h6"/>',
  audio:'<path d="M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6M19 6q6 6 0 12"/>',
  muted:'<path d="M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5"/>',
  full:'<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  cc:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M10 10Q6 8 6 12t4 2m8-4q-4-2-4 2t4 2"/>',
  auto:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M9 10l5 2-5 2Z" fill="currentColor"/>',
  free:'<ellipse cx="12" cy="12" rx="10" ry="5"/><ellipse cx="12" cy="12" rx="5" ry="10"/>',
};
const icon=name=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
const pressed=(button,on)=>button.setAttribute('aria-pressed',String(on));
const timecode=t=>'0:'+String(Math.floor(t)).padStart(2,'0');
const runs=team=>team.scores.reduce((a,b)=>a+b,0);
let t=0, playing=false, speed=1, sound=false, cc=false, angle='auto', last=null;
let panel='',notice,frame=0, renderer,scene,camera,game,sky,positionCamera;
function hint(msg){
  clearTimeout(notice);
  $('hint').textContent=msg;
  $('hint').hidden=false;
  notice=setTimeout(()=>$('hint').hidden=true,2600);
}
function invalidate(){
  if(!frame) frame=requestAnimationFrame(draw);
}
let hideControls;
function showControls() {
  const view=document.querySelector('main');
  clearTimeout(hideControls);
  view.classList.remove('immersive');
  if(document.fullscreenElement && playing){
    hideControls=setTimeout(()=>view.classList.add('immersive'),2100);
  }
}
function setPlaying(on){
  if(on && t>=clock.end) t=0;
  playing=on;
  showControls();
  $('play').innerHTML=icon(playing?'pause':t>=clock.end?'restart':'play');
  $('play').setAttribute('aria-label',playing?'Pausa':t>=clock.end?'Spela igen':'Spela');
  last=null;
  if(!playing) echo.stop();
  invalidate();
}
function seek(to){
  echo.stop();
  t=T.MathUtils.clamp(to,0,clock.end);
  setPlaying(playing && t<clock.end);
}
function cameraView(k){
  angle=k;
  canvas.classList.toggle('free',k==='free');
  for(const btn of $('cameras').children) pressed(btn,btn.dataset.view===angle);
  if(k==='free') hint('Dra för att rotera · nyp eller rulla för att zooma');
  invalidate();
}
function setPanel(key){
  panel=key;
  for(const b of document.querySelectorAll('nav button')) pressed(b,b.dataset.panel===panel);
  $('panel').hidden=!panel;
  if(!panel) return;
  setPlaying(false);
  $('panel').querySelector('h2').textContent=key==='box'?'Box score':'Matchlogg';
  const content=$('panel').querySelector('article');
  if(panel==='box'){
    const rows=[play.away,play.home].map(team=>{
      const cells=[...team.scores,runs(team),team.hits,team.errors];
      return '<tr><td>'+team.name.split(' ').pop()+'</td>'+cells.map(n=>'<td>'+n+'</td>').join('')+'</tr>';
    });
    content.innerHTML='<table><thead><tr><th>Lag</th>'+['1','2','3','4','5','6','R','H','E'].map(n=>'<th>'+n+'</th>').join('')+
      '</tr></thead><tbody>'+rows.join('')+'</tbody></table><p>Karlskoga Bats mot Falcons · Botten av sjätte</p>'+
      '<p>R · Poäng &nbsp; H · Hits &nbsp; E · Fel</p>';
  } else {
    content.replaceChildren();
    const active=events.filter(([at])=>at<=t).length-1;
    events.forEach(([at,title,body],i)=>{
      const b=document.createElement('button');
      b.className='event'+(i===active?' active':'');
      b.innerHTML='<time>'+timecode(Math.round(at))+'</time><span>'+title+'<small>'+body+'</small></span>';
      b.onclick=()=>{setPanel('');seek(at);cameraView('auto');};
      content.append(b);
    });
  }
  content.insertAdjacentHTML('beforeend','<p>Simulerad match med fiktiva spelare. Rörelser och bollbanor är en möjlig tolkning av spelet. ECHO läser ett svenskt manus med enhetens talsyntes när svenska röster finns.</p>');
}
function controls(){
  for(const id of ['play','restart','cc','full']) $(id).innerHTML=icon(id);
  $('audio').innerHTML=icon('muted');
  $('home').textContent=runs(play.home);
  $('away').textContent=runs(play.away);
  $('inning').textContent=play.inning;
  $('seek').max=clock.end;
  $('duration').textContent=timecode(clock.end);
  $('restart').onclick=()=>{setPanel('');seek(0);setPlaying(true)};
  $('play').onclick=()=>{setPanel('');setPlaying(!playing)};
  $('seek').oninput=e=>{setPanel('');seek(+e.target.value)};
  $('speed').onclick=()=>{
    speed=speed===1?.5:speed===.5?.25:1;
    $('speed').textContent=String(speed).replace('.',',')+'×';
    if(sound && speed<1) hint('Slowmotion · tal pausat');
    last=null;
    invalidate();
  };
  $('cc').onclick=()=>{cc=!cc;pressed($('cc'),cc);invalidate()};
  $('audio').onclick=()=>{
    sound=!sound; echo.enable(sound); pressed($('audio'),sound);
    $('audio').innerHTML=icon(sound?'audio':'muted');
    hint(speed===1||!sound?echo.status():'Slowmotion · tal pausat');
    invalidate();
  };
  document.addEventListener('fullscreenchange',showControls);
  for(const event of ['pointermove','pointerdown','focusin']){
    document.addEventListener(event,()=>{ if(document.fullscreenElement) showControls(); });
  }
  $('full').onclick=async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {hint('Helskärm stöds inte i den här vyn. Öppna sidan i webbläsaren.');}
  };
  for(const [key,name] of cameras){
    const btn=document.createElement('button');
    btn.dataset.view=key;
    btn.innerHTML=(icons[key]?icon(key):'')+name;
    btn.onclick=()=>{setPanel('');cameraView(key)};
    $('cameras').append(btn);
  }
  cameraView('auto');
  for(const b of document.querySelectorAll('nav button')) b.onclick=()=>setPanel(panel===b.dataset.panel?'':b.dataset.panel);
  $('close').onclick=()=>setPanel('');
  for(const [at] of events.slice(2)){
    const i=document.createElement('i');
    i.style.left=100*at/clock.end+'%';
    document.querySelector('.rail').append(i);
  }
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.altKey||e.metaKey) return;
    if(e.code==='Escape') return setPanel('');
    if(e.code==='Space' && (e.target.tagName!=='BUTTON'||e.target.dataset.view)){
      e.preventDefault();
      if(!e.repeat) $('play').click();
    }
    if(!panel && ['ArrowLeft','ArrowRight'].includes(e.code)){
      e.preventDefault();setPlaying(false);seek(t+(e.code==='ArrowRight'?1:-1)/30);
    }
    const key=e.key.toLowerCase();
    if(/^[1-7]$/.test(key)) $('cameras').children[Number(key)-1].click();
    const action={m:'audio',r:'restart',f:'full',c:'cc'}[key];
    if(action && !e.repeat) $(action).click();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlaying(false)});
}
let previousLabel;
function overlay(){
  const {outs,occupied,count}=situation(t);
  $('time').textContent=timecode(t);
  $('seek').value=t;
  document.querySelector('.rail').style.setProperty('--progress',100*t/clock.end+'%');
  $('base1').classList.toggle('on',occupied);
  $('base1').parentElement.setAttribute('aria-label',occupied?'Löpare på ettan':'Tomma baser');
  $('outs').setAttribute('aria-label',outs+' brända');
  [...$('outs').children].forEach((el,i)=>el.classList.toggle('on',i<outs));
  $('count').textContent=count;
  const label=t>=clock.first?'DUBBELSPEL  ·  6–4–3':t>=clock.second?'BRÄND PÅ TVÅAN':t>=clock.hit?'BOLLEN I SPEL':'';
  if(previousLabel!==label){
    $('bugText').classList.toggle('result',Boolean(label));
    $('bugText').innerHTML=label||'<span><em>P</em>'+play.pitcher.name.toUpperCase()+'</span><span><em>SLAG</em>'+play.batter.name.toUpperCase()+'</span>';
    previousLabel=label;
  }
  const cue=cc && caption(t);
  $('caption').hidden=!cue;
  if(cue){
    $('caption').firstElementChild.textContent=cue.role;
    $('caption').lastElementChild.textContent=cue.text;
  }
}
function draw(now){
  frame=0;
  if(playing){
    if(last!==null) t=Math.min(clock.end,t+(now-last)*speed/1000);
    last=now;
    if(t>=clock.end) setPlaying(false);
  }
  if(renderer.getContext().isContextLost()) return;
  game.update(t);
  positionCamera(angle,t);
  sky.position.copy(camera.position);
  // A small screen-space floor keeps the ball legible in the high camera.
  const metres=game.ball.position.distanceTo(camera.position)*Math.tan(camera.fov*Math.PI/360);
  game.ball.scale.setScalar(Math.max(1,metres*4/(canvas.clientHeight*.037)));
  renderer.render(scene,camera);
  overlay();
  echo.update(t,playing,speed);
  $('boot').hidden=true;
  if(playing) invalidate();
}
function start(){
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.outputEncoding=T.sRGBEncoding;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  scene=new T.Scene();
  camera=new T.PerspectiveCamera(42,1,.15,650);
  sky=sunlight(scene);
  buildField(scene,renderer);
  addPark(scene);
  game=createPlay(scene);
  positionCamera=cameraRig(camera,canvas,invalidate);
  const resize=()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(w<1||h<1)return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2,Math.sqrt(4.5e6/(w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    invalidate();
  };
  new ResizeObserver(resize).observe($('stage'));
  canvas.addEventListener('webglcontextlost',()=>{
    setPlaying(false);
    $('boot').hidden=false;
    $('boot').textContent='Återställer 3D-bilden …';
  });
  canvas.addEventListener('webglcontextrestored',resize);
  controls();
  resize();
}
try {start();}
catch (error) {
  console.error(error);
  $('boot').textContent='Kunde inte starta 3D-vyn. Öppna i Chrome eller Edge med WebGL aktiverat.';
}
