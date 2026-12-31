import {isChapelMedal} from './inscription.js';
import {wallArrows} from './navigation.js';
import './present.css';

// Only included in the DEV build. A real grant retains its own HERMES image
// and chronicle. The separate preview never inserts an unearned wall slot.
export function install({page,viewport,picker,host,wall,focus,lab=false,onPreview}) {
  if(!page||!viewport||!picker||!host)return;
  const launch=document.createElement('button');
  launch.type='button';
  launch.className='btn';
  launch.id='trophyMedalMax';
  launch.textContent=lab?'Visa medaljen':'Prova Skelettbyn i 3D';
  host.append(launch);
  let current=null,forwarding=false;
  function close(restore=true){
    if(!current)return;
    const {trigger,lifetime}=current;
    current=null;
    lifetime.abort();
    launch.disabled=false;
    if(restore)(trigger?.isConnected ? trigger : launch).focus({preventScroll:true});
  }
  async function show(trigger=null){
    if(current)return;
    const lifetime=new AbortController();
    const {signal}=lifetime;
    current={trigger,lifetime};
    launch.disabled=true;
    const panel=document.createElement('section');
    panel.className='chapel-podium';
    panel.setAttribute('aria-label','Skelettbyns hemlighet i 3D');
    panel.tabIndex=-1;
    panel.style.cssText='position:absolute;inset:0;z-index:20;color:#fff4d8';
    panel.textContent='Lyfter fram medaljen…';
    if(trigger)trigger.style.visibility='hidden';
    viewport.append(panel);
    panel.focus({preventScroll:true});
    function story(){
      close();
      if(!trigger?.isConnected)return;
      forwarding=true;
      try{trigger.click();}finally{forwarding=false;}
    }
    const hideCheck=new MutationObserver(()=>{
      if(page.hidden||page.classList.contains('hidden')||!panel.isConnected||
         (trigger && !trigger.isConnected))close(false);
    });
    hideCheck.observe(page,{attributes:true,attributeFilter:['class','hidden'],childList:true,subtree:true});
    signal.addEventListener('abort',()=>{
      hideCheck.disconnect();
      panel.remove();
      if(trigger)trigger.style.removeProperty('visibility');
    },{once:true});
    panel.addEventListener('click',event=>event.stopPropagation());
    panel.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(event.key==='Escape'){event.preventDefault();close();}
    });
    if(!trigger&&!viewport.classList.contains('trophy-room-medals-active'))focus?.();
    function navigate(setCovered){
      const leave=()=>{if(!signal.aborted)close(false);};
      if(trigger)wallArrows(panel,wall,trigger,leave);
      else if(lab)onPreview?.({panel,signal,setCovered});
    }
    try{
      const {present}=await import('./present.js');
      if(!signal.aborted)await present({panel,picker,signal,close:()=>close(),story:trigger?story:null,trigger,navigate});
    }catch(error){
      if(signal.aborted)return;
      console.warn('ARCANE medal',error);
      if(trigger){story();return;}
      panel.replaceChildren();
      const back=document.createElement('button');
      back.type='button';
      back.textContent='Tillbaka';
      back.onclick=()=>close();
      panel.append('3D-visningen kunde inte starta. WebGL 2 krävs. ',back);
      back.focus({preventScroll:true});
    }
  }
  launch.addEventListener('click',()=>show());
  picker.addEventListener('change',()=>{if(current?.trigger)close(false);});
  wall?.addEventListener('click',event=>{
    const trigger=event.target.closest('.trophy-room-medal-trigger');
    if(forwarding||!trigger||trigger.disabled||!isChapelMedal(trigger.dataset.name))return;
    event.preventDefault();
    event.stopPropagation();
    void show(trigger);
  },true);
  wall?.addEventListener('alea:trophy-medal-display',event=>{
    const {dialog,closeForSwitch}=event.detail;
    const cushion=dialog.querySelector('.arcane-medal-display-cushion');
    cushion.querySelector('.medal-arrows')?.remove();
    // The browser queues the close event. A subsequent medal can already
    // have reopened this dialog when that earlier event arrives.
    function detach(){
      if(dialog.open)return;
      dialog.removeEventListener('close',detach);
      arrows.remove();
    }
    const arrows=wallArrows(cushion,wall,event.target,()=>{closeForSwitch();detach();});
    if(arrows)dialog.addEventListener('close',detach);
  });
  return {show,close};
}

const page=document.getElementById('trophyRoomPage');
if(page){
  const mount=install({
    page,viewport:document.getElementById('trophyRoomViewport'),
    picker:document.getElementById('trophyRoomCharacter'),
    host:page.querySelector('.trophy-room-toolbar'),wall:document.getElementById('trophyRoomMedalWall'),
    focus:()=>window.trophyRoomFocusWall?.('center')
  });
  page.querySelector('.trophy-room-toolbar')?.addEventListener('click',event=>{
    if(event.target.closest('button:not(#trophyMedalMax)'))mount?.close(false);
  },true);
}
