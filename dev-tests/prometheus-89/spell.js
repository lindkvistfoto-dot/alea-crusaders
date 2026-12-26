// Isolated Kryptan fixture. No campaign, game entry point or performance score.
import './spell.css';
import {createScene} from '../../features/map/prometheus/pixi-scene.js';
import {framing,perspectiveLayer} from '../../features/map/prometheus/pixi-camera.js';
import {cameraMarkers} from '../../features/map/prometheus/pixi-markers.js';
import {magicStage} from '../../features/map/prometheus/magic-stage.js';
import {presets} from '../../features/map/prometheus/quality.js';
import {createSigil,sigilFrame} from '../../features/map/casting-sigil.js';
import {center,radius} from './trial.js';

const $=id=>document.getElementById(id);
const query=new URLSearchParams(location.search);
const mode=['max3d','film3d','high3d','base3d'].includes(query.get('mode'))?query.get('mode'):
  matchMedia('(pointer:coarse)').matches?'high3d':'max3d';
const profile=presets[mode].pixi;
const label=mode==='max3d'?'3D · Lyra MAX':presets[mode].label;
const map=$('map'),board=$('board'),status=$('status');
const main=document.querySelector('main');
document.title='Eldmagi i Kryptan · ALEA Crusaders DEV';
main.querySelector('h1').textContent='Eldmagi i Kryptan';
$('version').textContent='MA01C';
main.querySelector('.context').innerHTML='Lyra Gråväv <br>PixiJS 3D';
for(const node of main.querySelectorAll('aside, progress, #summary'))node.remove();
main.querySelector('.view').before(document.createElement('nav'));
const nav=main.querySelector('nav');
nav.id='spells';
nav.setAttribute('aria-label','Besvärjelse');
nav.innerHTML='<button data-spell="orb">Eld</button><button data-spell="spirit">Framkalla eldelementar</button><button data-spell="wall">Eldväg</button>';
main.querySelector('.workspace').insertAdjacentHTML('beforeend',
  '<div class="controls"><div class="angles" role="group" aria-label="Kamera">'+
  '<button data-camera="map">80°</button><button data-camera="near">Närbild</button>'+
  '<button data-camera="fight">43°</button><button data-camera="profile">Profil</button></div><button id="play">Pausa</button></div>');
main.querySelector('footer').textContent='Lyra förbereder magi mot två skelettvakter. Pausa och byt besvärjelse för att jämföra samma ögonblick. Provet läser eller ändrar inga kampanjdata.';
status.textContent='Laddar Kryptan…';
$('engine').textContent=label;
main.hidden=false;

