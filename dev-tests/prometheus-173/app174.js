import {plan176,stepName,profileName} from './plan176.js';
import {analyze176} from './analysis176.js';
import {setup176,report176} from './ui176.js';
import {createWorld} from './world.js';
import {createPanel} from './panel.js';
import {plan174,stages174,splitPlantsPlan} from './plan174.js';
import {run174} from './run174.js';
import {analyze174} from './analysis174.js';
import {report174} from './report174.js';
import {plan175,analyze175} from './max175.js';

const query=new URLSearchParams(location.search);
const hero=query.get('plan')==='178';
const lens=hero||query.get('plan')==='177';
const lab=hero?await import('./lab178.js'):lens?await import('./lab177.js'):null;
const hybrid=query.get('plan')==='176';
const desktop=query.get('plan')==='175';
const targeted=!lens&&!hybrid&&!desktop&&query.get('test')==='split-plants';
const analyze=lens?lab.analyze:hybrid?analyze176:desktop?analyze175:analyze174;
const makePlan=lens?lab.plan:hybrid?plan176:desktop?plan175:targeted?splitPlantsPlan:plan174;
document.title=targeted?'Två WebGPU-enheter · PROMETHEUS 174 · ALEA':'REBIRTH II · PROMETHEUS 174 · ALEA';
document.querySelector('header small').textContent='ALEA / PROMETHEUS 174';
document.querySelector('h1').textContent='Rebirth II';
document.querySelector('#cover p').textContent='Åtta figurer · gång, parering och eld';
document.querySelector('.setup').innerHTML=`
  <div class="row"><h2>Vad kostar en bild?</h2><a class="labLink" href="?plan=173">Till REBIRTH 173</a></div>
  <p>En start kör hela serien i samma bystrid. Testet ändrar inga spelinställningar.</p>
  <a class="labLink" href="?plan=178">Hjältar i MAX · 178</a> &nbsp;
  <a class="labLink" href="?plan=177">Kamera 2 i MAX · 177</a> &nbsp;
  <a class="labLink" href="?plan=176">Realism + MAX · 176</a> &nbsp;
  <a class="labLink" href="?plan=175">Dator · MAX + MAX · 175</a> &nbsp;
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
if(lens)lab.setup();
else if(hybrid)setup176();
else if(desktop){
  document.body.classList.add('max175');
  document.title='MAX + MAX · PROMETHEUS 175 · ALEA';
  document.querySelector('header small').textContent='ALEA / PROMETHEUS 175';
  document.querySelector('h1').textContent='MAX + MAX';
  document.querySelector('.setup').innerHTML=`
    <div class="row"><h2>Två kameror i Skelettbyn</h2><a class="labLink" href="?plan=174">Till REBIRTH II · 174</a></div>
    <p>Båda kamerorna kör MAX på samma WebGPU-enhet. Målet är 60 bildpar per sekund.</p>
    <fieldset id="settings">
      <label>Serie<select id="duration">
        <option value="full">Hela upplösningstestet · 12 min + laddning</option>
        <option value="short">Kort funktionstest · 18 s + laddning</option>
      </select></label>
    </fieldset>
    <div class="actions">
      <button id="all" class="gold">Starta MAX + MAX</button>
      <button id="stop" disabled>Stoppa</button>
    </div>
    <p id="hint"></p>`;
  document.querySelector('#guide').innerHTML=`<small>Mätmetod</small>
    <h2>En strid, två mätningar</h2>
    <p>Vi mäter det första sammanhängande varvet på 20 sekunder separat för att upptäcka tidiga hack.</p>
    <p>Sedan mäts tre varv under 60 sekunder med samma scen. Endast den minuten prövas mot 60/60.</p>
    <p>Sista provet upprepar det första så att vi ser om prestandan förändrats under körningen.</p>`;
  document.querySelector('#cover').innerHTML=`<span>GAIA 144 · åtta figurer</span><strong>Upplösningar</strong>
    <table><thead><tr><th>Prov</th><th>Karta</th><th>Närbild</th></tr></thead>
    <tbody>${makePlan().map(({id,rasters,key})=>'<tr><th>'+(id+1)+(id&&key==='reference'?' · Kontroll':'')+'</th><td>'+
      rasters.map.join(' × ')+'</td><td>'+rasters.lens.join(' × ')+'</td></tr>').join('')}</tbody></table>`;
}else if(targeted){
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
const storage=hero?'alea.rebirth.178.heroes.v1':lens?'alea.rebirth.177.lens.v1':hybrid?'alea.rebirth.176.hybrid.v1':desktop?'alea.rebirth.175.maxPair.v1':targeted?'alea.rebirth.174.splitPlants.v1':'alea.rebirth.174.v1';
let active,data,step;
const options=()=>lens?{study:hero?'hero178':'lens177',profile:'real3d',lens:'max3d',short:ui.duration.value==='short'}:
  hybrid?{study:'hybrid176',profile:'real3d',lens:'max3d',short:ui.duration.value==='short'}:
  desktop?{study:'maxPair',profile:'max3d',lens:'max3d',short:ui.duration.value==='short'}:
  targeted?{study:'splitPlants',profile:'real3d',short:false}:
  {profile:ui.profile.value,short:ui.duration.value==='short'};
const clock=sec=>Math.floor(sec/60)+' min '+sec%60+' s';
function hint(){
  const cfg=options(),plan=makePlan(cfg);
  const duration=plan.reduce((sum,t)=>sum+t.config.seconds+(t.firstSeconds||0),0);
  ui.hint.textContent=plan.length+' prov · '+clock(duration)+' plus uppvärmning. Håll fliken synlig. '+
    (cfg.short?'Funktionstestet kan inte verifiera 60/60.':'Färdiga prov sparas tillfälligt i den här fliken när webbläsaren tillåter det.');
}
ui.settings.onchange=hint;
hint();
function show(){
  if(!data?.rows.length)return;
  ui.results.hidden=false;
  if(lens)lab.report(ui.rows,data);else if(hybrid)report176(ui.rows,data);else report174(ui.rows,data);
}
try{
  const saved=JSON.parse(sessionStorage.getItem(storage));
  if(saved?.rows?.length){
    data=analyze(saved.rows,saved.options);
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
  if(lens)ui.lensBox.classList.toggle('diagnosis177',!!test.diagnosis);
  if(hybrid||lens){
    document.querySelector('#arena .tag').textContent='01 · '+profileName(test.config.profile)+' · '+test.rasters.map.join(' × ');
    document.querySelector('#lensBox .tag').textContent='02 · '+profileName(test.config.lens)+' · '+test.rasters.lens.join(' × ')+
      (test.lensShadow?' · skuggprov':'');
  }
  const title=(test.id+1)+'/'+data.expected+' · '+(hybrid?stepName(test):desktop?'MAX + MAX':test.part)+' · '+test.title;
  step={test,title,state};
  ui.progress({elapsed:0},(state==='första varvet'?test.firstSeconds:test.config.seconds)*1000);
}
ui.progress=(r,ms)=>{
  const {test,title,state}=step;
  const first=test.firstSeconds||0,offset=state==='mäter'?first:0;
  const countdown=state==='värmer upp'?'':' · '+Math.ceil(Math.max(0,ms-r.elapsed)/1000)+' s kvar';
  ui.status.textContent=title+' · '+state+countdown;
  const fraction=(offset+Math.min(ms,r.elapsed)/1000)/(first+test.config.seconds);
  ui.progressBar.value=(test.id+fraction)/data.expected;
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
  data=analyze(rows,opts);
  ui.results.hidden=true;
  window.scrollTo(0,0);
  try{
    try{wake=await navigator.wakeLock?.request('screen');}catch{/* Optional on mobile. */}
    await (lens?lab.run:run174)({plan,signal,world,ui,onStep,onLost:()=>cancel('Avbrutet · WebGPU-enheten förlorades'),
      onRow(row){
        rows.push(row);
        ui.progressBar.value=rows.length/plan.length;
        // Outside each measurement window. Never persist pixels, models
        // or campaign identifiers, only this tab's local numeric results.
        try{sessionStorage.setItem(storage,JSON.stringify({rows,options:opts}));}catch{/* JSON export still works. */}
      }});
    ui.status.textContent=rows.some(r=>r.error)?'Serien innehåller fel · se rapporten nedan':'Körningen är klar · se rapporten nedan';
  }catch(error){
    if(!signal.aborted)ui.status.textContent='Avbrutet · '+error.message;
  }finally{
    wake?.release().catch(()=>{});
    active=null;
    busy(false);
    ui.battle.reset(false,false);
    ui.lensBox.hidden=false;
    data=analyze(rows,opts);
    show();
    if(rows.length===plan.length)ui.results.scrollIntoView({block:'start'});
  }
}
ui.all.onclick=start;
ui.save.onclick=()=>{
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const prefix=hero?'PROMETHEUS_178_HJALTAR_MAX_':lens?'PROMETHEUS_177_KAMERA_2_MAX_':hybrid?'PROMETHEUS_176_REALISM_MAX_':desktop?'PROMETHEUS_175_MAX_MAX_':'PROMETHEUS_174_'+(targeted?'split_plants_':'');
  link.download=prefix+Date.now()+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
};
