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

// Reuse the published room and its effects. This isolated trial has no account or grants.
if(new URLSearchParams(location.search).get('medalj')==='1'){
  const [{install},{previewCollection}]=await Promise.all([
    import('../trophy-medal/install.js'),import('./collection.js')
  ]);
  const host=page.querySelector('.controls');
  const picker=document.createElement('select');
  picker.setAttribute('aria-label','Provgravyr');
  picker.style.cssText='max-width:100%;background:#211411;color:#f0d7a4;padding:7px;border:1px solid #89653e;font:inherit';
  for(const name of ['Astrid Eldhjärta','Lyra Gråväv','Evalin Hugger från Caddo']){
    picker.add(new Option(name,name));
  }
  host.prepend(picker);
  zoom.textContent='Zooma rummet';
  document.title=page.querySelector('h1').textContent='Skelettbyns hemlighet';
  page.querySelector('.kicker').textContent='ALEA CRUSADERS · TROFÉRUMMET';
  page.querySelector('footer').firstChild.textContent='Byt medalj med sidopilarna. Skelettbyns hemlighet visas i 3D med vald rollpersons namn på baksidan. Svavelvinter visas som originalbild. ';
  const trial=install({page,viewport,picker,host,lab:true,onPreview:previewCollection});
  trial.show();
}
