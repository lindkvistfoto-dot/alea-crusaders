import {createWorld} from './world.js';
import {createPanel} from './panel.js';
import {plan174,stages174,splitPlantsPlan} from './plan174.js';
import {run174} from './run174.js';
import {analyze174} from './analysis174.js';
import {report174} from './report174.js';

const targeted=new URLSearchParams(location.search).get('test')==='split-plants';
const makePlan=targeted?splitPlantsPlan:plan174;
document.title=targeted?'Två WebGPU-enheter · PROMETHEUS 174 · ALEA':'REBIRTH II · PROMETHEUS 174 · ALEA';
document.querySelector('header small').textContent='ALEA / PROMETHEUS 174';
document.querySelector('h1').textContent='Rebirth II';
document.querySelector('#cover p').textContent='Åtta figurer · gång, parering och eld';
document.querySelector('.setup').innerHTML=`
  <div class="row"><h2>Vad kostar en bild?</h2><a class="labLink" href="?plan=173">Till REBIRTH 173</a></div>
  <p>En start kör hela serien i samma bystrid. Testet ändrar inga spelinställningar.</p>
  <a class="labLink" href="?plan=174&amp;test=split-plants">Riktat prov · två WebGPU-enheter utan växtlighet</a>
  <fieldset id="settings">
    <label>Karta<select id="profile"><option value="real3d">Realism</option><option value="film3d">Film</option><option value="max3d">MAX</option></select></label>
    <label>Serie<select id="duration"><option value="full">Hela A–J</option><option value="short">Kort funktionstest</option></select></label>
  </fieldset>
  <div class="actions">
    <button id="all" class="gold">Kör 174 A–J</button>
    <button id="stop" disabled>Stoppa</button>
  </div>
  <p id="hint"></p>`;
document.querySelector('#guide').innerHTML=`<small>Protokoll / A–J</small><h2>Samma strid i varje prov</h2>
  <p>Kamera 2 använder Realism. E isolerar skuggorna i Film. F jämför bakad och rörlig skugga i Realism.</p>
  <ol class="steps174"></ol><p>Tre bildprov per vy jämförs före tidtagningen i J. En automatisk jämförelse kan missa skillnader i rörelse.</p>`;
if(targeted){
  document.querySelector('.setup').innerHTML=`
    <div class="row"><h2>Två WebGPU-enheter</h2><a class="labLink" href="?plan=174">Till hela 174</a></div>
    <p>Realism i båda kamerorna · karta 1014 × 1014 · närbild 706 × 528</p>
    <p>60 s med växtlighet, 60 s utan och 60 s med igen. Båda kamerorna har varsin WebGPU-enhet hela tiden.</p>
    <fieldset id="settings" hidden></fieldset>
    <div class="actions">
      <button id="all" class="gold">Starta växtprovet</button>
      <button id="stop" disabled>Stoppa</button>
    </div>
    <p id="hint"></p>`;
  document.querySelector('#guide').innerHTML=`<small>174 · H + C</small>
    <h2>Samma strid tre gånger</h2>
    <p>I mittenprovet döljs separata lager för gräs, undervegetation och murgröna i båda vyerna, även i skuggorna.</p>
    <p>Mark, ruiner, inbakade detaljer, fond, ljus och figurer är kvar. Inga spelinställningar ändras.</p>`;
}else for(const [part,title] of Object.entries(stages174)){
  const li=document.createElement('li');
  li.textContent=part+' · '+title;
  document.querySelector('.steps174').append(li);
}
const ui=Object.fromEntries(Array.from(document.querySelectorAll('[id]'),el=>[el.id,el]));
const world=createWorld();
ui.battle=createPanel(ui,world.actors,()=>{});
ui.settings.className='controls174';
const storage=targeted?'alea.rebirth.174.splitPlants.v1':'alea.rebirth.174.v1';
let active,data,step;
const options=()=>targeted?{study:'splitPlants',profile:'real3d',short:false}:
  {profile:ui.profile.value,short:ui.duration.value==='short'};
