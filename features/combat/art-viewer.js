/* ALEA COMBAT GALLERY – desktop display slot for context-selected artwork.
 * A purely local presenter: no storage writes, no spell-rule changes.
 * Future sources can call show({title,path,battleId}) with existing art resolver.
 */
(function(){
 'use strict';
 let current=null,revision=0,hydration=0;
 const frame=()=>document.getElementById('combatArtViewer');

 function html(battleId){
  if(current&&String(current.battleId)!==String(battleId||'')){current=null;++revision}
  return '<section class="combat-art-viewer" id="combatArtViewer" data-battle-id="'+String(battleId||'').replace(/[^a-zA-Z0-9_-]/g,'')+'" aria-label="Bildvisare i strid">'+
   '<div class="combat-art-viewer-head"><span class="combat-art-viewer-eyebrow">✦ ARCANE GALLERY</span>'+
   '<button class="combat-art-viewer-clear" type="button" aria-label="Rensa bildvisaren" title="Rensa bildvisaren" onclick="window.aleaCombatArtViewer?.clear()">×</button></div>'+
   '<div class="combat-art-viewer-picture">'+
    '<img class="combat-art-viewer-image" alt="" decoding="async" hidden>'+
    '<span class="combat-art-viewer-empty" role="status">Klicka på en besvärjelse, ett föremål eller en kombatants bild.</span>'+
    '<span class="combat-art-viewer-corner top-left" aria-hidden="true"></span>'+
    '<span class="combat-art-viewer-corner top-right" aria-hidden="true"></span>'+
    '<span class="combat-art-viewer-corner bottom-left" aria-hidden="true"></span>'+
    '<span class="combat-art-viewer-corner bottom-right" aria-hidden="true"></span>'+
   '</div>'+
   '<div class="combat-art-viewer-caption"><span class="combat-art-viewer-type">BILDVISARE</span>'+
   '<strong class="combat-art-viewer-title">Ingen bild vald</strong></div>'+
  '</section>';
 }
 // The live shell is replaced synchronously. Keep the actual feed, canvas,
 // selected tab and observers only if the new shell grants the same view.
 // The renderer independently rechecks every pictured actor on redraw.
 const retained=new WeakMap();
 function retain(body){
  const section=body.querySelector('#combatArtViewer');
  if(!section||!retained.has(section))return;
  const restore=retained.get(section);
  const hidden=section.closest('[hidden],[inert],.hidden')||body.prometheusMask;
  return ()=>{
   try{
    const next=body.querySelector('#combatArtViewer');
    if(!hidden&&next&&next!==section&&next.dataset.battleId===section.dataset.battleId&&
       !next.closest('[hidden],[inert],.hidden')&&!body.prometheusMask&&
       !body.querySelector('#encounter-discovery')&&restore()){
      next.replaceWith(section);
      return;
    }
   }catch{/* An unavailable scope always uses the new, empty viewer. */}
   current=null;++revision;
  };
 }
 function fallbackImage(body){
  const fallback=body.querySelector('.combat-left-column .combat-turn-portrait img');
  if(fallback){
   const image=fallback.cloneNode(false);
   image.alt=fallback.parentElement.getAttribute('aria-label')||'På tur';
   return image;
  }
  const waiting=document.createElement('span');
  waiting.textContent='Väntar på aktiv kombatant';
  return waiting;
 }
 // Only mirror the result the combat panel has already disclosed to this
 // viewer. Keep the legacy illustration confined to the action panel.
 function prepare(body){
  const section=body.querySelector('#combatArtViewer');
  if(!section||!window.aleaPrometheus||section.dataset.view)return;
  // Prepare even in a hidden or still-sizing iframe. CSS controls visibility.
  // The director skips zero-size feeds and resumes after the viewport grows.
  const picture=section.querySelector('.combat-art-viewer-picture');
  const head=section.querySelector('.combat-art-viewer-head');
  const feed=document.createElement('div');
  feed.className='combat-camera-feed';
  feed.append(fallbackImage(body));
  picture.append(feed);
  const source=body.querySelector('#combatActionPanel .combat-attack-hit-camera');
  const hit=source?.closest('[data-camera-victim]')?.dataset;
  if(hit?.cameraVictim&&hit.cameraZone){
   section.dataset.victim=hit.cameraVictim;
   section.dataset.zone=hit.cameraZone;
   const pending=document.createElement('span');
   pending.className='combat-camera-no-model';
   pending.textContent='Väntar på synlig 3D-figur';
   feed.append(pending);
  }
  const label=document.createElement('strong');
  label.className='combat-camera-label';
  section.append(label);
  const zone=source?.querySelector('.combat-hit-location-label')?.textContent||
    source?.querySelector('[aria-label]')?.getAttribute('aria-label')||'Träffområde';
  const tabs=document.createElement('div');
  tabs.className='combat-camera-tabs';
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','Visning i strid');
  head.prepend(tabs);
  const quality=window.aleaPrometheus.cameraQuality;
  if(quality){
   const toggle=document.createElement('button');
   toggle.type='button';
   toggle.className='combat-camera-quality';
   toggle.textContent='MAX';
   toggle.setAttribute('aria-label','MAX i Kamera 2');
   const status=document.createElement('span');
   status.className='combat-camera-status';
   status.setAttribute('role','status');
   function apply(max,failed=false){
    quality.max=max;quality.failed=failed;
    toggle.disabled=quality.enabled===false;
    section.dataset.cameraMax=String(max);
    toggle.setAttribute('aria-pressed',String(max&&!toggle.disabled));
    toggle.title=toggle.disabled?'Aktivera 3D och rörelse på kartan för att använda Kamera 2.':
     max?'Kamera 2 kör MAX. Växla till Realism.':
     'Kamera 2 kör Realism. Växla till MAX med högre detalj och större behov av grafikminne.';
    status.textContent=toggle.disabled?'Aktivera 3D och rörelse för Kamera 2.':
     failed?'MAX kunde inte laddas. Visar Realism.':'';
   }
   toggle.onclick=()=>apply(!quality.max);
   section.cameraMaxFailed=()=>apply(false,true);
   section.cameraWaiting=waiting=>{
    if(quality.failed||toggle.disabled)return;
    const message='Väntar på synlig figur';
    if(waiting&&status.textContent!==message)status.textContent=message;
    else if(!waiting&&status.textContent===message)status.textContent='';
   };
   section.cameraLoading=loading=>{
    if(quality.failed||toggle.disabled)return;
    const message=loading?'Laddar MAX…':'';
    if(message!==status.textContent)status.textContent=message;
   };
   section.refreshCameraQuality=()=>apply(quality.max,quality.failed);
   section.refreshCameraQuality();
   head.append(toggle);
   picture.append(status);
  }
  const activeName=body.querySelector('.combat-left-column .combat-turn-identity b')?.textContent||'På tur';
  function select(mode){
   if(section.dataset.view===mode)return;
   feed.querySelector("canvas")?.remove();
   section.dataset.view=mode;
   for(const button of tabs.children)button.setAttribute('aria-pressed',String(button.dataset.mode===mode));
   label.textContent=mode==='hit'?'Träff · '+zone:activeName;
  }
  for(const [mode,name] of [['camera','Kamera 2'],['hit','Träff'],['gallery','Galleri']]){
   const button=document.createElement('button');
   button.type='button';button.textContent=name;button.dataset.mode=mode;
   button.disabled=mode==='hit'&&!section.dataset.victim;
   if(button.disabled)button.title='Visas när ett slag har ett träffområde';
   button.onclick=()=>select(mode);
   tabs.append(button);
  }
  section.resetCameraLabel=()=>{if(section.dataset.view==='camera')label.textContent=activeName;};
  section.selectView=select;
  select('camera');
  if(quality?.guard){
   let guard;
   try{guard=quality.guard();}catch{/* A fresh frame remains valid. */}
   retained.set(section,()=>{
    if(!guard||feed.hidden||quality!==window.aleaPrometheus?.cameraQuality||
       section.dataset.cameraMax!==String(quality.max)||!guard())return false;
    const updated=body.querySelector('#combatActionPanel .combat-attack-hit-camera');
    const target=updated?.closest('[data-camera-victim]')?.dataset;
    if(target?.cameraVictim!==section.dataset.victim||target?.cameraZone!==section.dataset.zone||
       (body.querySelector('.combat-left-column .combat-turn-identity b')?.textContent||'På tur')!==activeName)return false;
    // A portrait may have arrived while the lens was already rendering.
    // Replace just its fallback, leaving the live WebGPU canvas alone.
    const fallback=fallbackImage(body);
    if(!feed.firstElementChild.isEqualNode(fallback))feed.firstElementChild.replaceWith(fallback);
    return true;
   });
  }
 }
 function render(){
  const section=frame();
  if(!section)return;
  const img=section.querySelector('.combat-art-viewer-image');
  if(current&&retained.has(section)&&img.galleryRevision===revision&&!img.hidden)return;
  const seq=++hydration;
  const empty=section.querySelector('.combat-art-viewer-empty');
  const title=section.querySelector('.combat-art-viewer-title');
  const type=section.querySelector('.combat-art-viewer-type');
  const close=section.querySelector('.combat-art-viewer-clear');
  img.removeAttribute('src');
  img.hidden=true;
  close.hidden=!current;
  title.textContent=current?.title||'Ingen bild vald';
  type.textContent=current?.source==='spell'?'BESVÄRJELSE':current?.source==='equipment'?'UTRUSTNING':current?.source==='combatant'?'KOMBATANT':'BILDVISARE';
  section.classList?.toggle?.('combat-art-viewer-photo',current?.source==='combatant');
  if(!current){
   empty.textContent='Klicka på en besvärjelse i kryptexen för att visa dess ikon här.';
   empty.hidden=false;return;
  }
  if(!current.path&&!current.src){
   empty.textContent='Ingen bild är kopplad till '+current.title+'.';
   empty.hidden=false;return;
  }
  const art=window.aleaSpellArt;
  if(!current.src&&(!art?.validPath?.(current.path)||typeof art.resolveUrl!=='function')){
   empty.textContent='Bilden kan inte öppnas.';empty.hidden=false;return;
  }
  const rev=revision;
  empty.textContent='Öppnar bilden…';
  empty.hidden=false;
  // Spell paths use the existing verified spell resolver; other sources use
  // the actual already-rendered image URL, never a remote user-supplied URL.
  const pending=current.src?Promise.resolve(current.src):
   (art?.validPath?.(current.path)&&typeof art.resolveUrl==='function'?
    art.resolveUrl(current.path):Promise.reject(new Error('Invalid spell art path')));
  Promise.resolve(pending).then(url=>{
   if(!url||rev!==revision||seq!==hydration||!img.isConnected)return;
   img.onload=()=>{
    if(rev!==revision||seq!==hydration||!img.isConnected)return;
    img.galleryRevision=revision;img.hidden=false;empty.hidden=true;
   };
   img.onerror=()=>{
    if(rev!==revision||seq!==hydration||!img.isConnected)return;
    img.hidden=true;empty.hidden=false;empty.textContent='Bilden kunde inte laddas.';
   };
   img.src=url;
   if(img.complete&&img.naturalWidth)img.onload();
  }).catch(()=>{
   if(rev!==revision||seq!==hydration||!img.isConnected)return;
   empty.hidden=false;empty.textContent='Bilden kunde inte laddas.';
  });
 }
 function show({title,path,battleId,source='image',src=''}={}){
  if(!battleId)return false;
  current={
   title:String(title||'Bild').slice(0,130),
   path:String(path||''),src:String(src||''),battleId:String(battleId),
   source:String(source||'image')
  };
  ++revision;
  frame()?.selectView?.("gallery");
  render();
  return true;
 }
 function clear(){current=null;++revision;frame()?.selectView?.("camera");render()}

 function trustedDisplayedImage(img){
  if(!img||img.tagName?.toLowerCase()!=='img'||!img.isConnected)return '';
  const value=String(img.currentSrc||img.src||'');
  if(!value)return '';
  if(/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(value)&&value.length<12000000)return value;
  // No arbitrary remote/data/javascript URLs; all images originate from
  // the combat UI and must be app assets, authenticated blob URLs or Supabase.
  try{
   const url=new URL(value,document.baseURI||window.location?.href||'https://invalid.local/');
   if(url.protocol==='blob:')return value;
   if(url.protocol!=='https:'&&url.protocol!=='http:')return '';
   const sameOrigin=window.location&&url.origin===window.location.origin;
   const supabaseOrigin=typeof SUPABASE_URL!=='undefined'&&url.origin===new URL(SUPABASE_URL).origin;
   if(!sameOrigin&&!supabaseOrigin)return '';
   if(supabaseOrigin&&!url.pathname.startsWith('/storage/v1/object/'))return '';
   return value;
  }catch(_){return ''}
 }
 function trustedDisplayedImageUrl(value){
  if(!value)return '';
  if(/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(value)&&value.length<12000000)return value;
  try{
   const url=new URL(value,document.baseURI);
   if(url.protocol==='blob:')return value;
   if(!['https:','http:'].includes(url.protocol))return '';
   const sameOrigin=url.origin===window.location.origin;
   const sb=typeof SUPABASE_URL!=='undefined'&&url.origin===new URL(SUPABASE_URL).origin;
   return sameOrigin||(sb&&url.pathname.startsWith('/storage/v1/object/'))?url.href:'';
  }catch(_){return ''}
 }
 function bind(root){
  if(!root)return;
  const equipment='.combat-turn-equip-art .combat-turn-art';
  const portraits='.combatant-card .combat-row-portrait img, .combat-detail-header .combat-row-portrait img';
  const targets=equipment+', '+portraits;
  function handle(event){
   const target=event.target?.closest?.(targets);
   if(!target||!root.contains(target))return;
   const url=trustedDisplayedImage(target);
   if(!url)return;
   const isEquipment=!!target.closest('.combat-turn-equip-art');
   const box=isEquipment?target.closest('.combat-turn-equip-art'):target.closest('.combatant-card, .combat-detail-header');
   const title=isEquipment?
    (box?.querySelector('small')?.textContent||box?.querySelector('span')?.textContent||'Utrustning'):
    (box?.querySelector('.combatant-name-text')?.textContent||box?.querySelector('.combat-detail-identity h2')?.textContent||target.alt||'Kombatant');
   const fight=root.querySelector('#combatArtViewer');
   if(!fight)return;
   if(fight.dataset?.view&&!isEquipment&&box?.classList?.contains('attack-target'))return;
   // Gallery interaction should never select a new target in combat.
   event.stopPropagation();
   if(event.type==='click')event.preventDefault();
   show({title,battleId:fight.dataset.battleId||fight.getAttribute('data-battle-id'),source:isEquipment?'equipment':'combatant',src:url});
  }
  if(root.dataset.aleaGalleryBound!=='1'){
   root.dataset.aleaGalleryBound='1';
  root.addEventListener('click',handle,true);
  // Hex tokens and attacker/defender portraits also reveal the full combatant
  // portrait. Do NOT cancel or stop these clicks: targeting must still work.
  root.addEventListener('click',event=>{
   const token=event.target?.closest?.('.combat-token-group[data-token-id]');
   const duel=event.target?.closest?.('.combat-duelist-card[data-gallery-combatant-id] .combat-duelist-portrait');
   const id=token?.getAttribute('data-token-id')||duel?.closest('[data-gallery-combatant-id]')?.getAttribute('data-gallery-combatant-id');
   if(!id||!root.contains(token||duel))return;
   const viewer=root.querySelector('#combatArtViewer');
   if(viewer?.dataset?.view&&viewer.dataset.view!=='gallery')return;
   if(!viewer||typeof window.aleaCombatGalleryPortrait!=='function')return;
   const portrait=window.aleaCombatGalleryPortrait(id);
   if(!portrait)return;
   const fallback=token?.querySelector('.combat-portrait-image')?.getAttribute('href')||duel?.querySelector('img')?.src||'';
   const src=portrait.src||fallback;
   if(!src)return;
   // Use the same image trust checks as other gallery sources.
   // SVG portrait paths and rendered portrait URLs have already been resolved
   // by the combat runtime; reject any non-app/non-storage origin.
   const trusted=trustedDisplayedImageUrl(src);
   if(!trusted)return;
   show({title:portrait.title,source:'combatant',src:trusted,battleId:viewer.dataset.battleId});
  },true);

  root.addEventListener('keydown',event=>{
   if(event.key!=='Enter'&&event.key!==' ')return;
   const target=event.target?.closest?.(targets);
   if(!target)return;
   event.preventDefault();handle({target,type:'click',stopPropagation:()=>event.stopPropagation(),preventDefault:()=>{}});
  },true);
  }
  root.querySelectorAll(targets).forEach(img=>{
   img.tabIndex=0;img.setAttribute('role','button');
   img.setAttribute('aria-label','Visa '+(img.alt||'bild')+' i Arcane Gallery');
   img.style.cursor='zoom-in';
  });
 }

 window.aleaCombatArtViewer={html,prepare,render,show,clear,bind,retain,get current(){return current?{...current}:null}};
})();
