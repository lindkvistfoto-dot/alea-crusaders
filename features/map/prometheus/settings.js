import {setHexLevel} from '../hex-presentation.js';
import {presets,validMode} from './quality.js';
import {measurementButton} from './measurement-ui.js';

// The camera toolbar lives in the parent document and survives board redraws.
// Keep a usable in-memory setting even with browser storage disabled.
const key='alea.dev.prometheus.quality.v1';
export function figureSettings(toolbar,apply,getEngine){
  let mode='auto';
  try{mode=validMode(window.localStorage.getItem(key));}catch{}
  const label=document.createElement('label'),select=document.createElement('select');
  const status=document.createElement('span'),retry=document.createElement('button');
  retry.type='button';
  retry.className='btn';
  retry.textContent='Prova 3D igen';
  retry.addEventListener('click',()=>apply(mode));
  select.id='prometheusQuality';
  select.title='Auto anpassar detalj och bildtakt på den här enheten. Mellan begränsar detaljnivån. Sparläge pausar vilorörelser. 2D visar kartans vanliga figurer.';
  setHexLevel(document.documentElement,presets[mode].max);
  for(const [id,p] of Object.entries(presets))select.add(new Option(p.label,id));
  select.value=mode;
  label.append('Figurer ',select);
  status.setAttribute('role','status');
  status.hidden=true;
  toolbar.append(label,status);
  function fallback(reason){
    status.hidden=!reason;
    if(reason)status.after(retry);
    else retry.remove();
    if(reason==='webgl'||reason==='webgl-slow'){
      status.textContent=reason==='webgl-slow'?'WebGL-figurer i 2D · hög belastning':'WebGL-figurer i 2D · 3D ej tillgängligt';
      return;
    }
    status.textContent=reason==='slow'?'2D · hög belastning':reason?'2D · 3D ej tillgängligt':'';
  }
  select.addEventListener('change',()=>{
    mode=validMode(select.value);
    try{window.localStorage.setItem(key,mode);}catch{}
    setHexLevel(document.documentElement,presets[mode].max);
    fallback(null);
    apply(mode);
  });
  const endMeasurement=measurementButton(toolbar,getEngine);
  return {get mode(){return mode;},fallback,endMeasurement};
}
