import {models,soloList,singleModel} from './solo.js';
import {prometheus} from '../../features/map/prometheus/controller.js';
import {encounter,mount,radius,size,yawAt,label,passes,trialRoom} from './trial.js';

import {orbitSeries,mobileSeries,diagnostics,variantName,verdict,cameraStats,describeStats,compareReference,compactReport} from './benchmark.js';

const $=id=>document.getElementById(id);
const root=$('combatBody'),viewer=$('combatArtViewer'),map=root.querySelector('svg');
const progress=root.querySelector('progress'),status=$('status'),form=$('config');
const format=(v,suffix='',digits=1)=>Number.isFinite(v)?v.toLocaleString('sv-SE',{maximumFractionDigits:digits})+suffix:'–';
const gaia={width:size,height:size};
const standard=encounter(),phone=encounter(true);
let trial=standard;
let active,session,results=[];
for(const [id,name] of Object.entries(models))$('model').add(new Option(name,id));
const describeLevels=({terrain,quality,lens,model,pitch,variant})=>
  (variant?variantName(variant)+' · ':'')+(pitch?pitch+'° · ':'')+(models[model]||'Terräng '+label(terrain))+' · Kamera 1 '+label(quality)+' · Kamera 2 '+label(lens);
function selection(){
  if($('plan').value==='solo')return soloList($('model').value);
  if($('plan').value==='mobile')return mobileSeries();
  if($('plan').value==='orbit')return orbitSeries();
  if($('plan').value==='diagnose')return diagnostics({terrain:$('terrain').value,quality:$('quality').value,lens:$('lens').value});
  return passes($('plan').value,{terrain:$('terrain').value,quality:$('quality').value,lens:$('lens').value});
}
function controls(){
  $('resume').hidden=true;
  const plan=$('plan').value;
  const solo=plan==='solo',mobile=plan==='mobile';
  trial=mobile?phone:standard;
  $('which').style.display=solo?'grid':'none';
  $('zoom').disabled=solo||mobile;
  if(mobile)$('zoom').value='2';
  $('zoom').parentElement.style.display=solo?'none':'grid';
  if(!solo&&$('terrain').value==='none')$('terrain').value='2d';
  $('pitch').disabled=plan==='orbit'||mobile;
  if(mobile)$('pitch').value='80°';
  if(plan==='orbit')$('pitch').value='35°';
  $('terrain').querySelector('[value="2d"]').disabled=plan==='diagnose';
  if(plan==='diagnose'&&$('terrain').value==='2d')$('terrain').value='3d';
  for(const key of ['quality','lens']){
    $(key).querySelector('[value="base3d"]').disabled=plan==='diagnose';
    if(plan==='diagnose'&&$(key).value==='base3d')$(key).value='real3d';
  }
  const fixed=mobile||plan==='orbit'||solo||plan==='flat'||plan==='cross'||plan==='all';
  for(const key of ['terrain','quality','lens'])$(key).disabled=fixed;
  $('lens').querySelector('[value=off]').disabled=plan==='pair';
  if(plan==='pair'&&$('lens').value==='off')$('lens').value='real3d';
  const list=selection();
  if(fixed)for(const key of ['terrain','quality','lens'])$(key).value=list[0][key];
  $('planNote').textContent={
    mobile:'Tre hjältar och tre skelettvakter i kartvyn. 200 % zoom, samma terräng och MAX i alla tre varv. Först 154, sedan 155 och sist 154 igen för att visa om prestandan ändras under provet. Kamera 2 är av. För godkänt krävs även att mobilens figurkontroll täcker alla sex i varje prov.',
    orbit:'Samma by vid 35°, 60° och 80°. För varje vinkel mäts kartan ensam och med närbild i 3D respektive MAX.',
    diagnose:'Välj 3D eller MAX. Jämför samma scen med en del i taget avstängd. Sista varvet upprepar referensen.',
    solo:'En ensam modell utan karta. Varje huvudvy körs först ensam, sedan med samma modell i närbild i 3D och MAX.',
    flat:'Platt hexkarta utan 3D-terräng i någon vy. Båda kamerorna växlar mellan 3D och MAX.',
    single:'Välj nivå för varje del. Kamera 2 kan stängas av.',
    pair:'Första varvet körs utan närbild. Andra varvet använder ditt val.',
    cross:'Jämför med 3D i alla tre delar. En del åt gången byts till BAS eller MAX.',
    all:'Alla nivåer kombineras automatiskt. Varje kombination körs en gång.'
  }[plan];
  $('current').textContent=(fixed?'Start · ':'')+describeLevels(list[0]);
  $('start').textContent='Starta '+list.length+' varv · '+list.length*Number($('length').value)+' s';
  progress.max=list.length;progress.value=0;
}
const requested=new URLSearchParams(location.search).get('plan');
if(requested==='155'){
  $('plan').value='mobile';
}else if(requested==='154'){
  $('plan').value='orbit';$('zoom').value='1';
}
form.addEventListener('change',()=>{if(!active){controls();preview();}});
controls();
function preview(){
  const solo=$('plan').value==='solo';
  root.classList.toggle('solo',solo);
  if(solo){
    map.replaceChildren();
    $('angle').textContent='Startvy · '+$('pitch').value;
    return;
  }
  const zoom=Number($('zoom').value);
  mount(map,trial,1);
  if(zoom>1){
    const box=document.createElementNS(map.namespaceURI,'rect'),span=size/zoom;
    box.setAttribute('class','area');
    for(const [key,value] of Object.entries({width:span,height:span,x:trial.actors[0].x-span/2,y:trial.actors[0].y-span/2}))
      box.setAttribute(key,value);
    map.append(box);
  }
  $('angle').textContent='Startvy · '+$('pitch').value+' · '+Math.round(zoom*100)+' %';
}
preview();


