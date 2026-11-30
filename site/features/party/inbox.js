import {neutralPortrait} from './panel.js';
import {pageSize} from './messenger.js';

const date=new Intl.DateTimeFormat('sv-SE',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const time=new Intl.DateTimeFormat('sv-SE',{hour:'2-digit',minute:'2-digit'});
export function periodTitle(row) {
  if(row.period==='before')return 'Före första spelmötet';
  if(row.period==='after')return row.has_next?'Mellan spelmöte '+row.meeting_number+' och '+(Number(row.meeting_number)+1):'Efter spelmöte '+row.meeting_number;
  if(row.period!=='meeting')return 'Tidigare kommunikation';
  const title=row.meeting_title && row.meeting_title!=='Spelmöte'?row.meeting_title:'Spelmöte '+row.meeting_number;
  return row.session_date?title+' · '+date.format(new Date(row.session_date+'T12:00:00Z')):title;
}
export const sectionKey=row=>[row.period,row.period_session || ''].join('/');
export function correspondent(inbox,id) {
  return inbox.identity?.(id) || {owner:id,name:id==='GROUP'?'Följet':id==='SYSTEM'?'System':'Tidigare deltagare',
    channel:['GROUP','SYSTEM'].includes(id)?id:undefined};
}

export function openInbox({page,inbox,state,onSection,isActive}){
  let alive=true,loading=false,again=false,hasMore=false,failed=false;
  let count=state.count || pageSize;
  const more=document.createElement('button');
  more.type='button';more.className='party-more';more.textContent='Visa äldre avsnitt';
  more.onclick=()=>{if(!loading){if(!failed)count+=pageSize;void refresh()}};
  const rowId=row=>row.room+'/'+sectionKey(row);
  function draw(rows){
    const top=page.scrollTop,box=page.getBoundingClientRect();
    const first=[...page.querySelectorAll('[data-section]')].find(n=>n.getBoundingClientRect().bottom>box.top);
    const oldAnchor=first && {id:first.dataset.section,offset:first.getBoundingClientRect().top-box.top};
    const fragment=document.createDocumentFragment();let period;
    for(const row of rows){
      const key=sectionKey(row);
      if(period!==key){
        const heading=document.createElement('h3');heading.className='party-period';heading.textContent=periodTitle(row);
        fragment.append(heading);period=key;
      }
      const peer=correspondent(inbox,row.kind==='DM'?row.peer:row.kind);
      const button=document.createElement('button');button.className='party-section';button.type='button';button.dataset.section=rowId(row);
      const img=document.createElement('img');img.src=peer.portrait || neutralPortrait;img.alt='';
      const name=document.createElement('b');name.textContent=peer.name;
      const preview=document.createElement('span');preview.className='party-excerpt';preview.textContent=row.preview;
      const when=document.createElement('time');when.dateTime=row.last_time;when.textContent=time.format(new Date(row.last_time));when.title=new Date(row.last_time).toLocaleString('sv-SE');
      const total=document.createElement('small');total.textContent=row.letters===1?'1 brev':row.letters+' brev';
      button.append(img,name,when,preview,total);
      if(row.unread){
        button.classList.add('unread');const badge=document.createElement('span');badge.className='party-badge';
        badge.textContent=row.unread;badge.setAttribute('aria-label',row.unread+' olästa');button.append(badge);
      }
      button.onclick=()=>{state.top=page.scrollTop;state.count=count;onSection(peer,row)};
      fragment.append(button);
    }
    if(!rows.length){const empty=document.createElement('p');empty.textContent='Inga brev i kampanjen ännu.';fragment.append(empty)}
    if(hasMore)fragment.append(more);
    page.replaceChildren(fragment);
    if(state.restore){page.scrollTop=state.top || 0;state.restore=false}
    else if(oldAnchor && top>0){
      const anchor=[...page.querySelectorAll('[data-section]')].find(n=>n.dataset.section===oldAnchor.id);
      page.scrollTop=anchor?page.scrollTop+anchor.getBoundingClientRect().top-box.top-oldAnchor.offset:top;
    }
  }
  async function refresh(){
    if(!alive || !isActive() || document.hidden)return;
    if(loading){again=true;return}
    loading=true;
    try{
      const list=[];
      while(list.length<count+1){
        const take=Math.min(100,count+1-list.length);
        const chunk=await inbox.sections(list.length,take);
        if(!alive || !isActive())return;
        list.push(...chunk);
        if(chunk.length<take)break;
      }
      failed=false;more.textContent='Visa äldre avsnitt';hasMore=list.length>count;draw(list.slice(0,count));
    }catch{if(alive){failed=true;more.textContent='Hämta inkorgen igen';page.replaceChildren(more)}}
    finally{loading=false;if(again && alive){again=false;void refresh()}}
  }
  const off=inbox.listen(refresh);
  document.addEventListener('visibilitychange',refresh);
  void refresh();
  return {refresh,close(){alive=false;off();document.removeEventListener('visibilitychange',refresh)}};
}
