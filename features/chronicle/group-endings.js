// The server returns a group projection. Acknowledgements belong to this reader and contain IDs only.
import './group-endings.css';

if (window.top === window) installGroupEndings();

function installGroupEndings() {
  const dialog = document.createElement('dialog');
  dialog.className = 'group-ending';
  dialog.setAttribute('aria-labelledby', 'groupEndingTitle');
  document.body.append(dialog);
  const date = new Intl.DateTimeFormat('sv-SE', {dateStyle:'medium',timeStyle:'short'});
  const reasons = {enemies_defeated:'Fienderna nedkämpade',party_fled:'Äventyrarna flyr',interrupted:'Striden avbröts'};
  const tiers = {gold:'Guld',silver:'Silver',bronze:'Brons'};
  let scope = '', seen = 0n, current = null, mode = '', busy = false, generation = 0;
  let history = [], more = false, opener;
  function context() {
    if (typeof centralReady === 'undefined' || !centralReady || !centralCampaignId || !activeUser()?.id) return '';
    return centralCampaignId + '/' + activeUser().id;
  }
  function reset(next = '') {
    generation++;
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
    current = null; mode = ''; busy = false; history = []; scope = next;
    try { seen = BigInt(localStorage.getItem('alea.endings/'+scope) || '0'); }
    catch { seen = 0n; }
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
    if (!dialog.open) { opener = document.activeElement; dialog.showModal(); }
    const h = element('h2', title); h.id = 'groupEndingTitle'; h.tabIndex = -1;
    dialog.replaceChildren(h); h.focus();
  }
  function acknowledge() {
    if (!current || scope !== context()) return;
    if (BigInt(current.id) <= seen) return;
    seen = BigInt(current.id);
    try { localStorage.setItem('alea.endings/'+scope, String(seen)); } catch {}
  }
  function close() {
    acknowledge(); current = null; mode = ''; dialog.close(); dialog.replaceChildren();
    if (opener?.isConnected) opener.focus();
  }
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  const title = row => row.kind === 'battle' ? 'Striden är avslutad' : 'Spelmötet är avslutat';
  function show(row) {
    if (scope !== context()) return reset();
    mode = 'detail'; current = row;
    start(title(row));
    dialog.append(element('p', date.format(new Date(row.closed))));
    if (row.kind === 'battle') {
      dialog.append(element('h3','Utgång'),element('p',reasons[row.reason] || 'Striden avslutades'));
      dialog.append(element('h3','Händelser'),element('p','Ronder: '+row.rounds+
        ' · Avgörda attacker: '+row.events.attacks+' · Avgörda parader: '+row.events.parries));
      if (row.highlights.length) {
        const list = document.createElement('ul');
        for (const h of row.highlights) {
          const verb = h.kind === 'combat.attack_resolved' ? 'anföll' : 'parerade';
          list.append(element('li','Rond '+h.round+' · '+h.actor+' '+verb+' '+h.target));
        }
        dialog.append(list);
      }
    } else if (row.message) {
      dialog.append(element('h3','Kvällens sammanfattning'),element('p',row.message));
    }
    dialog.append(element('h3',row.kind === 'battle' ? 'Stridens utmärkelser' : 'Kvällens utmärkelser'));
    if (!row.awards.length) dialog.append(element('p','Inga utdelningar.'));
    else {
      const list = document.createElement('ul');
      for (const a of row.awards) list.append(element('li',[a.recipient,a.title,tiers[a.tier]].filter(Boolean).join(' · ')));
      dialog.append(list);
    }
    dialog.append(button('Alla avslut',()=>{acknowledge();openHistory();}),button('Stäng',close));
  }
  async function read(before,limit) {
    return await dbJson('rpc/read_group_endings',{method:'POST',body:JSON.stringify({
      p_campaign:centralCampaignId,p_before:before,p_limit:limit
    }),signal:AbortSignal.timeout(10000)});
  }
  function historyView() {
    start('Gemensamma avslut');
    if (!history.length) dialog.append(element('p','Inga avslut att visa.'));
    for (const row of history) dialog.append(button(title(row)+' · '+date.format(new Date(row.closed)),()=>show(row)));
    if (more) dialog.append(button('Visa äldre avslut',()=>openHistory(true)));
    dialog.append(button('Stäng',close));
  }
  async function openHistory(older = false) {
    const next = context();
    if (scope !== next) reset(next);
    if (!next) return;
    const token = ++generation; busy = false; mode = 'history'; current = null;
    start('Gemensamma avslut');
    dialog.append(element('p','Läser avslut…'),button('Stäng',close));
    try {
      const rows = await read(older ? history.at(-1)?.id : null, 20);
      if (token !== generation || next !== context() || mode !== 'history') return;
      history = older ? history.concat(rows) : rows; more = rows.length === 20;
      historyView();
    } catch {
      if (token !== generation || next !== context() || mode !== 'history') return;
      start('Gemensamma avslut');
      dialog.append(element('p','Kunde inte läsa avsluten.'),button('Försök igen',()=>openHistory(older)),button('Stäng',close));
    }
  }
  async function refresh() {
    const next = context();
    if (next !== scope) reset(next);
    if (!scope || busy || document.hidden || document.querySelector('dialog[open]')) return;
    const token = generation;
    busy = true;
    try {
      const latest = await read(null, 12);
      if (token !== generation || next !== context() || document.querySelector('dialog[open]')) return;
      const unread = latest.filter(r=>BigInt(r.id)>seen);
      const row = seen ? unread.at(-1) : unread[0];
      if (row) show(row);
    } catch { /* Offline readers retry on focus, reconnect or the next tick. */ }
    finally { if (token === generation) busy = false; }
  }
  window.aleaGroupEndings = {refresh,reset,openHistory};
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus',refresh); window.addEventListener('online',refresh);
  window.setInterval(refresh,12000);
  refresh();
}
