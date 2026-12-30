import { observeTrophyAtmosphere } from './atmosphere.js';

const page=document.getElementById('trophyRoomPage');
const viewport=document.getElementById('trophyRoomViewport');
if(page && viewport) {
  function boot() {
    const scene=document.getElementById('trophyRoomScene');
    if(!scene || scene.parentElement!==viewport) return false;
    observeTrophyAtmosphere({page,viewport,scene,ready:()=>viewport.dataset.ready==='true'});
    return true;
  }
  if(!boot()) {
    // The existing classic room script owns creation of the camera scene.
    const observer=new MutationObserver(()=>{if(boot()) observer.disconnect();});
    observer.observe(viewport,{childList:true});
  }
}

// The existing entry point owns the active page and the classic fallback.
// Keep Three, the studio materials and the rig decoders off the startup path.
if (page && viewport) {
  let ticket=0, gallery=null, host=null;
  const classic=viewport.closest('.trophy-room-page');
  const retry=document.createElement('button');
  retry.type='button';
  retry.className='btn';
  retry.textContent='Öppna i 3D';
  retry.onclick=()=>window.openTrophyRoom?.();
  classic?.querySelector('.trophy-room-toolbar')?.append(retry);

  function stop(){
    ++ticket;
    gallery?.dispose();gallery=null;
    host?.remove();host=null;
    if(classic)classic.hidden=false;
    page.removeAttribute('data-gallery');
  }
  window.aleaStopTrophyGallery=stop;
  window.aleaOpenTrophyGallery=async options=>{
    stop();
    const id=ticket;
    const closed=()=>page.hidden||page.classList.contains('hidden');
    const useClassic=()=>{
      if(ticket!==id)return;
      stop();
      if(!closed())options.onClassic();
    };
    if(classic)classic.hidden=true;
    page.dataset.gallery='loading';
    host=document.createElement('div');
    host.textContent='Öppnar troférummet…';
    page.append(host);
    try {
      const {mountGallery}=await import('./sal.js');
      if(ticket!==id||closed())return;
      gallery=mountGallery(host,{...options,onClassic:useClassic});
      page.dataset.gallery='ready';
    } catch (error) {
      console.warn('Öppnar det klassiska troférummet.',error);
      useClassic();
    }
  };
  window.addEventListener('hermes-alea:image-change',()=>{void gallery?.refresh()});
  new MutationObserver(()=>{
    if(host&&(page.hidden||page.classList.contains('hidden')))stop();
  }).observe(page,{attributes:true,attributeFilter:['class','hidden']});
}
