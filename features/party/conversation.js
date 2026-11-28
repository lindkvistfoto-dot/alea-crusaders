import {pageSize} from './messenger.js';

const dates=new Intl.DateTimeFormat('sv-SE',{dateStyle:'long'});
const times=new Intl.DateTimeFormat('sv-SE',{hour:'2-digit',minute:'2-digit'});
function node(tag,cls,text) {
  const el=document.createElement(tag);
  el.className=cls;
  if(text!=null) el.textContent=text;
  return el;
}
function status(m) {
  if(m.recipients && m.seen===m.recipients) return 'Läst';
  if(m.recipients && m.delivered===m.recipients) return 'Levererat';
  if(m.recipients>1 && (m.delivered || m.seen)) return 'Levererat '+m.delivered+'/'+m.recipients+' · Läst '+m.seen+'/'+m.recipients;
  return 'Skickat och lagrat';
}
// A view owns its scroll window and read observations. The mailbox survives tab changes.
export function openConversation({page,notice,feedback,peer,inbox,isActive}) {
  let alive=true,busy=false,dirty=false,initial=true,older=true,firstUnread,latest=0,timer,readBusy=false;
  const messages=new Map(), rows=new Map(), confirmed=new Set();
  page.replaceChildren();
  const visible=()=>alive && isActive() && !document.hidden && page.isConnected && !page.closest('[inert]');
  const bottom=()=>page.scrollHeight-page.scrollTop-page.clientHeight<24;
  const bounds=()=>[...messages.keys()].sort((a,b)=>a-b);
  const merge=list=>{for(const m of list)messages.set(m.seq,m)};
  function makeRow(m) {
    const mine=m.sender_id===inbox.user;
    const el=node('article','party-letter'+(mine?' outgoing':''));
    const by=inbox.identity?.(m.sender_id);
    if(peer.channel==='GROUP'){
      const header=node('header','party-author');
      if(by?.portrait){const img=node('img','');img.src=by.portrait;img.alt='';header.append(img)}
      header.append(node('b','',by?.name || (mine?'Du':'Deltagare')));el.append(header);
    }
    if(m.title) el.append(node('strong','party-event-title',(m.icon_key==='award'?'✦ ':'')+m.title));
    el.append(node('p','',m.body));
    if(m.destination==='trophy-room'){
      const button=node('button','party-manage','Till Troférummet');button.type='button';
      button.onclick=()=>{window.aleaPartyCharacters?.closeParty();window.aleaPartyRail?.fold?.();window.openTrophyRoom?.()};
      el.append(button);
    }
    const meta=node('footer','party-letter-meta');
    const stamp=node('time','',times.format(new Date(m.created_at))); stamp.dateTime=m.created_at;
    meta.append(stamp);
    if(mine)meta.append(node('span','receipt',status(m)));
    el.append(meta);return el;
  }
  function render({target,stick=false}={}) {
    const prior=[...rows].find(([,el])=>el.getBoundingClientRect().bottom>page.getBoundingClientRect().top);
    const offset=prior?.[1].getBoundingClientRect().top;
    const frag=document.createDocumentFragment();
    let day='';
    for(const id of bounds()){
      const m=messages.get(id), label=dates.format(new Date(m.created_at));
      if(day!==label){frag.append(node('div','party-date',label));day=label}
      if(id===firstUnread)frag.append(node('div','party-unread','Första olästa'));
      const el=rows.get(id) || makeRow(m);
      const receipt=el.querySelector('.receipt');if(receipt)receipt.textContent=status(m);
      rows.set(id,el);frag.append(el);
    }
    if(!rows.size)frag.append(node('p','party-empty',peer.channel==='SYSTEM'?'Här visas dina systemmeddelanden.':'Inga brev ännu.'));
    page.replaceChildren(frag);
    const dest=rows.get(target);
    if(dest)page.scrollTop+=dest.getBoundingClientRect().top-page.getBoundingClientRect().top-(target===firstUnread?24:0);
    else if(stick)page.scrollTop=page.scrollHeight;
    else if(prior)page.scrollTop+=prior[1].getBoundingClientRect().top-offset;
    queueReads();
  }
  async function acknowledge() {
    if(!visible() || readBusy)return;
    const animations=page.closest('.drawer')?.getAnimations() || [];
    await Promise.all(animations.map(a=>a.finished.catch(()=>{})));
    if(!visible() || readBusy)return;
    const box=page.getBoundingClientRect(),vv=window.visualViewport;
    const top=Math.max(vv?.offsetTop || 0,box.top),floor=Math.min((vv?.offsetTop || 0)+(vv?.height || innerHeight),box.bottom);
    const ids=[];
    for(const [id,el] of rows) {
      if(!messages.get(id).unread || confirmed.has(id))continue;
      const b=el.getBoundingClientRect();
      if(b.width>0 && b.height>0 && Math.min(b.bottom,floor)-Math.max(b.top,top)>=Math.min(32,b.height*.75))ids.push(id);
      if(ids.length>=100)break;
    }
    if(!ids.length)return;
    readBusy=true;
    try{await inbox.mark(peer,ids);for(const id of ids)confirmed.add(id)}
    catch{if(alive)feedback.textContent='Läskvittot väntar på anslutning.'}
    finally{readBusy=false}
  }
  function queueReads(){clearTimeout(timer);if(visible())timer=setTimeout(acknowledge,120)}
  async function load(action='refresh'){
    if(!visible())return;
    if(busy){dirty=true;return}
    busy=true;
    try{
      await inbox.ready();
      if(!visible())return;
      const info=inbox.info(peer);
      const ids=bounds(),last=ids.at(-1),wasBottom=bottom();
      const newest=info?.latest || 0;
      if(initial || action==='jump'){
        const anchor=initial?info?.first_unread:null;
        const batch=await inbox.history(peer,anchor?{from:anchor}:{});
        if(!visible())return;
        messages.clear();rows.clear();merge(batch);
        firstUnread=initial?anchor:firstUnread;
        initial=false;older=!!anchor || batch.length>=pageSize;
        render({target:anchor,stick:!anchor});
      }else if(action==='older' && older && ids.length){
        const batch=await inbox.history(peer,{before:ids[0]});
        if(!visible())return;
        older=batch.length>=pageSize;merge(batch);render();
      }else if(newest && (!last || (newest>last && wasBottom))){
        const batch=await inbox.history(peer,last?{after:last}:{});
        if(!visible())return;
        merge(batch);render({stick:wasBottom});
      }else if(last && action==='refresh'){
        // Refresh visible outgoing receipt labels without reloading a long scrollback.
        const box=page.getBoundingClientRect();
        const outgoing=ids.filter(id=>{
          if(messages.get(id).sender_id!==inbox.user)return false;
          const r=rows.get(id).getBoundingClientRect();return r.bottom>=box.top && r.top<=box.bottom;
        });
        if(outgoing.length){
          const batch=await inbox.history(peer,{from:outgoing[0],until:outgoing.at(-1),limit:Math.min(200,ids.length)});
          if(!visible())return;
          merge(batch);render();
        }
      }
      latest=newest;
      notice.hidden=!(latest>(bounds().at(-1) || 0));
      queueReads();
    }catch{if(alive)feedback.textContent='Breven kunde inte hämtas. Försök igen.'}
    finally{busy=false;if(dirty && alive){dirty=false;void load()}}
  }
  function scroll(){
    queueReads();
    if(!busy && page.scrollTop<20 && page.scrollHeight>page.clientHeight+1 && older)void load('older');
    else if(!busy && bottom() && latest>(bounds().at(-1) || 0))void load('newer');
  }
  const refresh=()=>load();
  notice.onclick=()=>load('jump');
  page.addEventListener('scroll',scroll,{passive:true});
  document.addEventListener('visibilitychange',refresh);
  const resize=new ResizeObserver(queueReads);resize.observe(page);
  const off=inbox.listen(refresh);
  void refresh();
  return {refresh,close(){
    alive=false;off();resize.disconnect();clearTimeout(timer);notice.hidden=true;notice.onclick=null;
    page.removeEventListener('scroll',scroll);document.removeEventListener('visibilitychange',refresh);
  }};
}
