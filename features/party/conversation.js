import {neutralPortrait} from './panel.js';
import {periodTitle,sectionKey} from './inbox.js';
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
  if(m.recipients && m.delivered===m.recipients && !m.seen) return 'Levererat';
  if(m.recipients>1 && (m.delivered || m.seen)) return 'Levererat '+m.delivered+'/'+m.recipients+' · Läst '+m.seen+'/'+m.recipients;
  return 'Skickat och lagrat';
}
// A view owns its scroll window and read observations. The mailbox survives tab changes.
export function openConversation({page,notice,feedback,peer,inbox,isActive,section}) {
  let alive=true,busy=false,pending=null,initial=true,older=true,firstUnread,latest=0,latestOnOpen=0,timer,readBusy=false;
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
      const header=node('div','party-author');
      const img=node('img','');img.src=by?.portrait || neutralPortrait;img.alt='';header.append(img);
      header.append(node('b','',by?.name || (mine?'Du':'Deltagare')));el.append(header);
    }
    if (m.event_type === 'honor-granted' && m.destination === 'trophy-room' && !m.sender_id) {
      const art = node('div','party-honor-art');
      art.hidden = true;
      el.append(art);
      window.ArcaneAwardRenderer?.mountGrantedMessage(art, m.event_ref).catch(() => {});
    }
    if(m.title) el.append(node('strong','party-event-title',(m.icon_key==='award'?'✦ ':'')+m.title));
    el.append(node('p','',m.body));
    if(m.destination==='trophy-room'){
      const button=node('button','party-manage','Till Troférummet');button.type='button';
      button.onclick=()=>{window.aleaPartyCharacters?.closeParty();window.aleaPartyRail?.fold?.();window.openTrophyRoom?.()};
      el.append(button);
    }
    const meta=node('div','party-letter-meta');
    const stamp=node('time','',times.format(new Date(m.created_at))); stamp.dateTime=m.created_at;
    meta.append(stamp);
    if(mine)meta.append(node('span','receipt',status(m)));
    el.append(meta);return el;
  }
  function render({target,stick=false}={}) {
    const viewport=page.getBoundingClientRect();
    const prior=[...rows].find(([,el])=>{
      const box=el.getBoundingClientRect();
      return box.bottom>viewport.top && box.top<viewport.bottom;
    });
    const offset=prior?.[1].getBoundingClientRect().top;
    const frag=document.createDocumentFragment();
    let day='',period;
    for(const id of bounds()){
      const m=messages.get(id), label=dates.format(new Date(m.created_at));
      const group=sectionKey(m),newPeriod=group!==period;
      if(newPeriod){frag.append(node('div','party-period',periodTitle(m)));period=group}
      const sameDate=newPeriod && m.period==='meeting' && m.session_date && dates.format(new Date(m.session_date+'T12:00:00'))===label;
      if(day!==label && !sameDate){frag.append(node('div','party-date',label));}
      day=label;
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
      const y1=Math.max(top,b.top), y2=Math.min(floor,b.bottom);
      if(!b.width || !b.height || y2-y1<Math.min(32,b.height*.75))continue;
      const x=b.left+b.width/2, y=(y1+y2)/2,root=el.getRootNode();
      if(root.host && document.elementFromPoint(x,y)!==root.host)continue;
      if(el.contains(root.elementFromPoint(x,y)))ids.push(id);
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
    if(busy){
      if(action==='jump' || !pending)pending=action;
      return;
    }
    busy=true;
    try{
      await inbox.ready();
      if(!visible())return;
      const info=inbox.info(peer);
      const ids=bounds(),last=ids.at(-1),wasBottom=bottom();
      const newest=info?.latest || 0;
      if(initial || action==='jump'){
        if(initial)latestOnOpen=newest;
        const anchor=initial?(section?.first_unread || section?.first_seq || info?.first_unread):null;
        const [prefix,batch]=await Promise.all([
          anchor?inbox.history(peer,{before:anchor}):[],
          inbox.history(peer,anchor?{from:anchor}:{})
        ]);
        if(!visible())return;
        messages.clear();rows.clear();merge(prefix);merge(batch);
        firstUnread=initial?(section?section.first_unread:info?.first_unread):firstUnread;
        initial=false;older=(anchor?prefix:batch).length>=pageSize;
        render({target:anchor,stick:!anchor});
      }else if(action==='older' && older && ids.length){
        const batch=await inbox.history(peer,{before:ids[0]});
        if(!visible())return;
        older=batch.length>=pageSize;merge(batch);render();
      }else if(newest && (!last || (newest>last && wasBottom))){
        const batch=await inbox.history(peer,last?{after:last}:{});
        if(!visible())return;
        merge(batch);render({stick:wasBottom && last===latest});
      }else if(last && action==='refresh'){
        // A session change can also rename the visible interval.
        const box=page.getBoundingClientRect();
        const displayed=ids.filter(id=>{
          const r=rows.get(id).getBoundingClientRect();return r.bottom>=box.top && r.top<=box.bottom;
        });
        if(displayed.length){
          const batch=await inbox.history(peer,{from:displayed[0],until:displayed.at(-1),limit:Math.min(200,ids.length)});
          if(!visible())return;
          const relabel=batch.some(m=>periodTitle(m)!==periodTitle(messages.get(m.seq) || {}));
          merge(batch);
          if(relabel)render();
          for(const m of batch){
            const receipt=rows.get(m.seq)?.querySelector('.receipt');
            if(receipt)receipt.textContent=status(m);
          }
        }
      }
      latest=newest;
      notice.hidden=!(latest>(bounds().at(-1) || 0));
      notice.textContent=section && latest<=latestOnOpen?'Till senaste brevet ↓':'Nya meddelanden ↓';
      queueReads();
    }catch{if(alive)feedback.textContent='Breven kunde inte hämtas. Försök igen.'}
    finally{busy=false;if(pending && alive){const action=pending;pending=null;void load(action)}}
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
  return {refresh,showLatest:()=>load('jump'),close(){
    alive=false;off();resize.disconnect();clearTimeout(timer);notice.hidden=true;notice.onclick=null;
    page.removeEventListener('scroll',scroll);document.removeEventListener('visibilitychange',refresh);
  }};
}
