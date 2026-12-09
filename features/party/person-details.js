import {openConversation} from './conversation.js';
import {correspondent,openInbox} from './inbox.js';

const modes={inbox:'Inkorg',private:'Privat',GROUP:'Följet',SYSTEM:'System'};
export function createPersonDetails(container,{sheet,inbox,onManage,onTab,onPeer}={}){
  container.innerHTML=`<div class="party-person"></div><nav class="party-tabs" aria-label="Personsidor" role="tablist"></nav>
    <nav class="party-channels" aria-label="Meddelandevyer" hidden></nav>
    <button class="party-back" type="button" hidden>‹ Till inkorgen</button>
    <div class="party-page" role="tabpanel" tabindex="0"></div>
    <button type="button" class="party-new" hidden>Nya meddelanden ↓</button>
    <form class="party-compose" hidden><input aria-label="Meddelande" placeholder="Skriv ett brev …" maxlength="2000" required><button type="submit">Skicka</button></form>
    <div class="party-feedback" role="status"></div>`;
  const title=container.querySelector('.party-person'),tabs=container.querySelector('.party-tabs');
  const page=container.querySelector('.party-page'),form=container.querySelector('form');
  const field=form.querySelector('input'),feedback=container.querySelector('.party-feedback');
  const notice=container.querySelector('.party-new'),channels=container.querySelector('.party-channels'),back=container.querySelector('.party-back');
  const drafts=new Map(),retries=new Map(),sending=new Set(),listState={};
  let person,active=0,mode='inbox',visible=false,view,section;
  const model=()=>sheet?.();
  function available(){
    const pages=person?.character?[...(model()?.labels || [])]:[];
    if(person)pages.push('Meddelanden');
    return pages;
  }
  const showingMail=()=>available()[active]==='Meddelanden';
  const target=()=>mode==='private'?person:correspondent(inbox,mode);
  const writable=()=>showingMail() && (mode==='GROUP' || (mode==='private' && !person.self));
  function counters(){
    if(!inbox || !person || !showingMail())return;
    for(const b of channels.children){
      const key=b.dataset.mode;
      const unread=key==='inbox'?inbox.totalUnread():inbox.info(key==='private'?person:{owner:key})?.unread;
      const badge=b.querySelector('small');badge.hidden=!unread;badge.textContent=unread || '';
      const label=key==='private' && person.gmCharacter ? 'Privat till SL' : modes[key];
      if (b.firstChild.nodeValue!==label) b.firstChild.nodeValue=label;
      b.setAttribute('aria-label',label+(unread?' · '+unread+' olästa':''));
      b.setAttribute('aria-pressed',String(key===mode));b.disabled=key==='private' && person.self===true;
    }
  }
  for(const [key,label] of Object.entries(modes)){
    const b=document.createElement('button');b.type='button';b.dataset.mode=key;b.textContent=label;
    const badge=document.createElement('small');badge.className='party-badge';b.append(badge);
    b.onclick=()=>{if(key!==mode){section=null;mode=key;render()}};channels.append(b);
  }
  function openSection(peer,row){
    const intent={mode:row.kind==='DM'?'private':row.kind,section:row};
    if(row.kind==='DM' && onPeer){onPeer(peer,intent);return}
    select(row.kind==='DM'?peer:person,intent);
  }
  back.onclick=()=>{section=null;mode='inbox';listState.restore=true;render()};
  function activate(){
    if(view || !visible || !inbox || !showingMail())return;
    const isActive=()=>visible && showingMail();
    view=mode==='inbox'?openInbox({page,inbox,state:listState,onSection:openSection,isActive}):
      openConversation({page,notice,feedback,inbox,peer:target(),section,isActive});
  }
  function render(){
    view?.close();view=null;
    page.replaceChildren();page.scrollTop=0;feedback.textContent='';
    const pages=available();
    title.textContent=person?.name || '';
    tabs.replaceChildren(...pages.map((name,i)=>{
      const tab=document.createElement('button');tab.type='button';tab.textContent=name;
      tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(i===active));tab.onclick=()=>setPage(i);return tab;
    }));
    channels.hidden=!showingMail() || !inbox;back.hidden=!showingMail() || !section;
    form.hidden=!writable() || !inbox;
    if(showingMail()){
      if(inbox){
        counters();
        if(writable()){
          const key=target().owner;
          field.value=drafts.get(key) || '';
          form.querySelector('button').disabled=sending.has(key);
        }
        page.textContent='Hämtar brev …';activate();
      }else page.textContent='Inkorgen är ännu inte ansluten.';
    }else if(person?.character && pages.length){
      const c=person.character;
      page.innerHTML=model().renderPage(c,active);
      if(model().mayAct(c) && onManage){
        const button=document.createElement('button');button.type='button';button.className='party-manage';
        button.textContent=active===3?'Hantera utrustning':'Öppna rollpersonsblad';
        button.onclick=()=>{if(model().mayAct(c))onManage(c,active)};page.append(button);
      }
    }
    onTab?.(active,pages);
  }
  function setPage(n){
    const pages=available();if(!pages.length)return;
    const next=(n+pages.length)%pages.length;
    if(next!==active){active=next;mode='inbox';section=null;render()}
  }
  function select(next,intent=false){
    const label=available()[active],previous=person;
    person=next;
    const pages=available(),preserved=pages.indexOf(label);
    // A refreshed character sheet is not a click on the portrait.
    if(intent?.refreshPerson && previous?.owner===next.owner){
      active=Math.max(0,preserved);
      if(label==='Meddelanden' && showingMail()){
        title.textContent=person.name;counters();
      }else render();
      return;
    }
    // A portrait click from the SL inbox opens the sheet. Explicit mail actions still win.
    const openSheet=next.character && label==='Meddelanden' && (!previous?.character || next.gmCharacter);
    const index=intent ? pages.indexOf('Meddelanden') : openSheet ? 0 : Math.max(0,preserved);
    const nextMode=typeof intent==='object'?intent.mode:person.self?'inbox':'private';
    if(!intent && previous===person && index===active && !showingMail())return;
    active=index;mode=nextMode;section=intent?.section || null;render();
  }
  page.onclick=e=>{
    const button=e.target.closest('[data-roll]');
    if(button && person?.character && model()?.mayAct(person.character))
      model().roll(person.character,button.dataset.roll,Number(button.dataset.index));
  };
  field.oninput=()=>{if(writable())drafts.set(target().owner,field.value)};
  form.onsubmit=async e=>{
    e.preventDefault();if(!inbox || !writable())return;
    const peer=target(),key=peer.owner,text=field.value.trim();
    if(!text || sending.has(key))return;
    const retry=retries.get(key),id=retry?.text===text?retry.id:crypto.randomUUID();
    retries.set(key,{text,id});sending.add(key);
    form.querySelector('button').disabled=true;feedback.textContent='Skickas …';
    const current=()=>writable() && target().owner===key;
    try{
      await inbox.send(peer,text,id);retries.delete(key);
      if(drafts.get(key)?.trim()===text)drafts.delete(key);
      if(current()){
        feedback.textContent='';if(field.value.trim()===text)field.value='';await view?.showLatest?.();
      }
    }catch{if(current())feedback.textContent='Kunde inte skickas. Tryck på Skicka för att försöka igen.'}
    finally{sending.delete(key);if(current())form.querySelector('button').disabled=false}
  };
  const off=inbox?.listen(counters);
  return {select,setPage,refreshMail:()=>view?.refresh(),step:direction=>setPage(active+direction),
    setVisible(value){if(visible!==value){visible=value;if(value){if(view)void view.refresh();else activate()}}},
    dispose(){visible=false;view?.close();off?.();drafts.clear();retries.clear()}
  };
}
