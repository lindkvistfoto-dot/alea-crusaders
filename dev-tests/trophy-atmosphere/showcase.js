import {observeTrophyAtmosphere} from '../../features/trophy-room/atmosphere.js';

const page=document.getElementById('showcase'), viewport=document.getElementById('viewport');
const scene=document.getElementById('scene'), painting=document.getElementById('painting');
const fx=document.getElementById('fx'), zoom=document.getElementById('zoom'), status=document.getElementById('status');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function showStatus() {
  status.textContent=reduced.matches?'Systemets inställning för minskad rörelse är aktiv.':
    viewport.dataset.atmosphere==='static'?'PixiJS kunde inte starta här. Originalbilden visas.':'';
}
const ambient=observeTrophyAtmosphere({page,viewport,scene,ready:()=>viewport.dataset.ready==='true'});
function ready() {if(painting.naturalWidth) viewport.dataset.ready='true';}
painting.addEventListener('load',ready);ready();
new MutationObserver(showStatus).observe(viewport,{attributes:true,attributeFilter:['data-atmosphere']});
reduced.addEventListener('change',showStatus);showStatus();
fx.addEventListener('click',()=>{
  const on=fx.getAttribute('aria-pressed')!=='true';
  fx.setAttribute('aria-pressed',String(on));fx.textContent=on?'Effekter på':'Effekter av';
  ambient.setEnabled(on);
});
zoom.addEventListener('click',()=>{
  const close=zoom.getAttribute('aria-pressed')!=='true';
  zoom.setAttribute('aria-pressed',String(close));scene.toggleAttribute('data-closeup',close);
});
