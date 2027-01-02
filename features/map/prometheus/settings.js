import {setHexLevel} from '../hex-presentation.js';
import {presets,validMode} from './quality.js';
import {validSceneryTier} from './scenery-quality.js';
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
const sceneryKey='alea.dev.prometheus.scenery.v1';
export function figureSettings(toolbar,apply,getEngine){
  const group=document.createElement('div');
  group.className='prometheus-controls';
  toolbar.append(group);
  let mode='film3d',explicit=false;
  try{const saved=window.localStorage.getItem(key);if(saved){mode=validMode(saved);explicit=mode===saved;}}catch{}
  const label=document.createElement('label'),select=document.createElement('select');
  const status=document.createElement('span'),retry=document.createElement('button');
  retry.type='button';
  retry.className='btn';
  retry.textContent='Prova 3D igen';
  retry.addEventListener('click',()=>{explicit=true;apply(mode);});
  select.id='prometheusQuality';
  select.title='Realism och Film visar Lyra 131 i 3D. MAX på spelplanen anpassar hår, kläder och skuggor för översikten. Kamera 2 har ett eget MAX-val med full detalj. Auto anpassar detalj och bildtakt. Sparläge pausar vilorörelser. 2D visar kartans vanliga figurer.';
  setHexLevel(document.documentElement,presets[mode].max);
  for(const [id,p] of Object.entries(presets))select.add(new Option(id==='max3d'?'3D · MAX optimerad':p.label,id));
  select.value=mode;
  label.append('Figurer ',select);
  let savedScenery;
  try{savedScenery=JSON.parse(window.localStorage.getItem(sceneryKey));}catch{}
  // Only an explicit saved "auto" links a scenery choice to figure detail.
  const savedTier=value=>value==='auto'?'auto':validSceneryTier(value)==='auto'?'3d':value;
  let scenery=Object.freeze({
    terrain:savedTier(savedScenery?.terrain),
    objects:savedTier(savedScenery?.objects)
  });
  const detail=document.createElement('span');
  detail.className='prometheus-scenery';
  for(const [field,id,name,subject] of [
    ['terrain','prometheusTerrain','Terräng','Mark och växtlighet'],
    ['objects','prometheusObjects','Objekt','Ruiner, dörrar och inredning']
  ]){
    const row=document.createElement('label'),choice=document.createElement('select');
    choice.id=id;
    choice.title=subject+'. Förvalet är 3D i båda vyerna. Välj Följ figurer för att koppla nivån till figurerna i varje vy.';
    for(const [value,title] of [['base','Bas'],['3d','3D'],['max','MAX'],['auto','Följ figurer']])
      choice.add(new Option(title,value));
    choice.value=scenery[field];
    choice.addEventListener('change',()=>{
      const value=validSceneryTier(choice.value);
      if(value===scenery[field])return;
      endMeasurement();
      scenery=Object.freeze({...scenery,[field]:value});
      try{window.localStorage.setItem(sceneryKey,JSON.stringify(scenery));}catch{}
      const engine=getEngine?.();
      if(engine?.redraw)engine.redraw();
      else apply(mode);
    });
    row.append(name+' ',choice);
    detail.append(row);
  }
  status.setAttribute('role','status');
  status.hidden=true;
  const camera=document.createElement('select');
  camera.id='prometheusCamera';camera.setAttribute('aria-label','Kamera');
  camera.title='Stridskamera. Karta återgår till samma zoom och utsnitt.';
  const cameraOptions=Object.entries(cameras).map(([id,title])=>{
    const option=new Option(title,id);
    camera.add(option);
    return {option,id,title};
  });
  let chosen,restore,fit,pitch,angle=0,unavailable=false;
  // The toolbar moves between documents. Keep its controls and the
  // camera local to the viewer. A quality change never picks a new angle.
  const orbit=document.createElement('span');
  orbit.id='prometheusRotation';
  orbit.setAttribute('role','group');
  orbit.setAttribute('aria-label','Rotera stridskartan');
  orbit.style.cssText='align-items:center;gap:4px;flex-wrap:wrap';
  function enabled(){
    return (restore||fit)&&!unavailable&&!camera.hidden&&['map','fight','low'].includes(camera.value);
  }
  let orbitWindow;
  function spin(degrees){
    if(!enabled())return;
    angle=((degrees%360)+360)%360;
    const engine=getEngine?.();
    if(!engine?.cameraChanged?.()){
      updateOrbit();engine?.redraw?.();
      return;
    }
    // The toolbar may move between the adventure and the battle iframe.
    // Keep input exact, then publish the final angle once in its own window.
    const win=group.ownerDocument?.defaultView??window;
    if(orbitWindow===win)return;
    orbitWindow=win;
    win.requestAnimationFrame(()=>{
      if(orbitWindow!==win)return;
      orbitWindow=undefined;
      updateOrbit();
    });
  }
  function button(text,title,step){
    const b=document.createElement('button');
    b.className='btn';b.type='button';b.textContent=text;
    b.title=title;b.setAttribute('aria-label',title);
    b.style.cssText='min-width:42px;min-height:42px;font-size:20px;line-height:1';
    b.addEventListener('click',()=>spin(step?angle+step:0));
    orbit.append(b);
    return b;
  }
  button('↶','Vrid kartan 60° åt vänster',-60);
  const reset=button('0°','Återställ kartans riktning',0);
  reset.style.cssText='min-width:60px;min-height:42px;font-variant-numeric:tabular-nums';
  reset.setAttribute('aria-live','polite');
  button('↷','Vrid kartan 60° åt höger',60);
  const slider=document.createElement('input');
  slider.type='range';slider.min='0';slider.max='359';slider.step='1';
  slider.style.cssText='min-width:84px;max-width:112px;min-height:36px;accent-color:#c49b58';
  slider.setAttribute('aria-label','Kamerans riktning i grader');
  slider.addEventListener('input',()=>spin(Number(slider.value)));
  orbit.append(slider);
  const whole=document.createElement('button');
  whole.type='button';whole.className='btn';whole.textContent='Hela kartan';
  whole.title='Visa hela kartan i 80° med norr uppåt';
  whole.addEventListener('click',()=>{
    if(!fit)return;
    chosen=camera.value='map';angle=0;pitch=undefined;
    try{window.localStorage.setItem('alea.dev.prometheus.camera',chosen);}catch{}
    endMeasurement();fit();updateOrbit();getEngine?.()?.redraw?.();
  });
  const resolution=document.createElement('select');
  resolution.id='prometheusFilmResolution';
  resolution.setAttribute('aria-label','Renderingsupplösning i förhållande till skärmen');
  resolution.title='Auto följer minst skärmens upplösning. Högre val ger fler bildpunkter upp till grafikkortets gräns.';
  const autoScale=new Option('Film · Auto','0');
  resolution.add(autoScale);
  for(const [text,value] of [['Skärm · 1×','1'],['Skärm · 1,5×','1.5'],['Skärm · 2×','2'],['Skärm · 3×','3']])
    resolution.add(new Option(text,value));
  resolution.value='0';
  const custom=new Option('Egen skala…','custom');
  const factor=document.createElement('input');
  factor.type='number';factor.min='1';factor.step='any';factor.value='4';
  factor.style.width='6rem';
  factor.setAttribute('aria-label','Skala i gånger skärmens upplösning');
  factor.title='Välj en skala från 1×. Större värden kräver mer grafikminne.';
  const multiplier=document.createElement('label');
  multiplier.append('Skala ',factor,' ×');
  function resize(){
    multiplier.hidden=resolution.hidden||resolution.value!=='custom';
    endMeasurement();getEngine?.()?.redraw?.();
  }
  factor.addEventListener('change',()=>{
    if(!factor.value||!factor.validity.valid)factor.value='1';
    resize();
  });
  resolution.addEventListener('change',resize);
  function updateOrbit(){
    detail.hidden=camera.hidden||unavailable;
    orbit.style.display=enabled()?'inline-flex':'none';
    whole.hidden=!fit||camera.hidden||unavailable;
    resolution.hidden=presets[mode].pixi?.shadows!=='ultra'||unavailable;
    multiplier.hidden=resolution.hidden||resolution.value!=='custom';
    const rounded=Math.round(angle)%360;
    reset.textContent=rounded+'°';slider.value=String(rounded);
    for(const {option,id,title} of cameraOptions){
      const label=id===camera.value&&pitch!=null?'Fri · '+Math.round(pitch)+'°':title;
      if(option.textContent!==label)option.textContent=label;
    }
    slider.setAttribute('aria-valuetext',rounded+' grader');
    reset.setAttribute('aria-label','Kartans riktning är '+rounded+'°. Återställ till 0°');
  }
  try{chosen=window.localStorage.getItem('alea.dev.prometheus.camera');}catch{}
  function options(){
    const max=mode==='max3d';
    autoScale.textContent=max?'MAX · Auto':'Film · Auto';
    if(max)resolution.add(custom);
    else{
      if(resolution.value==='custom')resolution.value='0';
      if(custom.parentNode)custom.remove();
    }
    camera.hidden=!presets[mode].pixi;
    camera.value=cameraMode(chosen,presets[mode].pixi);
    updateOrbit();
  }
  options();
  camera.addEventListener('change',()=>{
    endMeasurement();
    chosen=camera.value;pitch=undefined;
    updateOrbit();
    try{window.localStorage.setItem('alea.dev.prometheus.camera',chosen);}catch{}
    getEngine?.()?.redraw?.();
  });
  group.style.flexWrap='wrap';
  group.append(label,detail,camera,whole,orbit,resolution,multiplier,status);
  function fallback(reason){
    unavailable=!!reason&&reason!=='webgl'&&reason!=='webgl-slow';
    updateOrbit();
    status.hidden=!reason;
    if(reason)status.after(retry);
    else retry.remove();
    if(reason==='software'){
      status.textContent='2D · mjukvarurendering';
      return;
    }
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
    explicit=true;mode=validMode(select.value);
    try{window.localStorage.setItem(key,mode);}catch{}
    setHexLevel(document.documentElement,presets[mode].max);
    options();fallback(null);updateTest();
    apply(mode);
  });
  const endMeasurement=measurementButton(group,getEngine);
  // The host creates this toolbar only in DEV. The benchmark has no
  // campaign session and never installs a second renderer on the board.
  const test=document.createElement('a');
  test.className='btn';test.textContent='Testa 8 figurer';
  function updateTest(){
    test.href='/dev-tests/prometheus-89/index.html'+(mode==='max3d'?'?mode=max3d':'');
  }
  updateTest();
  test.title='Öppna ett isolerat 3D-prov i en ny flik';
  test.target='_blank';test.rel='noopener noreferrer';
  const battle=document.createElement('a');
  battle.className='btn';battle.textContent='Testa Bystrid';
  battle.href='/dev-tests/bystrid-rotation/index.html';
  battle.title='Jämför samma rotation med och utan Kamera 2 i en ny flik';
  battle.target='_blank';battle.rel='noopener noreferrer';
  const rebirth=document.createElement('a');
  rebirth.className='btn';rebirth.textContent='REBIRTH 173';
  rebirth.href='/dev-tests/prometheus-173/index.html';
  rebirth.title='Öppna en fristående Bystrid och jämför kamerorna i en ny flik';
  rebirth.target='_blank';rebirth.rel='noopener noreferrer';
  const lab174=document.createElement('a');
  lab174.className='btn';lab174.textContent='REBIRTH II · 174';
  lab174.href='/dev-tests/prometheus-173/index.html?plan=174';
  lab174.title='Mät hela A–J och jämför bildkvalitet och bildflyt';
  lab174.target='_blank';lab174.rel='noopener noreferrer';
  group.append(test,battle,rebirth,lab174);
  const help=document.createElement('button');
  help.type='button';help.className='btn';help.textContent='Styrning';
  const hints=document.createElement('span');
  hints.hidden=true;hints.style.flexBasis='100%';
  hints.textContent='Med pekaren över kartan: Dra med vänster på marken eller med mushjulet för att panorera. Rulla för zoom. Högerdra i 3D för att vrida och luta. WASD panorerar, Shift ökar farten, +/− zoomar. Q/E vrider 60° eller steglöst vid långt tryck. R/F lutar. 1–5 väljer kamera, N ger norr och Home eller 0 visar hela kartan. C centrerar på markerad figur, G på gruppen och mellanslag på den som har turen. Högerklicka för ARCANE-menyn. Välj med piltangenter och Enter eller stäng med Esc. Dubbelklicka på en figur för närbild. Alt + klick väljer hexen under figuren. I strid kan du dra till en tillåten hex, bekräfta med Enter eller avbryta med Esc.';
  help.setAttribute('aria-expanded','false');
  help.onclick=()=>{hints.hidden=!hints.hidden;help.setAttribute('aria-expanded',String(!hints.hidden));};
  group.append(help,hints);
  function undock(){
    if(!restore)return;
    endMeasurement();
    restore();
    restore=null;
    updateOrbit();
  }
  function dock(body){
    if(body&&!restore)restore=dockFigures(group,toolbar,body);
    updateOrbit();
  }
  return {get explicit(){return explicit;},get mode(){return mode;},get camera(){return camera.value;},
    get scenery(){return scenery;},
    canOrbit:enabled,
    north:()=>spin(0),
    home(){if(!fit)return false;whole.click();return true;},
    preset(id){
      if(camera.hidden||unavailable||!Object.hasOwn(cameras,id))return false;
      camera.value=id;camera.dispatchEvent(new Event('change'));return true;
    },
    // Recall a GM view without changing the saved default or renderer.
    restoreCamera({camera:id,yaw,pitch:tilt}){
      if(camera.hidden||unavailable||!Object.hasOwn(cameras,id))return;
      endMeasurement();
      chosen=camera.value=id;
      angle=yaw*180/Math.PI;
      pitch=tilt;
      updateOrbit();getEngine?.()?.redraw?.();
    },
    orbit(dx,dy){
      if(!enabled())return;
      if(dy){
        const base={map:80,fight:43,low:35}[camera.value];
        pitch=Math.max(20,Math.min(90,(pitch??base)+dy));
      }
      spin(angle+dx);
    },
    get pitch(){return enabled()?pitch:undefined;},
    get yaw(){return enabled()?angle*Math.PI/180:0;},
    get filmScale(){
      if(presets[mode].pixi?.shadows!=='ultra')return 0;
      return resolution.value==='custom'?Math.max(1,Number(factor.value)||1):Number(resolution.value);
    },
    present(reset){fit=reset;updateOrbit();},
    resetRotation(){angle=0;pitch=undefined;updateOrbit();},fallback,endMeasurement,dock,undock};
}
