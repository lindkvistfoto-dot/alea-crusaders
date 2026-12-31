import {makeStage} from './stage.js';
import {recipient} from './inscription.js';
import {measurePair} from './measure.js';

const pi=Math.PI;
const format=number=>number.toLocaleString('sv-SE',{maximumFractionDigits:1,minimumFractionDigits:1});
function describe(result) {
  const view=(name,v)=>name+' '+format(v.fps)+' fps · P95 '+format(v.latency95)+' ms';
  const lines=result.cameras.map((camera,i)=>view(i?'Närbild':'Podium',camera)+' · '+camera.width+' × '+camera.height);
  if(result.baseline)lines.unshift('Rum med stilla medalj · '+format(result.baseline)+' Hz');
  lines.push(view('Bildpar',result)+' · '+result.frames+' par');
  lines.push((result.goal==null?'Funktionsprov · ':'')+result.reason);
  return lines.join('\n');
}

export async function present({panel,picker,signal,close,story,trigger,navigate}){
  panel.innerHTML=`
    <div class="chapel-views">
      <canvas class="chapel-first" tabindex="0" aria-label="Medalj. Dra för att rotera eller använd piltangenterna"></canvas>
      <canvas class="chapel-second" aria-label="Närbild"></canvas>
    </div>
    <div class="chapel-title"><small></small><strong>Skelettbyns<br>hemlighet</strong><span></span></div>
    <button class="chapel-close" type="button" aria-label="Tillbaka till tavlan">×</button>
    <div class="chapel-controls">
      <button type="button" data-do="flip">Vänd</button>
      <button type="button" data-do="spin">Pausa</button>
      <button type="button" data-do="zoom">Närbild</button>
      <button type="button" data-do="ribbon">Band</button>
      <button type="button" data-do="story">Krönika</button>
      <button type="button" data-do="probe">Mät 60/60</button>
    </div>
    <output class="chapel-output" aria-live="polite">Laddar medaljen…</output>
  `;
  const el=sel=>panel.querySelector(sel);
  const primary=el('.chapel-first'),output=el('output');
  let second=el('.chapel-second');
  const button=act=>el('[data-do="'+act+'"]');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function listen(node,type,callback){node.addEventListener(type,callback,{signal});}
  const tell=text=>{output.textContent=text;output.hidden=!text;};
  el('small').textContent=story?'Äventyrsmedalj · MAX':'DEV · Förhandsvisning';
  button('story').hidden=!story;
  if(story)listen(button('story'),'click',story);
  listen(el('.chapel-close'),'click',close);
  const label=()=>{el('.chapel-title span').textContent=recipient(picker);};
  label();
  const font=document.fonts?.load('700 124px "Trophy Cormorant"').catch(()=>[]);
  const stage=await makeStage(signal);
  if(signal.aborted){stage.destroy();return;}
  let frame=0,last=0,clock=0,turn=-.22,desired=turn,pitch=0,spin=!reduced.matches,detail=false;
  let probe=null,drag=null,visibility=true,covered=false,first,extra,disposed=false;
  const stop=()=>{cancelAnimationFrame(frame);frame=0;last=0;};
  const dispose=()=>{
    if(disposed)return;
    disposed=true;stop();probe?.abort();stage.destroy();
  };
  signal.addEventListener('abort',dispose,{once:true});
  first=stage.createView(primary);
  function active(){return !disposed&&!covered&&!document.hidden&&visibility&&panel.isConnected;}
  function request(){if(!frame&&!probe&&active()) frame=requestAnimationFrame(tick);}
  function tick(now){
    frame=0;
    if(!active()||probe)return;
    const dt=last?Math.min(.068,(now-last)/1000):0;
    last=now;
    if(spin||!reduced.matches)clock+=dt;
    if(spin)desired+=dt*.448;
    turn+=(desired-turn)*(reduced.matches||drag?1:1-Math.exp(-dt*11));
    first.draw(clock,turn,pitch,detail,spin&&!reduced.matches);
    if(spin||Math.abs(turn-desired)>.001)request();
  }
  function rotation(value){
    spin=value;
    button('spin').textContent=spin?'Pausa':'Rotera';
    if(!frame)last=0;
    request();
  }
  function updateName(){
    if(disposed)return;
    label();
    stage.updateName(recipient(picker),true);
    request();
  }
  function move(delta,tilt){
    rotation(false);
    desired=turn+=delta;
    pitch=Math.max(-.62,Math.min(.62,pitch+tilt));
    request();
  }
  function lost(){
    if(disposed)return;
    resize.disconnect();onScreen.disconnect();
    dispose();
    panel.classList.remove('chapel-testing');
    panel.classList.add('chapel-failed');
    tell('Grafiken avbröts. Stäng och öppna medaljen igen.');
  }
  listen(primary,'webglcontextlost',lost);
  listen(document,'visibilitychange',()=>{if(document.hidden)stop();else request();});
  listen(reduced,'change',()=>{rotation(!reduced.matches);probe?.abort();});
  listen(picker,'change',()=>{if(!story){probe?.abort();updateName();}});
  listen(primary,'pointerdown',e=>{
    if(probe||drag)return;
    primary.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    rotation(false);desired=turn;
  });
  listen(primary,'pointermove',e=>{
    if(e.pointerId!==drag?.id)return;
    const factor=4/Math.max(150,Math.min(primary.clientWidth,primary.clientHeight));
    move((e.clientX-drag.x)*factor,(e.clientY-drag.y)*factor*.6);
    drag.x=e.clientX;drag.y=e.clientY;
  });
  listen(primary,'lostpointercapture',()=>{drag=null;});
  listen(primary,'keydown',e=>{
    if(!probe&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault();
      move(({ArrowLeft:-.22,ArrowRight:.22})[e.key]||0,({ArrowUp:-.12,ArrowDown:.12})[e.key]||0);
    }
  });
  listen(button('spin'),'click',()=>rotation(!spin));
  listen(button('flip'),'click',()=>{
    rotation(false);pitch=0;
    desired=(Math.round(turn/pi)+1)*pi;
    request();
  });
  function frameDetail(mode){
    detail=detail===mode?false:mode;
    panel.classList.toggle('chapel-detail',Boolean(detail));
    button('zoom').textContent=detail===true?'Podium':'Närbild';
    button('ribbon').textContent=detail==='ribbon'?'Podium':'Band';
    request();
  }
  listen(button('zoom'),'click',()=>frameDetail(true));
  listen(button('ribbon'),'click',()=>frameDetail('ribbon'));
  const resize=new ResizeObserver(()=>{
    if(disposed)return;
    if(first.resize()||extra?.resize())probe?.abort();
    request();
  });
  resize.observe(primary);
  const onScreen=new IntersectionObserver(([entry])=>{
    visibility=entry.isIntersecting;
    if(!visibility){stop();probe?.abort();}
    else request();
  });
  onScreen.observe(panel);
  signal.addEventListener('abort',()=>{resize.disconnect();onScreen.disconnect();},{once:true});
  async function benchmark(){
    if(disposed)return;
    if(probe){probe.abort();return;}
    stop();
    probe=new AbortController();
    panel.classList.add('chapel-testing');
    button('probe').textContent='Avbryt';
    const views=[first];
    try{
      tell('Mäter webbläsarens bildtakt med stilla medalj…');
      first.resize();
      extra=stage.createView(second);
      views.push(extra);
      first.draw(clock,turn,pitch,false,false);
      extra.draw(clock,turn+pi,pitch,true,false);
      const result=await measurePair({
        calibrate:true,
        contexts:views.map(v=>v.gl),signal:probe.signal,
        draw:(i,seconds)=>views[i].draw(seconds,seconds*pi/6+(i?pi:0),.035,i===1,true),
        onProgress:(done,total)=>tell('Podium + närbild · '+done+' / '+total+' bildpar')
      });
      tell(describe(result));
    }catch(error){
      if(!disposed)tell(probe.signal.aborted?'Mätningen avbröts.':error.message);
    }finally{
      extra?.destroy();extra=null;
      probe=null;
      if(!disposed){
        // The previous renderer explicitly lost its context on teardown.
        // A new canvas is needed for the next measurement.
        const fresh=second.cloneNode(false);
        second.replaceWith(fresh);
        second=fresh;
        panel.classList.remove('chapel-testing');
        button('probe').textContent='Mät 60/60';
        first.resize();
        request();
      }
    }
  }
  listen(button('probe'),'click',benchmark);
  for(const node of panel.querySelectorAll('.chapel-controls button'))node.disabled=false;
  await font;
  if(disposed)return;
  updateName();
  rotation(spin);
  tell('');
  panel.classList.add('chapel-ready');
  navigate?.(value=>{
    covered=value;
    if(covered)stop();
    else request();
  });
  if(!reduced.matches){
    const from=trigger?.getBoundingClientRect(),to=primary.getBoundingClientRect();
    const dx=from?from.left+from.width/2-to.left-to.width/2:0;
    const dy=from?from.top+from.height/2-to.top-to.height/2:-to.height*.1;
    primary.animate([
      {opacity:0,transform:'translate('+dx+'px,'+dy+'px) scale(.18)'},
      {opacity:1,transform:'translate(0,0) scale(1)'}
    ],{duration:790,easing:'cubic-bezier(.16,.76,.26,1)'});
  }
}
