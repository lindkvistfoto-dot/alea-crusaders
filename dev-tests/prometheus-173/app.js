import {stages,plan,labels,compare,lightingChanges} from './plan.js';
import {createWorld} from './world.js';
import {openViews} from './views.js';
import {warm,measure,preview} from './runner.js';
import {createPanel} from './panel.js';
import {report} from './report.js';

const ui=Object.fromEntries(Array.from(document.querySelectorAll('[id]'),el=>[el.id,el]));
for(const [k,v] of Object.entries(stages))ui.stage.add(new Option(k+' · '+v,k));
ui.stage.value='I';
const world=createWorld();
const name=id=>world.actors.find(a=>a.id===id)?.name_snapshot;
const number=new Intl.NumberFormat('sv-SE',{maximumFractionDigits:1,minimumFractionDigits:1});
let active,controls,rows=[];
const initial=()=>({time:0,bearing:0,zoom:1,paused:false,dirty:true,plan:null,walk:null,focus:null});
function hint(){
  const stage=ui.stage.value;
  ui.hint.textContent=({
    A:'Tom rityta med WebGPU. Här mäts kostnaden före terräng och figurer.',
    B:'Terräng och objekt i 3D, utan figurer.',
    C:'Lyra, Astrid och Evalin i vila.',D:'Fyra skelettvakter och en eldsalamander ansluter.',
    E:'Gång och strid i rörelse. A–E använder grundljus utan dynamiska skuggor.',
    F:'Fem prov med full profil mellan varje förändring. Endast jämförelseproven stänger av skuggor eller eftereffekter.',
    G:'Välj en figur och tryck på marken för att planera en väg.',
    H:'Kamerorna använder samma rörelser och samma WebGPU-enhet.',
    I:'Spela fritt med figurval och vägplanering. Mätning återställer scenen och låser reglagen.',
    J:'Tre prov med samma inställningar. Bystrids kartstyrning körs före och efter REBIRTH.'
  })[stage];
  ui.lensBox.hidden=!plan(stage,ui.dual.checked)[0].dual;
}
hint();
function updateControls(patch){
  if(!controls)return;
  Object.assign(controls,patch,{dirty:true});
  ui.pause.textContent=controls.paused?'Spela':'Pausa';
  ui.go.disabled=!controls.plan;
  ui.go.textContent=controls.plan?'Gå '+(controls.plan.length-1)+' hex':'Gå';
}
function select(id){updateControls({focus:id,plan:null});}
function route(cells){
  if(!controls?.frame)return;
  updateControls({focus:controls.frame.focus,plan:cells,paused:true});
}
ui.battle=createPanel(ui,world.actors,select);
ui.pause.onclick=()=>updateControls({paused:!controls.paused,plan:null});
ui.auto.onclick=()=>updateControls(initial());
ui.plan.onclick=()=>updateControls({...initial(),paused:true,focus:controls.focus??controls.frame?.focus});
ui.go.onclick=()=>{
  const {focus:id,plan:cells,frame,time:start}=controls;
  if(cells)updateControls({walk:{id,cells,start,origin:frame.items,yaw:frame.yaw},plan:null,paused:false});
};
ui.left.onclick=()=>updateControls({bearing:controls.bearing-Math.PI/12});
ui.right.onclick=()=>updateControls({bearing:controls.bearing+Math.PI/12});
ui.plus.onclick=()=>updateControls({zoom:Math.min(2.4,controls.zoom*1.12)});
ui.minus.onclick=()=>updateControls({zoom:Math.max(.7,controls.zoom/1.12)});
ui.event=frame=>{
  const label=frame.focus?name(frame.focus)+' · '+frame.event:frame.event;
  const help=controls.plan?'Bekräfta vägen med Gå.':'Tryck på en figur och sedan en ledig hex. Planera ställer upp figurerna på nytt.';
  const value=label+(ui.stage.value>='G'?' · '+help:'');
  if(ui.choice.textContent!==value)ui.choice.textContent=value;
};
ui.progress=(result,ms)=>{
  ui.progressBar.value=Math.min(1,result.elapsed/ms);
  for(const [el,data] of [[ui.rate1,result.map],[ui.rate2,result.lens],[ui.ratePair,result.pairs]])
    el.textContent=data?number.format(data.fps):'–';
};
function busy(running,timed=false){
  ui.settings.disabled=running&&timed;
  for(const b of [ui.open,ui.measure,ui.compare,ui.all])b.disabled=running&&timed;
  ui.stop.disabled=!running;
  document.body.classList.toggle('timing',running&&timed);
}
function cancel(message){
  if(!active)return;
  ui.status.textContent=message;
  active.controller.abort();
}
ui.stop.onclick=()=>cancel('Stoppat');
ui.settings.onchange=()=>{cancel('Inställningar ändrade');hint();};
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel('Avbrutet när fliken doldes');});
window.addEventListener('pagehide',()=>cancel('Avbrutet'));

