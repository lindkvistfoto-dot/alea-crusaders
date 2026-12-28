import {prometheus} from '../../features/map/prometheus/controller.js';
import {encounter,mount,radius,size,yawAt,assess} from './trial.js';

const $=id=>document.getElementById(id);
const root=$('combatBody'),viewer=$('combatArtViewer'),map=root.querySelector('svg');
const progress=root.querySelector('progress'),status=$('status'),form=$('config');
const format=(v,suffix='',digits=1)=>Number.isFinite(v)?v.toLocaleString('sv-SE',{maximumFractionDigits:digits})+suffix:'–';
root.gaia={width:size,height:size};
const trial=encounter();
let active,results=[];
function preview(){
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
for(const id of ['zoom','pitch'])$(id).addEventListener('change',preview);

function describe({dual,max,duration,report,baseline,pulses,paired}){
  const title=!dual?'Av':max?'MAX':'Realism';
  const main=report.scene[0],aux=report.camera2;
  const row=document.querySelector('tbody').insertRow();
  for(const entry of [title,format(main?.fps),format(main?.interval?.p95,' ms'),format(main?.gpu?.median,' ms'),
    format(main?.over50),format(report.events.queue),format(aux?.motion?.fps)])row.insertCell().textContent=entry;
  const assessment=assess(report,{dual,max,actors:trial.actors.length,duration});
  const p=document.createElement('p');
  const details=[dual?'Kamera 2 i '+title:'Kamera 2 av',assessment];
  if(main){
    details.push(main.backend,main.width+' × '+main.height+' px','CPU, median '+format(main.cpu?.median,' ms',2),
      'i snitt '+format((main.totalCulledTriangles||0)/main.frames,'',0)+' överhoppade figurtrianglar per bild i huvudvyn');
  }
  if(aux)details.push('Kamera 2, GPU-median '+format(aux.gpu?.median,' ms',2));
  p.textContent=details.join(' · ');
  $('details').append(p);
  const panel=document.createElement('details'),head=document.createElement('summary');
  head.textContent='Bildtider och väntan · Kamera 2 '+title.toLowerCase();
  panel.append(head);
  const note=parts=>{
    const line=document.createElement('p');
    line.textContent=parts.join(' · ');
    panel.append(line);
  };
  const ms=v=>format(v,' ms',2);
  note(['Webbläsarens bildanrop före laddning '+format(baseline,' per sekund'),
    'Under varvet '+format(pulses,' per sekund'),...(dual?[paired?'Gemensam WebGPU-kö':'Separata kameror']:[])]);
  if(main)note([format(main.frames)+' bilder',format(main.triangles)+' figurtrianglar',
    'CPU P95 '+ms(main.cpu?.p95),'GPU P95 '+ms(main.gpu?.p95),
    'Längsta intervall '+ms(main.interval?.max),'Längsta kötid '+ms(report.queue?.max)]);
  if(aux)note(['Kamera 2',format(aux.frames)+' bilder',aux.width+' × '+aux.height+' px',
    'CPU P95 '+ms(aux.cpu?.p95),'GPU P95 '+ms(aux.gpu?.p95),
    'Upptagen '+format(aux.busy)+' gånger','Gav huvudvyn företräde '+format(aux.yielded)+' gånger']);
  for(const gap of report.gaps?.peaks?.slice(0,3)||[]){
    note(['Bildintervall '+ms(gap.ms),'Längsta väntan mellan anrop '+ms(gap.longestPulse),
      'Grafikkö '+ms(gap.queueMs),'Lång uppgift '+ms(gap.task),
      'Kartans ritning '+ms(gap.stages?.draw),'Kamera 2 '+ms(gap.stages?.camera2)]);
  }
  $('details').append(panel);
  $('results').hidden=false;
  if(dual)$('results').scrollIntoView({block:'nearest',behavior:'instant'});
}

function stop(message){
  if(!active)return;
  const run=active;
  active=null;
  cancelAnimationFrame(run.raf);
  run.engine.measurement.stop();
  run.engine.stop();
  viewer.dataset.view='gallery';
  viewer.querySelector('.combat-camera-label').textContent='Kamera 2 · Lyra Gråväv';
  form.querySelector('fieldset').disabled=false;
  $('stop').hidden=true;$('start').hidden=false;
  status.textContent=message;
  preview();
}
async function finishPass(run){
  const report=await run.engine.measurement.finish();
  if(active!==run)return;
  const result={dual:run.dual,max:run.max,quality:run.quality,zoom:run.zoom,pitch:run.s.pitch,
    duration:run.duration,dpr:run.dpr,report,paired:run.paired,baseline:run.baseline,
    pulses:run.pulses*1000/(run.last-run.began)};
  results.push(result);
  describe(result);
  if(run.dual)return stop('Klart · se jämförelsen under kartan');
  run.dual=true;
  warm(run);
}
function warm(run){
  viewer.dataset.view=run.dual?'camera':'gallery';
  if(run.dual)viewer.scrollIntoView({block:'nearest',behavior:'instant'});
  run.s.yaw=0;
  run.began=run.ready=run.endFrame=null;run.pulses=0;
  run.wait=performance.now();
  status.textContent=run.dual?'Laddar Kamera 2…':'Laddar terräng och figurer…';
  run.raf=requestAnimationFrame(tick);
}
function tick(now){
  const run=active;
  if(!run)return;
  const {s,engine,dual,duration}=run;
  if(document.hidden)return stop('Avbrutet · fliken doldes');
  if(devicePixelRatio!==run.dpr||map.clientWidth!==run.width||map.clientHeight!==run.height)
    return stop('Avbrutet · kartans storlek ändrades');
  const scene=engine.stats().scene;
  const ready=scene?.actors===trial.actors.length&&map.hasAttribute('data-gaia-paved')&&
    (!dual||!!viewer.querySelector('.combat-camera-feed canvas'));
  if(dual&&viewer.dataset.cameraMax!==String(run.max))return stop('Avbrutet · Kamera 2 bytte grafikprofil');
  if(run.began==null){
    if(now-run.wait>120000)return stop('Inläsningen tog för lång tid. Prova att starta om.');
    if(!ready)run.ready=null;
    else if(run.ready==null){
      run.ready=now;
      run.warmFrame=scene.frames;
      status.textContent='Värmer upp · '+scene.backend+' · '+scene.actors+' figurer';
    }else if(now-run.ready>=2000&&scene.frames>=run.warmFrame+3){
      run.began=now;
      run.lastUI=-Infinity;
      status.textContent=dual?'Varv 2 · Kamera 2 på':'Varv 1 · Kamera 2 av';
      engine.measurement.start();
    }
  }else if(!ready)return stop('Avbrutet · en kamera eller figur försvann');
  if(run.began!=null){
    if(now>run.began)run.pulses++;
    run.last=now;
    const elapsed=now-run.began;
    s.yaw=yawAt(elapsed,duration);
    if(!engine.cameraChanged())engine.redraw();
    if(now-run.lastUI>=250||elapsed>=duration){
      progress.value=Number(dual)+Math.min(elapsed/duration,1);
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

form.addEventListener('submit',event=>{
  event.preventDefault();
  if(active)return;
  results=[];progress.value=0;
  $('results').hidden=true;$('details').replaceChildren();document.querySelector('tbody').replaceChildren();
  form.querySelector('fieldset').disabled=true;
  $('stop').hidden=false;$('start').hidden=true;
  mount(map,trial,Number($('zoom').value));
  const max=$('lens').value==='max3d',quality=$('quality').value;
  viewer.dataset.cameraMax=String(max);
  const s={root,viewer:'trial',enabled:true,motion:true,fight:trial.fight,actors:trial.actors,actions:trial.actions,
    room:()=>trial.room,roomRadius:radius,cameraVisible:()=>true,visibleFire:()=>true,
    evalinKit:()=>({armed:true,mirror:false,key:'spear'}),timeOfDay:'morning',cameraTheme:'village',
    camera:'fight',pitch:parseInt($('pitch').value,10),yaw:0,scenery:{terrain:'auto',objects:'auto'}};
  root.scrollIntoView({block:'start',behavior:'instant'});
  const run=active={s,quality,max,dual:false,dpr:devicePixelRatio,width:map.clientWidth,height:map.clientHeight,
    zoom:Number($('zoom').value),duration:1000*Number($('length').value)};
  if($('queue').value==='shared')s.acquireRoom=async options=>{
    const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
    const scene=await createScene({...options,pairGPU:true});
    const open=scene.openCamera;
    return {...scene,openCamera:async setup=>{
      const lens=await open(setup);
      run.paired=lens.paired;
      return lens;
    }};
  };
  run.engine=prometheus({mode:quality,view:()=>active===run?s:null,kitsFor:()=>()=>'right-dual',
    onFallback:reason=>{
      if(reason&&active===run)stop('Avbrutet · 3D-vyn kunde inte fortsätta. Kontrollera grafikstödet och starta om provet.');
    }});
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
      progress.value=0;
      warm(run);
      run.engine.redraw();
      return;
    }
    progress.value=2*dt/1200;
    pulses++;
    run.raf=requestAnimationFrame(calibrate);
  }
  run.raf=requestAnimationFrame(calibrate);
});
$('stop').onclick=()=>stop('Provet avbröts');
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('Avbrutet · fliken doldes');});
window.addEventListener('pagehide',()=>stop('Avbrutet'));
$('save').onclick=()=>{
  const link=document.createElement('a');
  const data=JSON.stringify({trial:'bystrid-rotation',version:1,results},null,2);
  link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
  link.download='Bystrid-kameraprov.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