function describe(result){
  const {report,baseline,pulses,assessment,index}=result;
  const title='Varv '+index+' · '+describeLevels(result);
  const main=report.scene[0],aux=report.camera2;
  const row=document.querySelector('tbody').insertRow();
  const badge={'Inom testgränserna':'60 ✓','Inom BAS-målet':'BAS ✓','Utanför testgränserna':'Under mål'}[assessment]||'Kontrollera';
  for(const value of [index,result.pitch+'°',variantName(result.variant)||models[result.model]||label(result.terrain),label(result.quality),label(result.lens),format(main?.fps),
    format(main?.interval?.p95,' ms'),format(main?.gpu?.median,'',2),format(main?.interval?.max,' ms'),
    format(main?.over50),format(aux?.motion?.fps),format(result.k1?.gpuMargin,'',2),format(result.k2?.gpuMargin,'',2),badge])row.insertCell().textContent=value;
  row.lastElementChild.title=assessment;
  for(const [index,stats] of [[11,result.k1],[12,result.k2]]){
    if(stats){
      row.cells[index].title=stats.gpuMarginLabel;
      row.cells[index].dataset.margin=stats.gpuMarginLabel;
    }
  }
  row.dataset.result=badge.endsWith('✓')?'pass':badge==='Under mål'?'slow':'invalid';
  const panel=document.createElement('details'),head=document.createElement('summary');
  head.textContent=title+' · '+assessment;
  panel.append(head);
  const note=parts=>{
    const line=document.createElement('p');
    line.textContent=parts.join(' · ');
    panel.append(line);
  };
  const diff=compareReference(result,results[0]);
  if(diff)note([diff]);
  note([describeStats('K1',result.k1)]);
  if(result.k2)note([describeStats('K2',result.k2)]);
  if(main)note([main.backend,main.width+' × '+main.height+' px','CPU, median '+format(main.cpu?.median,' ms',2),
    'i snitt '+format((main.totalCulledTriangles||0)/main.frames,'',0)+' överhoppade figurtrianglar per bild i huvudvyn']);
  if(main?.sunSize)note(['Solskugga '+main.sunSize+' × '+main.sunSize+' px']);
  if(main?.board151)note(['Kamera 1 använder MAX optimerad']);
  if(main?.shadowSkippedFrames)note(['Solskuggor utanför bild i '+main.shadowSkippedFrames+' av '+main.frames+' bilder',
    'i snitt '+format(main.totalCulledShadowTriangles/main.frames,'',0)+' överhoppade skuggtrianglar per bild']);
  if(aux)note(['Kamera 2, GPU-median '+format(aux.gpu?.median,' ms',2),'P95 bildintervall '+format(aux.motion?.interval?.p95,' ms'),
    'Längsta intervall i rörelse '+format(aux.motion?.longest,' ms'),format(aux.motion?.over50)+' över 50 ms']);
  const ms=v=>format(v,' ms',2);
  note(['Webbläsarens bildanrop före laddning '+format(baseline,' per sekund'),
    'Under varvet '+format(pulses,' per sekund')]);
  if(main)note([format(main.frames)+' bilder',format(main.triangles)+' figurtrianglar',
    'CPU P95 '+ms(main.cpu?.p95),'GPU P95 '+ms(main.gpu?.p95),
    'Längsta intervall '+ms(main.longest),'Kartkön upptagen vid '+format(report.events?.queue)+' ritförsök',
    'Längsta observerade kötid för kartan '+ms(report.queue?.max)]);
  if(aux)note(['Kamera 2',format(aux.frames)+' bilder',aux.width+' × '+aux.height+' px',
    'CPU P95 '+ms(aux.cpu?.p95),'GPU P95 '+ms(aux.gpu?.p95),
    'Egen kö upptagen vid '+format(aux.busy)+' ritförsök',format(aux.independent)+' bilder medan kartkön var upptagen',
    'Avstod i reservläge '+format(aux.yielded)+' gånger']);
  for(const row of aux?.profiles||[]){
    const device=row.backend==='WebGPU'?(row.paired?'Delad WebGPU-enhet med kartan':'Separat WebGPU-enhet'):row.backend;
    const details=['Kamera 2',device||'Okänd enhet',format(row.frames)+' bilder',format(row.peakTriangles)+' figurtrianglar som mest'];
    if(row.extrasAtPeak!=null)details.push('Varav '+format(row.extrasAtPeak)+' statister med '+format(row.backgroundTrianglesAtPeak)+' trianglar');
    note(details);
  }
  for(const gap of report.gaps?.peaks?.slice(0,3)||[]){
    note(['Bildintervall '+ms(gap.ms),'Längsta tid mellan bildpulser '+ms(gap.longestPulse||null),
      'Observerad kötid för kartan '+ms(gap.queueMs),'Lång uppgift på huvudtråden, överlapp '+ms(gap.mainThreadMs),
      'Kamera 2, upptagen kö '+format(gap.camera2Busy)+' gånger',format(gap.independent)+' bilder medan kartkön var upptagen',
      'Kartans ritning '+ms(gap.stages?.draw),'Kamera 2 '+ms(gap.stages?.camera2)]);
  }
  $('details').append(panel);
  $('method').hidden=session.plan!=='diagnose';
  $('results').hidden=false;
  const passed=results.filter(item=>item.assessment==='Inom testgränserna').length;
  const dual=results.filter(item=>item.dual);
  const both=dual.filter(item=>item.assessment==='Inom testgränserna');
  $('summary').textContent=results.length+' av '+session.list.length+' varv klara · '+passed+' inom gränserna för 60 bilder/s'+
    (dual.length?' · '+both.length+' av '+dual.length+' med två kameror klarade 60/60':'')+
    (session.adapter?' · '+session.adapter:'');
  $('plain').value=compactReport(session,results);
}

