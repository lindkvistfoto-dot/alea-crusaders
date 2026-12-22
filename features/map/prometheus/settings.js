import {setHexLevel} from '../hex-presentation.js';
import {presets,validMode} from './quality.js';
import {cameras,cameraMode} from './pixi-camera.js';
import {measurementButton} from './measurement-ui.js';

// Reuse the host's controls in the same-origin battle frame. renderCombat
// replaces combatBody's children. Only watch that boundary, never SVG updates.
export function dockFigures(group,home,body){
  const place=()=>{
    const head=body.querySelector('.combat-board-footer-head');
    if(head&&group.parentNode!==head)head.append(group);
  };
  const observer=new MutationObserver(place);
  observer.observe(body,{childList:true});
  place();
  return ()=>{
    observer.disconnect();
    home.append(group);
  };
}

// Keep a usable in-memory setting even with browser storage disabled.
const key='alea.dev.prometheus.quality.v1';
export function figureSettings(toolbar,apply,getEngine){
  const group=document.createElement('div');
  group.className='prometheus-controls';
  toolbar.append(group);
  let mode='high3d';
  try{const saved=window.localStorage.getItem(key);if(saved)mode=validMode(saved);}catch{}
  const label=document.createElement('label'),select=document.createElement('select');
  const status=document.createElement('span'),retry=document.createElement('button');
  retry.type='button';
  retry.className='btn';
  retry.textContent='Prova 3D igen';
  retry.addEventListener('click',()=>apply(mode));
  select.id='prometheusQuality';
  select.title='3D delar en scen för synliga figurer. Realism och Film lägger till skuggor. Auto anpassar detalj och bildtakt på den här enheten. Mellan begränsar detaljnivån. Sparläge pausar vilorörelser. 2D visar kartans vanliga figurer.';
  setHexLevel(document.documentElement,presets[mode].max);
  for(const [id,p] of Object.entries(presets))select.add(new Option(p.label,id));
  select.value=mode;
  label.append('Figurer ',select);
  status.setAttribute('role','status');
  status.hidden=true;
  const camera=document.createElement('select');
  camera.id='prometheusCamera';camera.setAttribute('aria-label','Kamera');
  camera.title='Stridskamera. Karta återgår till samma zoom och utsnitt.';
  for(const [id,title] of Object.entries(cameras))camera.add(new Option(title,id));
  let chosen;
  try{chosen=window.localStorage.getItem('alea.dev.prometheus.camera');}catch{}
  function options(){
    camera.hidden=!presets[mode].pixi;
    camera.value=cameraMode(chosen,presets[mode].pixi);
  }
  options();
  camera.addEventListener('change',()=>{
    endMeasurement();
    chosen=camera.value;
    try{window.localStorage.setItem('alea.dev.prometheus.camera',chosen);}catch{}
    getEngine?.()?.redraw?.();
  });
  group.style.flexWrap='wrap';
  group.append(label,camera,status);
  function fallback(reason){
    status.hidden=!reason;
    if(reason)status.after(retry);
    else retry.remove();
    if(reason==='pixi'){
      status.textContent='3D · reservläge';
      return;
    }
    if(reason==='webgl'||reason==='webgl-slow'){
      status.textContent=reason==='webgl-slow'?'WebGL-figurer i 2D · hög belastning':'WebGL-figurer i 2D · 3D ej tillgängligt';
      return;
    }
    status.textContent=reason==='slow'?'2D · hög belastning':reason?'2D · 3D ej tillgängligt':'';
  }
  select.addEventListener('change',()=>{
    endMeasurement();
    mode=validMode(select.value);
    try{window.localStorage.setItem(key,mode);}catch{}
    setHexLevel(document.documentElement,presets[mode].max);
    options();fallback(null);
    apply(mode);
  });
  const endMeasurement=measurementButton(group,getEngine);
  let restore;
  function undock(){
    if(!restore)return;
    endMeasurement();
    restore();
    restore=null;
  }
  function dock(body){
    if(body&&!restore)restore=dockFigures(group,toolbar,body);
  }
  return {get mode(){return mode;},get camera(){return camera.value;},fallback,endMeasurement,dock,undock};
}
