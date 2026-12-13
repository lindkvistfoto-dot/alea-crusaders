import { bookPresentation, syncPresentation } from './presentation.js';
import { readBook, readChapter, roster, exactCount, PILOT_CAMPAIGN, PAGE_SIZE } from './data.js';

const params = new URLSearchParams(location.search);
const requested = params.get('kampanjbok') === '1';
const devDatabase = 'https://wkiuyklzzroavclnsxna.supabase.co';
const textDate = new Intl.DateTimeFormat('sv-SE', { dateStyle:'long', timeZone:'Europe/Stockholm' });
const statusLabels = { active:'Pågår', paused:'Pausat', closed:'Avslutat' };
const tabs = [['overview','Översikt'],['sessions','Spelmöten'],['awards','Utmärkelser'],['stats','Statistik']];
let dialog, entry, model, active = 'overview', page = 0, version = 0, bookScope, openedFrom, autoPending = requested;
const node = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
const button = (label, action, cls='cb-button') => {
  const el=node('button',label,cls);
  el.type='button';
  el.addEventListener('click',action);
  return el;
};
const caption = text => node('p',text,'cb-caption');
const waitMessage = text => node('p',text,'cb-status');
const element = id => document.getElementById(id);
function currentScope() {
  if (typeof ALEA_SUPABASE_CONFIG==='undefined' || ALEA_SUPABASE_CONFIG.url !== devDatabase) return null;
  if (typeof centralReady === 'undefined' || !centralReady || !centralCampaignId || !supabaseSession?.user?.id) return null;
  return { id:centralCampaignId, user:supabaseSession.user.id };
}
const sameScope = (a,b) => !!a && !!b && a.id===b.id && a.user===b.user;
const valid = ticket => ticket === version && dialog?.open && sameScope(bookScope,currentScope());
async function api(path, method, signal) {
  if (!sameScope(bookScope,currentScope())) throw Error('Kampanjen har ändrats.');
  const result = await authFetch('/rest/v1/'+path,{
    method, signal, headers:{Authorization:'Bearer '+supabaseSession.access_token, ...(method==='HEAD' ? {Prefer:'count=exact'}:{})},
  });
  if (!result.ok) throw Error('Kunde inte läsa kampanjdata.');
  return method==='HEAD' ? exactCount(result.headers.get('content-range')) : result.json();
}
function access() {
  const signal = AbortSignal.timeout(12000);
  return { campaignId:bookScope.id, get:path=>api(path,'GET',signal), count:path=>api(path,'HEAD',signal) };
}
function clearPresentation() {
  element('cb-hero')?.querySelector('.cb-custom-banner')?.remove();
  if(model?.presentation?.bannerUrl)URL.revokeObjectURL(model.presentation.bannerUrl);
}
function create() {
  dialog=node('dialog',null,'campaign-book-preview');
  dialog.setAttribute('aria-labelledby','cb-title');
  const bar=node('header',null,'cb-bar');
  bar.append(node('b','ALEA CRUSADERS'),node('span','DEV · Förhandsvisning','cb-dev'),button('Stäng · Esc',()=>dialog.close(),'cb-close'));
  const hero=node('div',null,'cb-hero'); hero.id='cb-hero';
  hero.append(node('span','Kampanjboken','cb-plaque'),Object.assign(node('h1','Kampanjboken'),{id:'cb-title'}));
  const menu=node('nav',null,'cb-tabs');menu.id='cb-nav';menu.setAttribute('aria-label','Kampanjbokens innehåll');
  for(const [key,label] of tabs){const tab=button(label,()=>{++version; const firstPage=page===0; active=key; page=0; if (model&&firstPage) render(); else load();},'cb-tab');tab.dataset.cbTab=key;menu.append(tab);}
  const spread=node('div',null,'cb-spread');spread.id='cb-spread';
  spread.setAttribute('aria-live','polite');
  const footer=node('footer',null,'cb-journal-footer');
  const message=node('span');
  message.setAttribute('role','status');
  const journal=button('Öppna kampanjjournalen',()=>{
    if(!sameScope(bookScope,currentScope())){dialog.close();return;}
    message.textContent=window.aleaJournalOpenInBook?.(dialog)?'':'Journalen kunde inte öppnas. Försök igen.';
  },'cb-journal-link');
  journal.setAttribute('aria-haspopup','dialog');
  footer.append(journal,message);
  dialog.append(bar,hero,menu,spread,footer);
  dialog.addEventListener('close',()=>{message.textContent='';++version; clearPresentation(); model=null; bookScope=null; spread.replaceChildren(); openedFrom?.focus({preventScroll:true});});
  document.body.append(dialog);
}
function open() {
  const context=currentScope(); if(!context) return;
  if(!dialog) create();
  if(dialog.open) return;
  openedFrom=document.activeElement;
  bookScope=context;model=null;active='overview';page=0;
  element('cb-title').textContent='Kampanjboken';element('cb-hero').classList.remove('cb-skelettbyn');
  dialog.showModal();
  load();
}
async function load() {
  const ticket=++version;
  element('cb-spread').replaceChildren(waitMessage('Hämtar kampanjen från Alea…'));
  try {
    const data = await readBook({...access(),page});
    if(!valid(ticket)) return;
    const presentation=await bookPresentation(bookScope,access().get).catch(()=>null);
    if(!valid(ticket)){if(presentation?.bannerUrl)URL.revokeObjectURL(presentation.bannerUrl);return;}
    clearPresentation();
    model={...data,presentation, roster:roster(chars,data.members,data.profiles,c=>getPortraitSrc(c) || c?.figureImages?.base || c?._combatIconUrl)};
    render();
  } catch {
    if(valid(ticket)) element('cb-spread').replaceChildren(waitMessage('Kampanjen gick inte att läsa.'),button('Försök igen',load));
  }
}
function column(title) {
  const section=node('section',null,'cb-page'); section.append(node('h2',title)); return section;
}
function statBox() {
  const list=node('dl',null,'cb-numbers');
  for(const [name,value] of [['Spelmöten',model.stats.sessions],['Strider',model.stats.battles],['Utforskade platser',model.stats.places]]) {
    const cell=node('div');cell.append(node('dt',name),node('dd',value ?? '—'));list.append(cell);
  }
  return list;
}
function participantList() {
  const list=node('ul',null,'cb-roster');
  for(const char of model.roster) {
    const li=node('li');
    const ring=node('div',char.picture ? null : char.name.slice(0,1),'cb-portrait');
    const fallback=()=>{ring.replaceChildren();ring.textContent=char.name.slice(0,1);};
    if(char.picture) {
      const img=node('img');img.alt='';img.src=char.picture;img.addEventListener('error',fallback,{once:true});ring.append(img);
    }
    li.append(ring,node('b',char.name),...(char.player ? [node('span',char.player)] : []));list.append(li);
  }
  return list.children.length ? list : caption('Inga rollpersoner att visa i kampanjen.');
}
const title = s => s.title || s.adventure_name || 'Spelmöte utan titel';
function meta(s) {
  const date=new Date(s.session_date || s.started_at || '');
  return [Number.isFinite(date.valueOf()) ? textDate.format(date) : '', statusLabels[s.status]].filter(Boolean).join(' · ');
}
function listSessions(list) {
  if(!list) return caption('Spelmöten gick inte att läsa.');
  if(!list.length) return caption('Inga spelmöten registrerade.');
  const items=node('ul',null,'cb-sessions');
  for(const session of list) {
    const li=node('li');
    li.append(button(title(session),()=>chapter(session),'cb-textbutton'),caption(meta(session)));items.append(li);
  }
  return items;
}
async function chapter(session) {
  const ticket=++version;
  const panel=column(title(session));
  const back=button('← Tillbaka',()=>{++version;render();},'cb-textbutton');
  panel.append(caption(meta(session)),waitMessage('Hämtar spelmötet…'),back);
  element('cb-spread').replaceChildren(panel);back.focus();
  try {
    const data=await readChapter({...access(),session});
    if(!valid(ticket)) return;
    panel.replaceChildren(node('h2',title(session)),caption(meta(session)),node('h3','Sammanfattning'),
      data.summary ? node('p',data.summary,'cb-recap') : caption(session.status==='closed' ? 'Ingen sammanfattning är sparad.' : 'Sammanfattning visas först efter avslutat spelmöte.'),
      node('h3','Deltagande rollpersoner'), data.participants?.length ? node('p',data.participants.join(', ')) : caption(data.participants === null ? 'Deltagare gick inte att läsa.' : 'Inga deltagare är registrerade.'),back);
  } catch {
    if(valid(ticket)) panel.replaceChildren(node('h2',title(session)),waitMessage('Spelmötet gick inte att läsa.'),back);
  }
}
function render() {
  element('cb-title').textContent=model.campaign.name || 'Kampanjboken';
  const hero=element('cb-hero'), banner=model.presentation?.bannerUrl;
  hero.classList.toggle('cb-skelettbyn',!banner&&model.campaign.id===PILOT_CAMPAIGN);
  if(banner && !hero.querySelector('.cb-custom-banner')){
    const image=node('img',null,'cb-custom-banner');image.src=banner;image.alt='';hero.prepend(image);
  }
  for(const tab of element('cb-nav').children) tab.setAttribute('aria-pressed',String(tab.dataset.cbTab===active));
  let left,right;
  if(active==='overview') {
    left=column('Äventyrarna');
    left.append(participantList(),node('h3','Kampanjen i siffror'),statBox());
    right=column('Senaste spelmötet');
    const latest=model.sessions?.[0];
    if(latest) {
      const feature=node('article',null,'cb-chapter-card');
      feature.append(caption(meta(latest)),node('h3',title(latest)),button('Läs spelmötet',()=>chapter(latest)));
      right.append(feature);
      if(model.sessions.length>1) right.append(node('h3','Tidigare spelmöten'),listSessions(model.sessions.slice(1,3)));
    } else right.append(listSessions(model.sessions));
    if(model.campaign.description?.trim()) right.append(node('p',model.campaign.description,'cb-recap'));
  } else if(active==='sessions') {
    left=column('Spelmöten');left.append(listSessions(model.sessions));
    right=column('Bläddra i boken');
    if(page>0) right.append(button('← Nyare spelmöten',()=>{--page;load();}));
    if(model.stats.sessions>=(page+1)*PAGE_SIZE+1 || model.stats.sessions===null&&model.sessions?.length===PAGE_SIZE) right.append(button('Äldre spelmöten →',()=>{++page;load();}));
    right.append(caption('Välj ett spelmöte för att se dess sammanfattning och registrerade rollpersoner.'));
  } else if(active==='stats') {
    left=column('Kampanjen i siffror');left.append(statBox());
    right=column('Vad räknas?');
    right.append(caption('Spelmöten räknas från kampanjens mötesregister. Strider räknas när de har startats. Utforskade platser visar kartans aktuella läge, inte vad som hände under ett visst möte. Tecknet — betyder att uppgiften inte gick att läsa.'));
  } else {
    left=column('Utmärkelser');
    left.append(caption('Alea sparar utmärkelser på rollpersonen men saknar en säker koppling till den här kampanjen. Därför visas inga utmärkelser här ännu.'));
    right=column('Kampanjmedalj');
    const medal=model.presentation?.medal;
    if(medal){
      if(medal.art){const art=node('img',null,'cb-campaign-medal');art.src=medal.art;art.alt='';right.append(art);}
      right.append(node('h3',medal.name));
      if(medal.description)right.append(caption(medal.description));
    }else right.append(caption('Ingen kampanjmedalj är kopplad.'));
  }
  element('cb-spread').replaceChildren(left,right);
}
function sync() {
  if(window.aleaHostedCombatFrame||window.aleaKandraCombatFrame)return;
  const context=currentScope();
  if(dialog?.open && !sameScope(bookScope,context)) dialog.close();
  if(!context){syncPresentation(null,entry,open);return;}
  if(!entry) {
    entry=button('Öppna Kampanjboken · preview',open,'cb-entry');
    (element('landing') || document.body).prepend(entry);
  }
  syncPresentation(context,entry,open);
  if(autoPending){autoPending=false;open();}
}
sync();
setInterval(sync,350);
document.addEventListener('visibilitychange',sync);