function stop(message){
  if(!active)return;
  const run=active;
  active=null;
  cancelAnimationFrame(run.raf);
  run.engine?.measurement.stop();
  run.engine?.stop();
  viewer.dataset.view='gallery';
  viewer.querySelector('.combat-camera-label').textContent='Kamera 2';
  form.querySelector('fieldset').disabled=false;
  $('stop').hidden=true;$('start').hidden=false;
  $('resume').hidden=!results.length||results.length===run.list.length;
  $('resume').textContent='Fortsätt från varv '+(results.length+1);
  status.textContent=message;
  $('current').textContent=results.length?'Senast · '+describeLevels(results.at(-1)):'Inga slutförda varv';
  preview();
  if(results.length===run.list.length)$('results').scrollIntoView({block:'start',behavior:'instant'});
}
async function finishPass(run){
  const report=await run.engine.measurement.finish();
  if(active!==run)return;
  const result={...run.pass,index:run.index+1,dual:run.dual,max:run.max,scenery:run.s.scenery,
    zoom:run.zoom,pitch:run.s.pitch,duration:run.duration,dpr:run.dpr,report,queue:run.queue,
    paired:!!report.camera2?.profiles.some(p=>p.paired),baseline:run.baseline,
    pulses:run.pulses*1000/(run.last-run.began)};
  result.k1=cameraStats(report.scene[0]);
  result.k2=cameraStats(report.camera2,true);
  result.assessment=verdict(report,{...result,actors:run.solo?1:trial.actors.length});
  results.push(result);
  describe(result);
  progress.value=++run.index;
  if(run.index===run.list.length)return stop('Klart · se jämförelsen under kartan');
  warm(run);
}
function warm(run){
  const next=run.list[run.index],s=run.s;
  const changeBoard=!!next.variant||run.pass?.quality!==next.quality||run.pass?.model!==next.model;
  run.pass=next;run.dual=next.lens!=='off';run.max=next.lens==='max3d';
  run.flat=run.solo||next.terrain==='2d';
  if(run.flat)delete root.gaia;
  else root.gaia=gaia;
  map.classList.toggle('flat-board',run.flat);
  s.pitch=next.pitch??parseInt($('pitch').value,10);
  run.diagnostic=next.variant?.startsWith('no')?next.variant:undefined;
  run.prefix='Varv '+(run.index+1)+'/'+run.list.length+' · ';
  $('current').textContent=describeLevels(next);
  viewer.dataset.view=run.dual?'camera':'gallery';
  viewer.querySelector('.combat-camera-label').textContent=run.dual?'Kamera 2':'Kamera 2 av';
  if(run.dual)viewer.scrollIntoView({block:'nearest',behavior:'instant'});
  viewer.dataset.cameraMax=String(run.max);
  s.camera2Mode=next.lens;
  s.scenery=run.flat?null:{terrain:next.terrain,objects:next.terrain};
  if(session.plan==='orbit')$('pitch').value=s.pitch+'°';
  if(['solo','flat','cross','all','orbit'].includes(session.plan)){
    for(const key of ['terrain','quality','lens'])$(key).value=next[key];
  }
  s.yaw=0;
  if(changeBoard){
    run.scene=null;
    run.engine?.stop();
    if(run.solo){
      run.engine=singleModel(run,map,()=>{if(active===run)stop('WebGPU avbröts · '+models[next.model]);});
    }else{
    mount(map,trial,run.zoom);
    run.engine=prometheus({mode:next.quality,view:()=>active===run?s:null,kitsFor:()=>()=>'right-dual',
      onFallback:reason=>{
        if(reason&&active===run)stop('Avbrutet · 3D-vyn kunde inte fortsätta. Kontrollera grafikstödet.');
      }});
    }
  }
  run.began=run.ready=run.endFrame=null;run.pulses=0;
  run.wait=performance.now();
  status.textContent=run.prefix+'Laddar scenen…';
  run.engine.redraw?.();
  if(active===run)run.raf=requestAnimationFrame(tick);
}
function tick(now){
  const run=active;
  if(!run)return;
  const {s,engine,dual,duration}=run;
  if(document.hidden)return stop('Avbrutet · fliken doldes');
  if(devicePixelRatio!==run.dpr||map.clientWidth!==run.width||map.clientHeight!==run.height)
    return stop('Avbrutet · kartans storlek ändrades');
  if(run.solo){
    s.yaw=run.began==null?0:yawAt(now-run.began,duration);
    try{engine.render(now);}catch(error){console.error(error);return stop('Modellfel · '+models[run.pass.model]);}
  }
  const scene=engine.stats().scene;
  const ready=scene?.actors===(run.solo?1:trial.actors.length)&&map.hasAttribute('data-gaia-paved')!==run.flat&&
    (!dual||!!viewer.querySelector('.combat-camera-feed canvas'));
  if(dual&&viewer.dataset.cameraMax!==String(run.max))return stop('Avbrutet · Kamera 2 bytte grafikprofil');
  if(run.began==null){
    if(now-run.wait>120000)return stop('Inläsningen tog för lång tid. Prova att starta om.');
    if(!ready||run.scene?.preparing)run.ready=null;
    else if(run.ready==null){
      run.ready=now;
      run.warmFrame=scene.frames;
      status.textContent=run.prefix+'Värmer upp · '+scene.backend+' · '+scene.actors+(run.solo?' modell':' figurer');
    }else if(now-run.ready>=2000&&scene.frames>=run.warmFrame+3){
      run.began=now;
      run.lastUI=-Infinity;
      status.textContent=run.prefix+'Mäter rotationen';
      engine.measurement.start();
    }
  }else if(!ready)return stop('Avbrutet · en kamera eller figur försvann');
  if(run.began!=null){
    if(now>run.began)run.pulses++;
    run.last=now;
    const elapsed=now-run.began;
    s.yaw=yawAt(elapsed,duration);
    if(!run.solo&&!engine.cameraChanged())engine.redraw();
    if(now-run.lastUI>=250||elapsed>=duration){
      progress.value=run.index+Math.min(elapsed/duration,1);
      $('angle').textContent=Math.round(s.yaw*180/Math.PI)+'°';
      run.lastUI=now;
    }
    // Include a submitted frame at the end of the sweep even with a busy queue.
    if(elapsed>=duration){
      run.endFrame??=scene.frames;
      if(scene.frames>run.endFrame){
        finishPass(run).catch(()=>{if(active===run)stop('Kunde inte sammanställa mätningen');});
        return;
      }
    }
  }
  run.raf=requestAnimationFrame(tick);
}