const art=new Image();
art.src=import.meta.env.DEV?'../party-panel/scene/kryptan.webp':'../../preview/party-panel/scene/kryptan.webp';
$('floor').setAttribute('href',art.src);
function make(tag,parent,attrs){
  const node=document.createElementNS(map.namespaceURI,tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  parent.append(node);
  return node;
}
function token(id,q,row,angle){
  const x=center[0]+radius*Math.sqrt(3)*(q+row/2),y=center[1]+radius*row;
  const hero=id==='lyra',color=hero?'#93dbb8':'#ef927a';
  const group=make('g',$('figures'),{class:'combat-token-group '+(hero?'hero':'foe'),'data-token-id':id});
  const points=Array.from({length:6},(_,i)=>[x+radius*.94*Math.sin(i*Math.PI/3),y+radius*.94*Math.cos(i*Math.PI/3)]).join(' ');
  make('polygon',group,{points,fill:color,'fill-opacity':.09,stroke:color,'stroke-width':.52});
  const visual=make('g',group,{'data-icarus':'ground','data-size':radius,'data-x':x,'data-y':y});
  const bar=make('g',group,{class:'combat-indicator-status'});
  make('rect',bar,{class:'combat-indicator-bar-track',x:-17,y:0,width:34,height:5,rx:2.5});
  make('rect',bar,{class:'combat-indicator-bar-fill',x:-16,y:1,width:32,height:3,rx:1.5});
  return {id,x,y,r:radius,visual,model:hero?'lyra':'guard',angle,kit:'right-dual',life:{time:0}};
}
const lyra=token('lyra',0,0,0);
const guards=[token('guard',1,0,-Math.PI/2),token('watch',-1,0,Math.PI/2)];
const origin='translate('+lyra.x+' '+lyra.y+') scale('+(radius/50)+')';
const sigil=createSigil(lyra.visual,make('g',lyra.visual,{transform:origin}),origin,make);
Object.assign(lyra.visual.dataset,{preparing:'1',castingId:'cast',castingReady:'0',sigilStart:'0'});
const names={orb:'ELD (F)',spirit:'FRAMMANA/SKICKA BORT ELEMENTAR – ELD (F)',wall:'ELDVÄG (F)'};
const action={id:'cast',combat_id:'trial',combatant_id:'lyra',slot_key:'primary',action_type:'spell',
  player_visible:true,status:'planned',round_number:1,source_data:{action_key:'spell_cast',casting_spell:true,
    spell_prepared:true,ready_round:2}};
const state={root:main,motion:true,enabled:true,viewer:'trial',fight:{campaign_id:'local',id:'trial',active_actor_id:'lyra',round_number:1},
  actors:[{id:'lyra',q:0,r:0,current_kp:9,source_type:'character',side:'heroes',status:'active',
    visible_to_players:true,name_snapshot:'Lyra Gråväv'}],actions:[action]};
const stage=magicStage({view:()=>state,mode});
let camera='map',paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
let age=930,last,dirty=true,spell=query.get('spell'),run;
function select(selector,attr,value){
  for(const button of main.querySelectorAll(selector))button.setAttribute('aria-pressed',String(button.dataset[attr]===value));
}
function choose(kind){
  spell=kind;
  action.source_data.spell_name=names[kind];
  stage.sync(true);
  select('[data-spell]','spell',kind);
  dirty=true;
}
for(const button of nav.children)button.onclick=()=>{
  choose(button.dataset.spell);
  const url=new URL(location.href);
  url.searchParams.set('spell',spell);
  history.replaceState(null,'',url);
};
function lens(){
  if(!board.clientWidth||!board.clientHeight)return;
  for(const p of guards)p.visual.parentNode.style.display=camera==='profile'?'none':'';
  const close=camera==='near',fight=camera==='fight';
  const span=close?2.08:fight?3.5:3.05;
  const h=radius*Math.max(span,(close?2.2:fight?6.25:5.4)*board.clientHeight/board.clientWidth);
  const w=h*board.clientWidth/board.clientHeight;
  const x=center[0],y=center[1]+(close?.08:fight?-.08:0)*radius;
  map.setAttribute('viewBox',[x-w/2,y-h/2,w,h].join(' '));
  select('[data-camera]','camera',camera);
  dirty=true;
}
for(const button of main.querySelectorAll('[data-camera]'))button.onclick=()=>{camera=button.dataset.camera;lens();};
function play(){last=null;$('play').textContent=paused?'Spela':'Pausa';}
$('play').onclick=()=>{paused=!paused;play();};
function stop(){
  if(!run)return;
  const old=run;run=null;
  old.abort.abort();
  cancelAnimationFrame(old.raf);
  old.markers.clear();
  old.layer?.remove();
  old.scene?.destroy();
}
function frame(owner,now){
  if(owner!==run)return;
  try{
    owner.raf=requestAnimationFrame(t=>frame(owner,t));
    if(document.hidden||!board.clientWidth||!board.clientHeight)return;
    const {scene,layer,markers}=owner;
    // The summon loads independently, including while the clock is paused.
    if(paused&&!dirty&&(spell!=='spirit'||now-owner.shown<500))return;
    if(!scene.canDraw())return;
    if(last&&!paused)age+=Math.min(100,now-last);
    const [mage]=stage.idleActors(state,age);
    const items=[{...lyra,...mage},...guards];
    for(const p of guards)p.life.time=age*.001;
    const mode=camera==='profile'?'portrait':camera==='fight'?'fight':'map';
    const rect=framing(map,items,profile,mode,'lyra','guard',0,{scale:1,fullBody:true});
    if(!rect)return;
    // Keep the full-body portrait lens and point it at Lyra from due east.
    if(mode==='portrait'){rect.cam.tx=1;rect.cam.tz=0;}
    rect.timeOfDay='night';rect.cameraTheme='catacomb';
    const ready=scene.draw(items,rect);
    if(ready?.length!==items.length)return;
    last=owner.shown=now;
    dirty=false;
    stage.share(mage.owner,true);
    stage.painted(ready[0],rect);
    layer.place(rect.cam);
    markers.show(map,rect,ready);
    sigil(sigilFrame(age*.001,null,false));
    if(!owner.started){
      owner.started=true;
      status.textContent='Kryptan · MA01C';
      $('engine').textContent=scene.name+' · '+label;
    }
  }catch(error){owner.fail(error);}
}
async function start(backends){
  stop();
  const owner=run={abort:new AbortController(),markers:cameraMarkers()};
  const {signal}=owner.abort;
  owner.fail=error=>{
    if(owner!==run)return;
    if(error)console.warn(error);
    stop();
    if(backends.length>1)return start(backends.slice(1));
    status.textContent='Kunde inte visa 3D. ';
    const retry=document.createElement('a');
    retry.href='?spell='+spell+'&backend=webgl&mode=base3d';
    retry.textContent='Prova enklare grafik';
    status.append(retry);
    $('engine').textContent='';
  };
  dirty=true;last=null;
  try{
    await art.decode();
    signal.throwIfAborted();
    const scene=await createScene({profile,backend:backends[0],signal,waitForAll:true,lost:owner.fail});
    if(signal.aborted){scene.destroy();return;}
    owner.scene=scene;
    owner.layer=perspectiveLayer(map,scene.canvas);
    owner.raf=requestAnimationFrame(t=>frame(owner,t));
  }catch(error){owner.fail(error);}
}
choose(spell);play();
const resize=new ResizeObserver(lens);resize.observe(board);
lens();
window.addEventListener('pagehide',()=>{stop();stage.stop();resize.disconnect();});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
start(query.get('backend')==='webgl'?['webgl']:['webgpu','webgl']);