const clock=sec=>Math.floor(sec/60)+' min '+sec%60+' s';
function hint(){
  const cfg=options(),plan=makePlan(cfg);
  const duration=plan.reduce((sum,t)=>sum+t.config.seconds,0);
  ui.hint.textContent=plan.length+' prov · '+clock(duration)+' plus uppvärmning. Håll fliken synlig. '+
    (cfg.short?'Funktionstestet kan inte verifiera 60/60.':'Färdiga prov sparas tillfälligt i den här fliken när webbläsaren tillåter det.');
}
ui.settings.onchange=hint;
hint();
function show(){
  if(!data?.rows.length)return;
  ui.results.hidden=false;
  report174(ui.rows,data);
}
try{
  const saved=JSON.parse(sessionStorage.getItem(storage));
  if(saved?.rows?.length){
    data=analyze174(saved.rows,saved.options);
    ui.status.textContent='Senaste lokala resultat · '+data.rows.length+' av '+data.expected+' prov';
    show();
  }
}catch{data=null;}
function cancel(message){
  if(!active)return;
  ui.status.textContent=message;
  active.abort();
}
ui.stop.onclick=()=>cancel('Stoppat · färdiga prov finns kvar');
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel('Avbrutet när fliken doldes');});
window.addEventListener('pagehide',()=>cancel('Avbrutet'));
function onStep(test,state){
  const title=(test.id+1)+'/'+data.expected+' · '+test.part+' · '+test.title;
  step={test,title,state};
  ui.progress({elapsed:0},test.config.seconds*1000);
}
ui.progress=(r,ms)=>{
  const {test,title,state}=step;
  ui.status.textContent=title+' · '+(state==='mäter'?Math.ceil(Math.max(0,ms-r.elapsed)/1000)+' s kvar':state);
  ui.progressBar.value=(test.id+Math.min(1,r.elapsed/ms))/data.expected;
  for(const [el,s] of [[ui.rate1,r.map],[ui.rate2,r.lens],[ui.ratePair,r.pairs]])
    el.textContent=s?s.fps.toFixed(1).replace('.',','):'–';
};
function busy(running){
  ui.settings.disabled=ui.all.disabled=running;
  ui.stop.disabled=!running;
  ui.cover.hidden=running;
  document.body.classList.toggle('timing',running);
}
async function start(){
  if(active)return;
  if(!navigator.gpu||document.hidden){
    ui.status.textContent='Öppna provet i en synlig flik med WebGPU.';return;
  }
  const opts=options(),plan=makePlan(opts),rows=[];
  const job=active=new AbortController();
  const {signal}=job;
  let wake;
  busy(true);
  data=analyze174(rows,opts);
  ui.results.hidden=true;
  window.scrollTo(0,0);
  try{
    try{wake=await navigator.wakeLock?.request('screen');}catch{/* Optional on mobile. */}
    await run174({plan,signal,world,ui,onStep,onLost:()=>cancel('Avbrutet · WebGPU-enheten förlorades'),
      onRow(row){
        rows.push(row);
        ui.progressBar.value=rows.length/plan.length;
        // Outside each measurement window. Never persist pixels, models
        // or campaign identifiers, only this tab's local numeric results.
        try{sessionStorage.setItem(storage,JSON.stringify({rows,options:opts}));}catch{/* JSON export still works. */}
      }});
    ui.status.textContent='Körningen är klar · se rapporten nedan';
  }catch(error){
    if(!signal.aborted)ui.status.textContent='Avbrutet · '+error.message;
  }finally{
    wake?.release().catch(()=>{});
    active=null;
    busy(false);
    ui.battle.reset(false,false);
    ui.lensBox.hidden=false;
    data=analyze174(rows,opts);
    show();
    if(rows.length===plan.length)ui.results.scrollIntoView({block:'start'});
  }
}
ui.all.onclick=start;
ui.save.onclick=()=>{
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  link.download='PROMETHEUS_174_'+(targeted?'split_plants_':'')+Date.now()+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
};
