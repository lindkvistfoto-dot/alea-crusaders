import {Application,Container,RendererType} from 'pixi.js';
import {View3D} from '@pixi/3d';
import {CameraPrint,profiles,selectProfile,sizePicture,columnsFor} from './profiles.js';
import {sunlight} from './light.js';
import {broadcast} from './broadcast.js';
import {meter,profileTrial} from './performance.js';
import {buildField} from './field.js';
import {addPark} from './park.js';
import {play,clock,events,createPlay,situation} from './game.js';
import {cameraRig,cameras} from './camera.js';
import {createEcho,caption} from './echo.js';

const $=id=>document.getElementById(id);
let canvas=$('field');
const echo=createEcho();
const query=new URLSearchParams(location.search);
let profile=selectProfile(query.get('profile')),grade,scoreLayer;
function profileView(name) {
  profile=selectProfile(name);
  document.querySelector('main').dataset.profile=profile;
  for(const btn of $('profiles').children) pressed(btn,btn.dataset.profile===profile);
  scoreLayer.visible=profile!=='compare';
  canvas.dataset.profile=profile;
  // A new sample must never mix costs from two profiles.
  if(!playing) stats.reset();
  last=null;
  resize();
}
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
let unavailable=false;
let t=0, playing=false, speed=1, sound=false, cc=false, angle='auto', last=null;
let panel='',notice,frame=0, app,view,field,game,sky,positionCamera,stats,updateBroadcast;
function hint(msg){
  clearTimeout(notice);
  $('hint').textContent=msg;
  $('hint').hidden=false;
  notice=setTimeout(()=>$('hint').hidden=true,2600);
}
function invalidate(){
  if(!frame && !unavailable) frame=requestAnimationFrame(draw);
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
  if(on && unavailable) return;
  if(on && (!playing || !t)) stats.reset();
  if(!on && playing) stats.show();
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
  t=Math.min(clock.end,Math.max(0,to));
  if(playing && t>0) stats.reset();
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
  document.addEventListener('fullscreenchange',()=>{showControls();resize()});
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
  for(const b of $('profiles').children){
    b.onclick=()=>{setPanel('');profileView(b.dataset.profile)};
  }
  profileView(profile);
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
      e.preventDefault();setPlaying(false);seek(t+(e.code==='ArrowRight'?1:-1)/60);
    }
    const key=e.key.toLowerCase();
    if(/^[1-8]$/.test(key)) $('cameras').children[Number(key)-1].click();
    const action={m:'audio',r:'restart',f:'full',c:'cc'}[key];
    if(key==='p' && !e.repeat) $('fps').click();
    if(action && !e.repeat) $(action).click();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlaying(false)});
}
const match={
  home:runs(play.home),away:runs(play.away),inning:play.inning,
  pitcher:play.pitcher.name,batter:play.batter.name,
};
let previousLabel,previousCue,lastCamera,finishTrial;
function graphics() {
  const {outs,occupied,count}=situation(t);
  const label=t>=clock.first?'DUBBELSPEL  ·  6–4–3':t>=clock.second?'BRÄND PÅ TVÅAN':t>=clock.hit?'BOLLEN I SPEL':'';
  if(scoreLayer.visible) updateBroadcast({
    ...match,outs,occupied,count,label,width:view.width,height:view.height,
    resolution:app.renderer.resolution,fullscreen:Boolean(document.fullscreenElement),
  });
  if(previousLabel!==label){
    $('score').textContent=[
      'Falcons '+match.away+', Bats '+match.home,'Botten av '+match.inning,
      count,outs+' brända',occupied?'Löpare på ettan':'Tomma baser',
      label || 'Pitcher '+match.pitcher+', slagman '+match.batter,
    ].join('. ');
    previousLabel=label;
  }
}
const rail=document.querySelector('.rail');
function overlay(){
  const tc=timecode(t);
  if($('time').textContent!==tc) $('time').textContent=tc;
  $('seek').value=t;
  rail.style.setProperty('--progress',100*t/clock.end+'%');
  const cue=cc && caption(t);
  if(previousCue===cue?.text) return;
  previousCue=cue?.text;
  $('caption').hidden=!cue;
  if(cue){
    $('caption').firstElementChild.textContent=cue.role;
    $('caption').lastElementChild.textContent=cue.text;
  }
}
function render(){
  game.update(t);
  field.update(t);
  lastCamera=positionCamera(angle,t);
  const {camera}=view;
  sky.position.copyFrom(camera.position);
  // A small screen-space floor keeps the ball legible in the high camera.
  const metres=game.ball.position.distanceTo(camera.position)*Math.tan(camera.fov*Math.PI/360);
  game.ball.scale.set(Math.max(1,metres*4/(view.height*.037)));
  grade.frame(view,profile,lastCamera,t,speed,game.ball,angle==='auto');
  graphics();
  app.render();
}
function draw(now){
  frame=0;
  let ended=false;
  if(playing){
    if(last!==null){
      const dt=now-last;
      t=Math.min(clock.end,t+dt*speed/1000);
      stats.sample(dt,now,t>=clock.end,lastCamera);
    }
    last=now;
    if(t>=clock.end){ended=true;setPlaying(false)}
  }
  render();
  overlay();
  echo.update(t,playing,speed);
  $('boot').hidden=true;
  if(ended) finishTrial?.();
  if(playing) invalidate();
}
function resize(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(w<1||h<1)return;
  const ratio=Math.min(devicePixelRatio||1,2);
  const before=canvas.width+'x'+canvas.height;
  app.renderer.resize(w,h,ratio);
  sizePicture(view,w,h,profile);
  if(playing || before!==canvas.width+'x'+canvas.height) stats.reset();
  else stats.show();
  invalidate();
}
async function start(backend) {
  app=new Application();
  await app.init({
    canvas, preference:[backend],width:16,height:9,autoStart:false,
    antialias:true,backgroundAlpha:1,powerPreference:'high-performance',
  });
  const {renderer}=app;
  const gpu=renderer.type===RendererType.WEBGPU;
  if(gpu && !renderer.gpu.device.features.has('indirect-first-instance')){
    throw new Error('WebGPU adapter lacks indirect-first-instance');
  }
  if(!gpu && !renderer.gl.getParameter(renderer.gl.VERSION).includes('WebGL 2')){
    throw new Error('WebGL 2 required');
  }
  grade=new CameraPrint();
  view=new View3D({passes:[grade],width:16,height:9,shadowQuality:'high',toneMapping:'none',cull:'cpu'});
  app.stage.addChild(view);
  sky=sunlight(view);
  field=buildField(view.root,clock.hit);
  addPark(view.root);
  game=createPlay(view.root);
  positionCamera=cameraRig(view,invalidate);
  // Warm up the ball and its transparent ground marker before the first
  // delivery, while the canvas is only 16 × 9. Don't advance the replay clock.
  game.update(clock.pitch+.25);
  positionCamera('home',0);
  grade.frame(view,'broadcast','home',0,1,game.ball,false);
  sky.position.copyFrom(view.camera.position);
  app.render();
  scoreLayer=new Container({eventMode:'none'});
  app.stage.addChild(scoreLayer);
  updateBroadcast=broadcast(scoreLayer);
  canvas.dataset.backend=backend;
  stats=meter(canvas,$('fps'),$('stats'),gpu?'WebGPU':'WebGL 2',new Map(cameras));
  new ResizeObserver(()=>{
    if(canvas.clientWidth!==Math.round(view.width*columnsFor(profile)) || canvas.clientHeight!==view.height) resize();
  }).observe($('picture'));
  if(gpu){
    renderer.gpu.device.lost.then(()=>{
      unavailable=true;
      setPlaying(false);
      cancelAnimationFrame(frame);
      $('boot').hidden=false;
      $('boot').textContent='Grafikanslutningen bröts. ';
      const retry=document.createElement('a');
      retry.href='?renderer=webgl&profile='+profile;
      retry.textContent='Starta om med WebGL 2';
      $('boot').append(retry);
    });
  }
  canvas.addEventListener('webglcontextlost',()=>{
    unavailable=true;
    setPlaying(false);
    cancelAnimationFrame(frame);
    frame=0;
    $('boot').hidden=false;
    $('boot').textContent='Återställer 3D-bilden …';
  });
  canvas.addEventListener('webglcontextrestored',()=>{unavailable=false;resize()});
  controls();
  if(query.get('test')==='profiles' && !document.hidden){
    finishTrial=profileTrial({
      names:profiles,canvas,backend:gpu?'WebGPU':'WebGL 2',
      play(name){profileView(name);t=0;setPlaying(true)},
      read:stats.read,
    });
  }
}
async function boot(){
  const preferred=query.get('renderer');
  if(preferred!=='webgl' && navigator.gpu){
    try {await start('webgpu');return}
    catch (error){
      console.warn('WebGPU startade inte, provar WebGL 2',error);
      cancelAnimationFrame(frame);
      frame=0;
      // Browser contexts cannot be changed in place on an existing canvas.
      const fresh=canvas.cloneNode(false);
      canvas.replaceWith(fresh);
      canvas=fresh;
      if(app.renderer) app.destroy({removeView:false},{children:true});
    }
  }
  await start('webgl');
}
boot().catch(error=>{
  cancelAnimationFrame(frame);
  console.error(error);
  $('boot').textContent='Kunde inte starta 3D-vyn. Öppna i Chrome eller Edge med WebGPU eller WebGL 2 aktiverat.';
});
