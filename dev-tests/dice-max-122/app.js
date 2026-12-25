import {sizes,stones,faceValues} from '../../src/features/dice/max/catalog.js';

const $=id=>document.getElementById(id);
const art=import.meta.glob('./stills/t*-*.webp',{query:'?url',import:'default',eager:true});
const labels={3:'Tre utfall',4:'Tetraeder',6:'Kub',8:'Oktaeder',10:'Tio drakformade sidor',
  12:'Dodekaeder',20:'Ikosaeder',100:'Tiotal och ental'};
const names={emerald:'Smaragd',ruby:'Rubin',sapphire:'Safir'};
const params=new URLSearchParams(location.search);
let sides=sizes.includes(+params.get('die'))?+params.get('die'):12;
let stone=stones.includes(params.get('stone'))?params.get('stone'):'emerald';
let value=Number(params.get('value'));
if(!Number.isInteger(value)||value<1||value>sides)value=sides;
let viewer,version=0,live=false;
const gems=[...$('gems').querySelectorAll('button')];
const stage=$('stage'),still=$('still'),input=$('number');

for(const [i,n] of sizes.entries()){
  const b=document.createElement('button');
  b.innerHTML='<i aria-hidden="true"></i>T'+n;
  b.style.setProperty('--pos',(i*100/(sizes.length-1))+'%');
  b.onclick=()=>{
    if(sides===n)return;
    sides=n;
    value=sides;
    refresh();
    load();
  };
  $('tray').append(b);
}
function details(){
  for(const b of gems)b.setAttribute('aria-pressed',String(b.dataset.gem===stone));
  document.body.dataset.stone=stone;
  document.title='T'+sides+' · '+names[stone]+' MAX · ALEA Crusaders';
  stage.setAttribute('aria-label','T'+sides+' i '+names[stone].toLowerCase()+' visar '+(live?value:sides));
  if(!live){
    const src=art['./stills/t'+sides+'-'+stone+'.webp'];
    if(still.getAttribute('src')!==src)still.src=src;
  }
}
function refresh(){
  live=false;
  stage.classList.toggle('pair',sides===100);
  stage.classList.remove('live');
  details();
  $('die').textContent='T'+sides;
  $('shape').textContent=labels[sides];
  input.max=sides;
  [...$('tray').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(sizes[i]===sides)));
}
function display(n){
  value=n;
  input.value=n;
  if(sides===100){
    const [a,b]=faceValues(100,n);
    $('pair').textContent=String(a).padStart(2,'0')+' + '+b+' = '+n;
  }else $('pair').textContent='';
  details();
}
function fallback(error){
  if(error)console.warn('MAX · Visar stillbild',error);
  ++version;
  viewer?.dispose();
  viewer=null;
  refresh();
  $('controls').hidden=true;
  $('offline').hidden=false;
  $('status').textContent='Närbild';
}
async function load(){
  if(!viewer)return;
  const stamp=++version;
  $('controls').inert=true;
  $('status').textContent='Förbereder 3D …';
  try{
    if(!await viewer.select(sides,stone,value)||stamp!==version)return;
    viewer.paintStone(stone);
    live=true;
    stage.classList.add('live');
    $('controls').inert=false;
    $('offline').hidden=true;
    $('controls').hidden=false;
    $('status').textContent=sides===100?'Dra på respektive tärning för att vrida':
      sides===4?'Läs vid spetsen · Dra för att vrida':'Dra för att vrida';
    display(value);
  }catch(error){if(stamp===version)fallback(error)}
}
for(const button of gems)button.onclick=()=>{
  stone=button.dataset.gem;
  details();
  if(live)try{viewer.paintStone(stone)}catch(error){fallback(error)}
};
function choose(n,spin=false){
  if(!live)return;
  display(n);
  viewer.show(n,spin);
}
$('prev').onclick=()=>choose(value===1?sides:value-1);
$('next').onclick=()=>choose(value===sides?1:value+1);
$('values').onsubmit=event=>{
  event.preventDefault();
  choose(input.valueAsNumber);
};
input.onchange=()=>{
  if(input.validity.valid)choose(input.valueAsNumber);
  else input.value=value;
};
// Local sample only. Never publish an encounter event or run game logic.
$('throw').onclick=()=>choose(1+Math.floor(Math.random()*sides),true);

async function start(){
  const stamp=++version;
  refresh();
  try{
    const {makeView}=await import('./view.js');
    if(stamp!==version)return;
    const instance=await makeView(stage,display,fallback);
    if(stamp!==version){instance.dispose();return}
    viewer=instance;
    await load();
  }catch(error){if(stamp===version)fallback(error)}
}
window.addEventListener('pagehide',()=>{
  ++version;
  viewer?.dispose();
  viewer=null;
  live=false;
  stage.classList.toggle('pair',sides===100);
});
window.addEventListener('pageshow',e=>{if(e.persisted)start()});
start();