function begin(resume){
  if(active)return;
  if(resume&&(session.width!==map.clientWidth||session.height!==map.clientHeight||session.dpr!==devicePixelRatio)){
    status.textContent='Återställ fönstrets storlek eller starta om serien';
    return;
  }
  if(!resume){
    results=[];
    $('plain').hidden=true;$('plain').value='';$('copied').textContent='';
    $('summary').textContent='';
    $('results').hidden=true;$('details').replaceChildren();document.querySelector('tbody').replaceChildren();
    session={plan:$('plan').value,list:selection(),width:map.clientWidth,height:map.clientHeight,dpr:devicePixelRatio};
  }
  const {list}=session;
  const solo=session.plan==='solo',flat=solo||list[0].terrain==='2d';
  if(flat)delete root.gaia;
  else root.gaia=gaia;
  map.classList.toggle('flat-board',flat);
  progress.value=results.length;
  form.querySelector('fieldset').disabled=true;
  $('resume').hidden=true;$('stop').hidden=false;$('start').hidden=true;
  if(!solo)mount(map,trial,Number($('zoom').value));
  progress.max=list.length;
  const s={root,viewer:'trial',enabled:true,motion:true,fight:trial.fight,actors:trial.actors,actions:trial.actions,
    room:()=>trialRoom(trial,run.pass.terrain),roomRadius:radius,cameraVisible:()=>true,visibleFire:()=>true,
    evalinKit:()=>({armed:true,mirror:false,key:'spear'}),timeOfDay:'morning',cameraTheme:'village',
    camera:list[0].camera??'fight',pitch:parseInt($('pitch').value,10),yaw:0};
  root.scrollIntoView({block:'start',behavior:'instant'});
  const run=active={s,list,solo,flat,index:results.length,dpr:devicePixelRatio,width:map.clientWidth,height:map.clientHeight,
    zoom:solo?null:Number($('zoom').value),duration:1000*Number($('length').value)};
  run.queue=$('queue').value;
  s.acquireRoom=async options=>{
    const diagnostic=run.diagnostic;
    const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
    // Use the ordinary GAIA queue choice except in a deliberate queue comparison.
    const auto=run.queue==='auto'&&options.profile.astridMax&&options.backend==='webgpu'&&
      !matchMedia('(pointer: coarse)').matches;
    const mobile=session.plan==='mobile';
    const profile=mobile?{...options.profile,hdrGuard:true,mobileBoard155:run.pass.variant==='mobile'}:options.profile;
    const value=await createScene({...options,profile,diagnostic,pairGPU:auto?'realism':run.queue==='shared'});
    if(mobile&&active===run&&!options.signal.aborted)run.scene=value;
    if(active===run&&value.adapterLabel)session.adapter=value.adapterLabel;
    return value;
  };
  // Measure the browser's own callback rate before either scene exists.
  // Leave the animation visible so low-power display policies also apply.
  status.textContent='Mäter webbläsarens bildtakt…';
  let first,pulses=0;
  function calibrate(now){
    if(active!==run)return;
    first??=now;
    const dt=now-first;
    if(dt>=1200){
      run.baseline=pulses*1000/dt;
      warm(run);
      return;
    }
    pulses++;
    run.raf=requestAnimationFrame(calibrate);
  }
  run.raf=requestAnimationFrame(calibrate);
}
form.addEventListener('submit',event=>{event.preventDefault();begin(false);});
$('resume').onclick=()=>begin(true);
$('stop').onclick=()=>stop('Provet avbröts');
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('Avbrutet · fliken doldes');});
window.addEventListener('pagehide',()=>stop('Avbrutet'));
$('save').onclick=()=>{
  const link=document.createElement('a');
  const data=JSON.stringify({trial:'bystrid-rotation',version:3,...session,complete:results.length===session.list.length,results},null,2);
  link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
  link.download='Bystrid-kameraprov.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};

$('copy').onclick=async()=>{
  const text=$('plain').value;
  try{
    await navigator.clipboard.writeText(text);
    $('copied').textContent='Kopierat';
  }catch{
    $('plain').hidden=false;
    $('plain').select();
    $('copied').textContent='Markera och kopiera rapporten nedan.';
  }
};
