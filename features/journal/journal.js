import {createJournalRealtime} from './realtime.js?v=0.35.33';
/* Alea Crusaders – campaign journal */
const jGet=id=>document.getElementById(id);
const jEsc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const jKind={skill:['🎲','Färdighet'],spell:['✨','Besvärjelse'],dice:['🎲','Tärning'],combat:['⚔','Strid'],day:['📅','Ny dag'],note:['📜','Journal']};
const jOutcome={success:'Lyckat',fail:'Misslyckat',special:'Särskilt',perfect:'Perfekt',fumble:'Fummel'};
const jCampaign=()=>String(centralCampaignId||'');
const jAuth=()=>!!(supabaseSession?.access_token&&activeUser()&&jCampaign());
const jGM=()=>!!(activeUser()?.admin||centralCampaignRole==='gm');
const jScope=()=>jAuth()?JSON.stringify([jCampaign(),activeUser().id,jGM()]):'';
const jState={scope:'',rows:[],limit:150,busy:false,queued:false,last:0,visible:false,previous:'home',error:'',openRowId:''};
const jTime=v=>{try{return new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeStyle:'short'}).format(new Date(v))}catch(_){return ''}};
function jRow(r){
 const type=jKind[r.event_type]||['•','Händelse'],out=jOutcome[r.outcome]||r.outcome;
 const id=String(r.id||''),title=jEsc(r.title||'Händelse'),date=jEsc(jTime(r.created_at));
 const expanded=jState.openRowId===id;
 const triggerLabel='Visa eller dölj: '+title;
 return '<article class="journal-row'+(expanded?' is-expanded':'')+'" data-journal-row-id="'+jEsc(id)+'">'+
  '<button type="button" class="journal-row-trigger" data-journal-toggle="'+jEsc(id)+'" aria-label="'+triggerLabel+'"'+
  ' aria-expanded="'+expanded+'" aria-controls="journal-detail-'+jEsc(id)+'">'+
   '<span class="journal-row-icon" aria-hidden="true">'+type[0]+'</span>'+
   '<span class="journal-row-main"><span class="journal-row-top"><strong>'+title+'</strong>'+
    (r.actor_name?'<span class="journal-row-actor">'+jEsc(r.actor_name)+'</span>':'')+'</span></span>'+
   (out?'<span class="journal-outcome">'+jEsc(out)+'</span>':'')+
   (!r.player_visible?'<span class="journal-private">Endast SL</span>':'')+
   '<time datetime="'+jEsc(r.created_at||'')+'">'+date+'</time>'+
   '<span class="journal-row-arrow" aria-hidden="true">'+(expanded?'▴':'▾')+'</span>'+
  '</button>'+
  '<div id="journal-detail-'+jEsc(id)+'" class="journal-row-details"'+(expanded?'':' hidden')+'>'+
   '<p>'+jEsc(r.message||'Ingen ytterligare information.')+'</p>'+
   '<div class="journal-row-details-meta"><span>'+jEsc(type[1])+'</span>'+
    (r.actor_name?'<span>'+jEsc(r.actor_name)+'</span>':'')+
    (out?'<span>'+jEsc(out)+'</span>':'')+
    '<time datetime="'+jEsc(r.created_at||'')+'">'+date+'</time>'+
   '</div></div>'+
  '</article>'
}
let journalSync;
function jRender(){
 if(!jAuth())return;
 const term=jGet('journalSearch').value.toLocaleLowerCase('sv').trim(),kind=jGet('journalType').value;
 const filtered=jState.rows.filter(r=>(!kind||r.event_type===kind)&&(!term||[r.title,r.message,r.actor_name,r.outcome].join(' ').toLocaleLowerCase('sv').includes(term)));
 jGet('journalAll').innerHTML=filtered.length?filtered.map(jRow).join(''):'<div class="journal-empty">'+jEsc(jState.error||'Inga händelser matchar sökningen.')+'</div>';
 jGet('journalMore').classList.toggle('hidden',jState.rows.length<jState.limit);
 jGet('journalNotes').classList.toggle('hidden',!jGM());
 const online=journalSync?.connected();
 jGet('journalConnection').textContent=online?'● Realtid ansluten':'↻ Synkroniserar';
}
function journalOnScreen(){
 return jState.visible||!!jGet('journalPage')?.closest('.journal-book-dialog');
}
async function jRefresh(){
 if(!jAuth()||((window.aleaKandraCombatFrame||window.aleaStepFrame)&&!jState.visible))return;
 const id=jCampaign(),scope=jScope();
 if(scope!==jState.scope){
  // The same journal is reused between openings. Never carry private notes
  // or cached entries into a different campaign, account or role.
  jGet('journalNoteText').value='';
  jGet('journalNotePrivate').checked=false;
  jGet('journalNoteStatus').textContent='';
  jGet('journalSearch').value='';
  jGet('journalType').value='';
  jState.scope=scope;jState.rows=[];jState.limit=150;jState.error='';jState.openRowId='';jRender();
 }
 // In a visible DEV fight the hidden journal has no consumer. Opening
 // either journal surface still reads immediately, as do all writes.
 if(!journalOnScreen()&&(window.aleaHostedCombatFrame||window.aleaCombatForeground?.()))return;
 if(jState.busy){jState.queued=true;return}
 jState.busy=true;
 try{
  const rows=await dbJson('campaign_journal_entries?campaign_id=eq.'+encodeURIComponent(id)+'&select=id,event_type,title,message,actor_name,outcome,player_visible,created_at&order=created_at.desc,id.desc&limit='+jState.limit);
  if(scope===jScope()&&Array.isArray(rows)){jState.rows=rows;jState.error='';jState.last=Date.now()}
 }catch(e){if(scope!==jScope())return;jState.error='Kunde inte läsa journalen: '+(e?.message||e);console.warn(jState.error)}
 finally{jState.busy=false;if(jScope()===scope)jRender();if(jState.queued){jState.queued=false;void jRefresh()}}
}
async function jRecord(ev){
 if(!jAuth()||!ev||!['skill','spell','dice','note'].includes(ev.event_type))return;
 const details=ev.details&&typeof ev.details==='object'?{...ev.details}:{};
 // The database independently verifies character ownership and meeting scope.
 if(ev.chronicle&&['skill','spell','dice'].includes(ev.event_type)){
  if(ev.chronicle.campaign_id!==jCampaign())return;
  const {character_id,skill_key,spell_key}=ev.chronicle;
  details.chronicle={version:1,character_id,skill_key,spell_key};
 }
 const data={campaign_id:jCampaign(),event_type:ev.event_type,title:String(ev.title||'Händelse').slice(0,180),
  message:String(ev.message||'').slice(0,2000),actor_name:String(ev.actor_name||'').slice(0,160),
  outcome:String(ev.outcome||'').slice(0,50),player_visible:ev.player_visible!==false,
  details};
 await dbJson('campaign_journal_entries',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify(data)});
 void jRefresh();
}
// Borrow the existing journal, including its filters, notes and realtime feed.
// The book stays open underneath, preserving the chapter, scroll and focus.
function jOpenInBook(book){
 const page=jGet('journalPage'),back=jGet('journalBack');
 if(!book?.open||!jAuth()||!page||!back||page.closest('dialog'))return false;
 const dialog=document.createElement('dialog');
 dialog.className='journal-book-dialog';
 dialog.setAttribute('aria-label','Kampanjjournal');
 const marker=document.createComment('journal');
 const wasHidden=page.classList.contains('hidden'),label=back.textContent;
 page.before(marker);
 dialog.append(page);
 document.body.append(dialog);
 page.classList.remove('hidden');
 back.textContent='← Tillbaka till kampanjboken';
 const dismiss=()=>dialog.close();
 book.addEventListener('close',dismiss);
 dialog.addEventListener('close',()=>{
  book.removeEventListener('close',dismiss);
  page.classList.toggle('hidden',wasHidden);
  back.textContent=label;
  marker.replaceWith(page);
  dialog.remove();
 },{once:true});
 void jRefresh();
 jRender();
 dialog.showModal();
 back.focus({preventScroll:true});
 return true;
}
function jOpen(){
 if(!jAuth())return;
 if(!jState.visible)jState.previous=[...document.querySelectorAll('main > section')].find(el=>!el.classList.contains('hidden'))?.id||'home';
 jState.visible=true;
 document.querySelectorAll('main > section').forEach(el=>el.classList.add('hidden'));
 jGet('journalPage').classList.remove('hidden');void jRefresh();
}
function jClose(restore=true){
 if(!jState.visible)return;
 jState.visible=false;jGet('journalPage').classList.add('hidden');
 if(restore)(jGet(jState.previous)||jGet('home')).classList.remove('hidden');
}
async function jNote(){
 const input=jGet('journalNoteText'),status=jGet('journalNoteStatus'),btn=jGet('journalNoteSave'),message=input.value.trim();
 const scope=jScope();
 if(!scope||scope!==jState.scope||!jGM()||!message)return;
 btn.disabled=true;status.textContent='';
 try{await jRecord({event_type:'note',title:'Spelledarens anteckning',message,actor_name:activeUser()?.name||'SL',player_visible:!jGet('journalNotePrivate').checked});
 if(scope!==jScope())return;
 input.value='';status.textContent='Sparat i journalen.'}
 catch(e){if(scope===jScope())status.textContent='Kunde inte spara: '+(e?.message||e)}
 finally{btn.disabled=false}
}
function jMount(){
 const main=document.querySelector('main'),nav=jGet('diceNavBtn');
 if(!main||!nav)return;
 nav.insertAdjacentHTML('beforebegin','<button id="journalNavBtn" class="btn journal-nav alea-nav-art" hidden type="button" aria-current="false" title="Kampanjjournal" aria-label="Öppna kampanjjournalen"><img class="alea-nav-asset alea-nav-asset--normal" src="./assets/navigation/journal-normal.avif" alt="" aria-hidden="true" width="104" height="104" decoding="async"><img class="alea-nav-asset alea-nav-asset--active" src="./assets/navigation/journal-active.avif" alt="" aria-hidden="true" width="104" height="104" decoding="async"></button>');
 main.insertAdjacentHTML('beforeend',
 '<section id="journalPage" class="journal-page hidden"><div class="journal-page-head"><div><h2>📜 Kampanjjournal</h2><p>Alla sparade händelser från kampanjen.</p></div><button id="journalBack" class="btn" type="button">← Tillbaka</button></div>'+
 '<div class="journal-toolbar"><input id="journalSearch" type="search" placeholder="Sök i journalen…" aria-label="Sök i journalen"><select id="journalType" aria-label="Filtrera"><option value="">Alla händelser</option><option value="skill">Färdighet</option><option value="spell">Besvärjelse</option><option value="dice">Tärningsslag</option><option value="combat">Strid</option><option value="day">Dagskifte</option><option value="note">Anteckning</option></select><span id="journalConnection">Ansluter…</span></div>'+
 '<div id="journalNotes" class="journal-notes hidden"><h3>Spelledarens anteckning</h3><textarea id="journalNoteText" rows="3" maxlength="2000" placeholder="Vad hände i berättelsen?"></textarea><div class="journal-note-actions"><label><input id="journalNotePrivate" type="checkbox"> Endast SL</label><button class="btn primary" id="journalNoteSave" type="button">Spara i journalen</button></div><p id="journalNoteStatus" aria-live="polite"></p></div><div id="journalAll" class="journal-rows"></div><button id="journalMore" class="btn hidden" type="button">Visa äldre händelser</button></section>');
 journalSync=createJournalRealtime({getCampaign:jCampaign,getToken:()=>supabaseSession?.access_token||'',isAuthenticated:()=>jAuth()&&(!window.aleaKandraCombatFrame||jState.visible)&&(!window.aleaHostedCombatFrame||journalOnScreen()),
   supabaseUrl:SUPABASE_URL,publishableKey:SUPABASE_KEY,onRefresh:jRefresh,onStatus:jRender});
 jGet('journalNavBtn').addEventListener('click',jOpen);
 jGet('journalAll').addEventListener('click',event=>{
  const button=event.target.closest('button[data-journal-toggle]');
  if(!button||!jAuth()||jState.scope!==jScope())return;
  const id=button.dataset.journalToggle;
  if(!jState.rows.some(row=>String(row.id)===id))return;
  jState.openRowId=jState.openRowId===id?'':id;
  jRender();
  const updated=[...jGet('journalAll').querySelectorAll('button[data-journal-toggle]')].find(el=>el.dataset.journalToggle===id);
  updated?.focus({preventScroll:true})
 });
 jGet('journalBack').addEventListener('click',()=>{
  const dialog=jGet('journalPage').closest('.journal-book-dialog');
  if(dialog)dialog.close();else jClose(true);
 });
 jGet('journalSearch').addEventListener('input',jRender);
 jGet('journalType').addEventListener('change',jRender);
 jGet('journalNoteSave').addEventListener('click',jNote);
 jGet('journalMore').addEventListener('click',()=>{jState.limit+=150;void jRefresh()});
 document.querySelector('header').addEventListener('click',e=>{if(jState.visible&&e.target.closest('button')&&!e.target.closest('#journalNavBtn'))jClose(false)},true);
 journalSync.start();
 setInterval(()=>{if(!jAuth()){jState.scope='';jState.rows=[];jState.openRowId='';return}
  if(jScope()!==jState.scope||Date.now()-jState.last>(journalSync.connected()?60000:15000))void jRefresh()
 },5000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&jAuth()){journalSync.tick();void jRefresh()}});
}
window.aleaJournalRecord=ev=>jRecord(ev).catch(e=>console.warn('Journalpost misslyckades',e));
window.aleaJournalRefresh=jRefresh;
window.aleaJournalOpen=jOpen;
window.aleaJournalOpenInBook=jOpenInBook;
window.aleaJournalClose=jClose;
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',jMount,{once:true});
else jMount();
