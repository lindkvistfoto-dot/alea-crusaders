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
