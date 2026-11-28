import {openConversation} from './conversation.js';
// The legacy drawer owns the character model, the four page renderers and the roll menus.
export function createPersonDetails(container, {sheet, inbox, onManage, onTab}={}) {
  container.innerHTML = `<div class="party-person"></div><nav class="party-tabs" aria-label="Personsidor" role="tablist"></nav>
    <div class="party-page" role="tabpanel" tabindex="0"></div>
    <button type="button" class="party-new" hidden>Nya meddelanden ↓</button>
    <form class="party-compose" hidden><input aria-label="Meddelande" placeholder="Skriv ett brev …" maxlength="2000" required><button type="submit">Skicka</button></form>
    <div class="party-feedback" role="status"></div>`;
  const title=container.querySelector('.party-person'), tabs=container.querySelector('nav');
  const page=container.querySelector('.party-page'), form=container.querySelector('form');
  const field=form.querySelector('input'), feedback=container.querySelector('.party-feedback');
  let person, active=0, visible=false, conversation, pending=null;
  const notice=container.querySelector('.party-new');
  const retries=new Map();
  const drafts=new Map();
  const model=()=>sheet?.();
  function available() {
    const pages=person?.character ? [...(model()?.labels || [])] : [];
    if (person && !person.self) pages.push('Meddelanden');
    return pages;
  }
  function showingMail() { return !!person && available()[active]==='Meddelanden'; }
  function refreshMail(){return conversation?.refresh()}
  function activate(){
    if(!conversation && visible && showingMail() && inbox){
      conversation=openConversation({page,notice,feedback,peer:person,inbox,isActive:()=>visible && showingMail()});
    }
  }
  function render() {
    conversation?.close();conversation=null;page.scrollTop=0;
    const pages=available();
    title.textContent=person?.name || '';
    tabs.replaceChildren(...pages.map((name,i)=>{
      const tab=document.createElement('button'); tab.type='button'; tab.textContent=name;
      tab.setAttribute('role','tab'); tab.setAttribute('aria-selected',String(i===active));
      tab.onclick=()=>setPage(i); return tab;
    }));
    page.replaceChildren(); feedback.textContent='';
    form.hidden=!showingMail() || !inbox || person.channel==='SYSTEM';
    if (showingMail()) {
      field.value=drafts.get(person.owner) || '';
      page.textContent=inbox?'Hämtar brev …':'Den privata inkorgen är ännu inte ansluten.';
      activate();
    } else if (person?.character && pages.length) {
      const c=person.character;
      page.innerHTML=model().renderPage(c,active);
      if (model().mayAct(c) && onManage) {
        const button=document.createElement('button'); button.type='button'; button.className='party-manage';
        button.textContent=active===3?'Hantera utrustning':'Öppna rollpersonsblad';
        button.onclick=()=>{if (model().mayAct(c)) onManage(c,active);}; page.append(button);
      }
    } else page.textContent='Ingen rollperson är kopplad till ditt konto.';
    onTab?.(active,pages);
  }
  function setPage(n) {
    const len=available().length;
    if (!len) return;
    const next=(n+len)%len;
    if (next!==active) { active=next; render(); }
  }
  function select(next,messages=false) {
    const previous=person;
    const before=showingMail();
    person=next;
    const pages=available();
    const index=messages ? pages.indexOf('Meddelanden') : before && previous?.owner!==person.owner ? 0 : active;
    const desired=Math.max(0,Math.min(index,pages.length-1));
    if (previous?.owner===person.owner && previous?.character===person.character && desired===active) return;
    active=desired; render();
  }
  page.onclick=e=>{
    const button=e.target.closest('[data-roll]');
    if (button && person?.character && model()?.mayAct(person.character))
      model().roll(person.character,button.dataset.roll,Number(button.dataset.index));
  };
  field.oninput=()=>{if(person) drafts.set(person.owner,field.value);};
  form.onsubmit=async e=>{
    e.preventDefault();
    const peer=person, text=field.value.trim();
    if (!showingMail() || !text || pending || !inbox) return;
    const retry=retries.get(peer.owner);
    const id=retry?.text===text?retry.id:crypto.randomUUID();
    retries.set(peer.owner,{text,id});feedback.textContent='Skickas …';
    pending=peer; form.querySelector('button').disabled=true;
    try {
      await inbox.send(peer,text,id);retries.delete(peer.owner);if(person===peer)feedback.textContent='';
      if (drafts.get(peer.owner)?.trim()===text) drafts.delete(peer.owner);
      if (person===peer && field.value.trim()===text) field.value='';
      await refreshMail();
    } catch { if (person===peer) feedback.textContent='Kunde inte skickas. Tryck på Skicka för att försöka igen.'; }
    finally {pending=null; form.querySelector('button').disabled=false;}
  };
  return {select,setPage,refreshMail,step:direction=>setPage(active+direction),
    setVisible(value){if (visible===value) return; visible=value; if(value){activate();void refreshMail()}},
    dispose(){visible=false;conversation?.close();drafts.clear();retries.clear();}
  };
}
