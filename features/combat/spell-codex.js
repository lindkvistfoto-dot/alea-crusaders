/* ARCANE SPELL CODEX — read-only spell master card.
 * Shares the approved Codex artwork; leaves editing and combat spell UI untouched.
 */
(function(){
 'use strict';
 const safe=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
 const spellTargetLabel=type=>({combatant:'Kombattant',hexagon:'Hexagon',other:'Övrig'})[String(type||'other')]||'Övrig';
 let generation=0,returnFocus=null,titleResizeObserver=null;
 function modal(){return document.getElementById('spellCodexModal')}
 function ensureModal(){
  let root=modal();
  if(root)return root;
  root=document.createElement('div');
  root.id='spellCodexModal';
  root.className='modalback hidden';
  root.innerHTML='<div class="modal spell-codex-panel" role="dialog" aria-modal="true" aria-labelledby="spellCodexTitle">'+
   '<div class="modalhead"><span class="spell-codex-icon" data-spell-codex-icon role="img" aria-label="Besvärjelseikon">✧</span>'+
   '<h2 id="spellCodexTitle" data-spell-codex-title><span class="spell-codex-title-viewport" data-spell-codex-title-viewport><span class="spell-codex-title-text" data-spell-codex-title-text>Besvärjelse</span></span></h2>'+
   '<button type="button" class="modalclose spell-codex-close" data-spell-codex-close aria-label="Stäng besvärjelsekort">Stäng</button></div>'+
   '<div class="spell-codex-body" data-spell-codex-body></div></div>';
  root.addEventListener('click',event=>{
   if(event.target===root||event.target.closest?.('[data-spell-codex-close]'))close();
  });
  document.body.appendChild(root);
  return root;
 }
 // Pan long titles *inside* their header slot, only when measured text overflows.
 function syncTitleMotion(title){
  const viewport=title?.querySelector?.('[data-spell-codex-title-viewport]');
  const text=title?.querySelector?.('[data-spell-codex-title-text]');
  if(!viewport||!text)return;
  title.classList.remove('is-scrolling');
  const overflow=Math.ceil(text.scrollWidth-viewport.clientWidth);
  if(viewport.clientWidth>0&&overflow>2){
   title.style.setProperty('--spell-title-shift','-'+overflow+'px');
   title.style.setProperty('--spell-title-duration',Math.max(8,Math.ceil(overflow/24+7))+'s');
   title.classList.add('is-scrolling');
  }
 }
 function watchTitle(title,token){
  titleResizeObserver?.disconnect();
  titleResizeObserver=null;
  const refresh=()=>{if(token===generation)syncTitleMotion(title)};
  refresh();
  if(typeof ResizeObserver==='function'){
   titleResizeObserver=new ResizeObserver(refresh);
   titleResizeObserver.observe(title);
  }
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(refresh);
  if(document.fonts?.ready?.then)void document.fonts.ready.then(refresh);
 }
 function close(){
  generation++;
  titleResizeObserver?.disconnect();
  titleResizeObserver=null;
  const root=modal();
  if(!root||root.classList.contains('hidden'))return;
  root.classList.add('hidden');
  if(returnFocus?.isConnected) returnFocus.focus?.();
  returnFocus=null;
 }
 function stat(label,value){
  return '<div class="spell-codex-stat"><span>'+safe(label)+'</span><strong>'+safe(value===null||value===undefined||value===''?'—':value)+'</strong></div>';
 }
 function paragraph(label,value){
  if(!value)return '';
  return '<section class="spell-codex-description"><h3>'+safe(label)+'</h3><p>'+safe(value)+'</p></section>';
 }
 function playerContent(row,learned,school,properties){
  const stats=(items,group)=>'<div class="spell-codex-'+group+'">'+items.map(([name,value])=>stat(name,value)).join('')+'</div>';
  const main=[['FV',learned.fv],['ERF',learned.erf]];
  if(row)main.push(['Magiskola',school?.name],['Skolvärde',row.school_value]);
  const facts=row?[
   ['Räckvidd',row.range_text],['Varaktighet',row.duration_text],['PSY / EG',row.psy_cost_text],
   ['Typ',properties==='—'?'':properties],['Skada',row.damage_text],
   ['Mål / område',row.target_text||(row.target_type&&row.target_type!=='other'?spellTargetLabel(row.target_type):'')]
  ].filter(([,value])=>value!==null&&value!==undefined&&String(value).trim()!==''&&String(value).trim()!=='—'):[];
  const description=row?(row.description||'Ingen beskrivning är inlagd.'):'Denna äldre besvärjelse saknas i masterregistret. Välj Redigera → Byt för att koppla den till en befintlig besvärjelse. FV och ERF behålls.';
  const details=(label,value)=>value?'<h4>'+safe(label)+'</h4><p>'+safe(value)+'</p>':'';
  return stats(main,'stats')+(facts.length?stats(facts,'facts'):'')+
   '<section class="spell-codex-description"><h3>Beskrivning</h3><p>'+safe(description)+'</p>'+
   details('Effekt per effektgrad',row?.effect_per_eg)+details('Motstånd / särskilda regler',row?.resistance_text)+
   details('Noteringar',row?.notes)+(row?'<p class="spell-codex-reference">Källa: '+safe(row.source_label||'Masterregister')+'</p>':'')+
   '</section>';
 }
 async function loadArt(row,kind,selector,token){
  const art=window.aleaSpellArt?.artFor?.(row,kind);
  if(!art?.path||!window.aleaSpellArt?.resolveUrl)return false;
  const root=modal(),target=root?.querySelector(selector);
  if(!target)return;
  try{
   const url=await window.aleaSpellArt.resolveUrl(art.path);
   if(!url||generation!==token||root!==modal()||root.classList.contains('hidden')||target!==root.querySelector(selector))return false;
   const img=document.createElement('img');
   img.alt=(kind==='icon'?'Besvärjelseikon för ':(kind==='wide'?'WIDE-illustration av ':'Illustration av '))+(row.name||'besvärjelsen');
   img.decoding='async';
   img.src=url;
   target.replaceChildren(img);
   target.classList.add('has-art');
   if(kind==='illustration')target.classList.add('is-square');
   return true;
  }catch(error){
   if(generation===token)console.warn('ARCANE SPELL CODEX: kunde inte läsa bild',error);
   return false;
  }
 }
 function render(row,learned=null){
  if(!row&&!learned)return false;
  const root=ensureModal(),body=root.querySelector('[data-spell-codex-body]'),title=root.querySelector('[data-spell-codex-title]');
  if(!body||!title)return false;
  if(root.classList.contains('hidden'))returnFocus=document.activeElement;
  if(learned)root.classList.add('spell-codex-player');
  else root.classList.remove('spell-codex-player');
  const school=row&&typeof ruleMagicSchools!=='undefined'?ruleMagicSchools.find(s=>String(s.id)===String(row.school_id)):null;
  const name=row?.name||learned?.name||'Besvärjelse';
  const titleText=title.querySelector?.('[data-spell-codex-title-text]');
  if(titleText)titleText.textContent=name;
  else title.textContent=name;
  const properties=[row?.kvick?'Kvick (K)':null,row?.fysisk?'Fysisk (F)':null,row?.ritual?'Ritual (R)':null].filter(Boolean).join(', ')||'—';
  const hero=learned?'<div class="spell-codex-hero" data-spell-codex-hero></div>':null;
  body.innerHTML=learned?(row?hero:'')+playerContent(row,learned,school,properties):'<div class="spell-codex-hero" data-spell-codex-hero><div class="spell-codex-hero-fallback">BESVÄRJELSE ILLUSTRATION WIDE saknas</div></div>'+
   '<div class="spell-codex-stats">'+stat('Magiskola',school?.name||'—')+stat('Skolvärde',row.school_value)+stat('Räckvidd',row.range_text)+stat('Varaktighet',row.duration_text)+'</div>'+
   '<div class="spell-codex-facts">'+stat('PSY / EG',row.psy_cost_text)+stat('Mål',spellTargetLabel(row.target_type))+stat('Måldetalj',row.target_text)+stat('Typ',properties)+'</div>'+
   paragraph('Beskrivning',row.description||'Ingen beskrivning är inlagd.')+
   paragraph('Effekt per effektgrad',row.effect_per_eg)+
   paragraph('Motstånd / särskilda regler',row.resistance_text)+
   '';
  const icon=root.querySelector('[data-spell-codex-icon]');
  icon?.replaceChildren(document.createTextNode('✧'));
  icon?.classList.remove('has-art');
  root.classList.remove('hidden');
  const panel=body.closest?.('.spell-codex-panel');
  if(panel)panel.scrollTop=0;
  const token=++generation;
  watchTitle(title,token);
  if(row){
   void loadArt(row,'icon','[data-spell-codex-icon]',token);
   const selector='[data-spell-codex-hero]';
   const wide=loadArt(row,'wide',selector,token);
   if(learned)void wide.then(shown=>{
    if(!shown&&generation===token&&!root.classList.contains('hidden'))return loadArt(row,'illustration',selector,token);
   });
  }
  root.querySelector('[data-spell-codex-close]')?.focus?.();
  return true;
 }
 function openFromAdmin(id){
  const row=typeof ruleSpells!=='undefined'?ruleSpells.find(r=>String(r.id)===String(id)):null;
  return row?render(row):false;
 }
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&modal()&&!modal().classList.contains('hidden')){
   event.preventDefault();close();
  }
 });
 window.aleaSpellCodex={openFromAdmin,render,renderForCharacter:(row,learned)=>render(row,learned),close};
})();