async function execute(job,config,trials,timed){
  const {controller}=job,{signal}=controller;
  const reference={};
  let views,owner;
  function release(){
    owner?.abort();
    views?.close();
    views=null;
  }
  try{
    if(!navigator.gpu)throw Error('WebGPU saknas. Öppna provet i en webbläsare med WebGPU.');
    if(timed){
      rows=[];
      ui.results.hidden=true;
      report(ui.rows,rows);
    }
    for(const [i,trial] of trials.entries()){
      signal.throwIfAborted();
      const {stage,key}=trial;
      const title=(trials.length>1?(i+1)+'/'+trials.length+' · ':'')+stage+' · '+labels[key];
      ui.status.textContent=title+' · värmer upp';
      ui.cover.hidden=true;
      if(timed&&i===0)window.scrollTo(0,0);
      ui.lensBox.hidden=!trial.dual;
      ui.battle.reset(stage>='I',!timed);
      ui.progress({elapsed:0},1);
      if(!views||stage!=='J'||key==='classic'){
        release();
        owner=new AbortController();
        const local=owner.signal;
        const lost=()=>{
          if(!local.aborted&&!signal.aborted)cancel('WebGPU-enheten förlorades. Provet avbröts.');
        };
        const abort=()=>owner.abort();
        signal.addEventListener('abort',abort,{once:true});
        try{
          views=await openViews(config,trial,world,ui,local,{lost,onSelect:select,onPlan:route});
        }finally{signal.removeEventListener('abort',abort);}
      }
      signal.throwIfAborted();
      ui.hardware.textContent=views.hardware?'WebGPU · '+(views.board.adapterLabel||'hårdvara'):
        'Mjukvarurendering · endast funktionstest';
      const ctx={config,world,ui,trial,views,signal,reference};
      const pixels=await warm(ctx,!timed);
      signal.throwIfAborted();
      if(!timed){
        ui.status.textContent=title+' · fri visning';
        controls=initial();
        ui.controls.hidden=ui.choice.hidden=false;
        ui.plan.hidden=ui.go.hidden=stage<'G';
        updateControls({});
        await preview(ctx,controls);
        return;
      }
      ui.status.textContent=title+' · mäter '+config.seconds+' s';
      const row=await measure(ctx,pixels);
      rows.push(row);
      ui.progress(row,config.seconds*1000);
      ui.results.hidden=false;
      report(ui.rows,rows);
    }
    ui.status.textContent='Klart · '+rows.length+' prov. Se mätprotokollet nedan.';
  }finally{
    release();
    controls=null;
    ui.controls.hidden=ui.choice.hidden=true;
    ui.battle.reset(false,false);
    ui.cover.hidden=false;
    hint();
  }
}

async function start(kind){
  const timed=kind!=='play';
  const config={profile:ui.profile.value,lens:ui.lensMode.value,size:ui.size.value,
    dual:ui.dual.checked,seconds:Number(ui.duration.value)};
  const stage=kind==='compare'?'J':ui.stage.value;
  const series=kind==='all'?Object.keys(stages):[stage];
  const trials=series.flatMap(k=>plan(k,config.dual));
  if(!timed)trials.splice(0,trials.length,trials.find(x=>!x.classic));
  const previous=active;
  previous?.controller.abort();
  const job=active={controller:new AbortController()};
  busy(true,timed);
  job.task=(async()=>{
    try{
      await previous?.task;
      if(job.controller.signal.aborted)return;
      if(document.hidden)throw Error('Visa fliken innan du startar.');
      await execute(job,config,trials,timed);
      if(timed&&active===job){
        busy(false);
        ui.results.scrollIntoView({block:'start'});
      }
    }catch(error){
      if(!job.controller.signal.aborted)ui.status.textContent='Avbrutet · '+error.message;
    }finally{
      if(active===job){active=null;busy(false);}
    }
  })();
  await job.task;
}

ui.open.onclick=()=>start('play');
ui.measure.onclick=()=>start('measure');
ui.all.onclick=()=>start('all');
ui.compare.onclick=()=>start('compare');
ui.save.onclick=()=>{
  const data={version:173,rows,lighting:lightingChanges(rows),comparison:compare(rows.slice(-3))};
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  link.download='PROMETHEUS_173_'+Date.now()+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
};
