import './group-endings.css';
import {renderBattle, tierLabel} from './battle-report.js';

if (window.top === window) installGroupEndings();

function installGroupEndings() {
  const dialog = document.createElement('dialog');
  dialog.className = 'group-ending';
  dialog.setAttribute('aria-labelledby', 'groupEndingTitle');
  document.body.append(dialog);
  const date = new Intl.DateTimeFormat('sv-SE', {dateStyle:'medium',timeStyle:'short'});
  let scope = '', current = null, busy = false, generation = 0, again = false;
  let history = [], more = false, opener;
  const pending = new Set();
  function context() {
    if (typeof centralReady === 'undefined' || !centralReady || !centralCampaignId || !activeUser()?.id) return '';
    return centralCampaignId + '/' + activeUser().id;
  }
  let lastCheck = null;
  function reset(next = '') {
    lastCheck = null;
    generation++;
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
    current = null; busy = again = false; history = []; scope = next;
    pending.clear();
    try {
      for (const id of JSON.parse(localStorage.getItem('alea.pendingClosures/'+scope) || '[]')) {
        if (/^\d+$/.test(id)) pending.add(id);
      }
    } catch {}
  }
  function savePending() {
    try { localStorage.setItem('alea.pendingClosures/'+scope,JSON.stringify([...pending])); } catch {}
  }
  function element(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  }
  function button(text, action) {
    const el = element('button', text);
    el.type = 'button'; el.className = 'btn'; el.addEventListener('click', action);
    return el;
  }
  function start(title) {
    dialog.classList.remove('battle-report');
    dialog.onkeydown=null;
    if (!dialog.open) { opener = document.activeElement; dialog.showModal(); }
    const h = element('h2', title); h.id = 'groupEndingTitle'; h.tabIndex = -1;
    dialog.replaceChildren(h); h.focus();
  }
  function request(action,id=null,offset=0) {
    if (!scope || scope!==context()) throw Error('Bytt kampanj');
    return dbJson('rpc/battle_report',{method:'POST',body:JSON.stringify({
      p_campaign:centralCampaignId,p_action:action,p_id:id,p_offset:offset
    }),signal:AbortSignal.timeout(10000)});
  }
  function close() {
    if (scope!==context()) return reset();
    if (current) { pending.add(current.id); savePending(); }
    current = null; dialog.onkeydown=null; dialog.close(); dialog.replaceChildren();
    if (opener?.isConnected) opener.focus();
    refresh();
  }
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  const title = row => row.kind === 'battle' ? 'Stridsrapport' : 'Spelmötet är avslutat';
  function show(row) {
    if (scope !== context()) return reset();
    current = row;
    start(title(row));
    if (row.kind === 'battle') {
      const shownScope=scope;
      renderBattle(dialog,row,close,()=>openHistory(),async(action,offset)=>{
        const value=await request(action,row.id,offset);
        if(current!==row||shownScope!==context())throw Error('Rapporten har bytts');
        return value;
      },
        !!activeUser()?.admin || centralCampaignRole==='gm');
      return;
    }
    dialog.append(element('p', date.format(new Date(row.closed))));
    if (row.message) dialog.append(element('h3','Kvällens sammanfattning'),element('p',row.message));
    dialog.append(element('h3','Kvällens utmärkelser'));
    if (!row.awards.length) dialog.append(element('p','Inga utdelningar.'));
    else {
      const list = document.createElement('ul');
      for (const a of row.awards) list.append(element('li',[a.recipient,a.title,tierLabel(a)].filter(Boolean).join(' · ')));
      dialog.append(list);
    }
    dialog.append(button('Alla avslut',()=>openHistory()),button('Stäng',close));
  }
  function historyView() {
    start('Gemensamma avslut');
    if (!history.length) dialog.append(element('p','Inga avslut att visa.'));
    for (const row of history) dialog.append(button([title(row),row.report?.title,date.format(new Date(row.closed))].filter(Boolean).join(' · '),async()=>{
      const token=generation;
      try {
        const fresh=await request('read',row.id);
        if (token===generation && dialog.open && !current && fresh) show(fresh);
      } catch { if(token===generation && !current) openHistory(); }
    }));
    if (more) dialog.append(button('Visa äldre avslut',()=>openHistory(true)));
    dialog.append(button('Stäng',close));
  }
  // Looking in the archive never dismisses a report. Only explicit close does.
  async function openHistory(older = false) {
    const next = context();
    if (scope !== next) reset(next);
    if (!next) return;
    const token = ++generation; busy = false; current = null;
    start('Gemensamma avslut');
    dialog.append(element('p','Läser avslut…'),button('Stäng',close));
    try {
      const rows = await dbJson('rpc/read_group_endings',{method:'POST',body:JSON.stringify({
        p_campaign:centralCampaignId,p_before:older ? history.at(-1)?.id : null,p_limit:20
      }),signal:AbortSignal.timeout(10000)});
      if (token !== generation || next !== context() || !dialog.open || current) return;
      history = older ? history.concat(rows) : rows; more = rows.length === 20;
      historyView();
    } catch {
      if (token !== generation || next !== context() || !dialog.open || current) return;
      start('Gemensamma avslut');
      dialog.append(element('p','Kunde inte läsa avsluten.'),button('Försök igen',()=>openHistory(older)),button('Stäng',close));
    }
  }
  async function refresh(periodic=false) {
    const next = context();
    if (next !== scope) reset(next);
    if (!scope) return;
    // The host refreshes explicitly on combat completion. While it is live,
    // keep one safety read per three ticks. Never delay dismissals, access
    // checks, focus, reconnection or explicit completion notifications.
    if (periodic===true && !current && !pending.size && !dialog.open &&
        window.aleaCombatForeground?.() && lastCheck!==null && performance.now()-lastCheck<35000) return;
    if (busy) { again=true; return; }
    const token = generation;
    const valid = ()=>token===generation && next===context();
    busy = true;
    try {
      for (const id of pending) {
        await request('dismiss',id);
        if (!valid()) return;
        pending.delete(id); savePending();
      }
      if (document.hidden) return;
      const held=current;
      if (held) {
        const access=await request('access',held.id);
        if (valid() && held===current && !access) reset();
      } else if (!dialog.open) {
        const started=performance.now();
        lastCheck=null;
        const row=await request('next');
        if (!valid()) return;
        lastCheck=started;
        if (!dialog.open && row && !pending.has(row.id)) show(row);
      }
    } catch { /* Retry pending closures and reads on reconnect, focus or the next tick. */ }
    finally {
      if (token===generation) {
        busy=false;
        if (again) { again=false; void refresh(); }
      }
    }
  }
  window.aleaGroupEndings = {refresh,reset,openHistory};
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus',refresh); window.addEventListener('online',refresh);
  window.setInterval(()=>refresh(true),12000);
  refresh();
}
