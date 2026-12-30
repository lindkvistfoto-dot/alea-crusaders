import {button,node} from './panels.js';
import {inspectRoom,readManuscript,roomIndex} from './manuscript.js';
import {readEvents} from './moirai.js';
import {mountMedia} from './media.js';
import styles from './book.css?inline';

function appendEvents(doc,part,events){
  for(const event of events){
    const fields=[['Läs högt',event.readAloud],['Sammanfattning',event.summary],['Utlösare · endast SL',event.trigger]];
    if(!fields.some(([,value])=>value))continue;
    const entry=node(doc,'details');
    entry.dataset.id=event.id;
    entry.append(node(doc,'summary',event.name));
    for(const [label,value] of fields)if(value)entry.append(node(doc,'h3',label),node(doc,'p',value));
    part.append(entry);
  }
}

export function mountBook(root,ctx){
  const doc=root.ownerDocument,win=doc.defaultView,{v}=ctx.control;
  const sheets=[];
  let destroyed=false,previous,menuKey,toastTimer,media,lastRoom;
  const live=()=>!destroyed&&ctx.live()&&v.gm;
  function css(value){
    const sheet=node(doc,'style',value);
    sheets.push(sheet);doc.head.append(sheet);
  }
  css(styles);
  root.className='ob';
  const header=node(doc,'header'),name=node(doc,'strong','OLYMPUS'),map=node(doc,'span');
  header.append(name,node(doc,'span','Äventyrsbok · Endast SL','ob-label'),map,
    button(doc,'Till kartan',ctx.returnToMap),button(doc,'Stäng',ctx.close));
  const index=node(doc,'nav'),filter=node(doc,'input'),rooms=node(doc,'div',null,'ob-rooms');
  filter.type='search';filter.placeholder='Sök rum';filter.setAttribute('aria-label','Sök rum');
  index.setAttribute('aria-label','Rum på kartan');
  index.append(node(doc,'h2','Rum'),filter,rooms);
  const book=node(doc,'article',null,'ob-book'),side=node(doc,'aside',null,'ob-media');
  const mediaTitle=node(doc,'h2','Media och ljud'),mediaRoom=node(doc,'p');
  side.append(mediaTitle,mediaRoom);
  const toast=node(doc,'output');toast.setAttribute('role','status');toast.hidden=true;
  root.append(header,index,book,side,toast);

  function notify(message){
    if(!live())return;
    toast.textContent=message;toast.hidden=false;
    win.clearTimeout(toastTimer);toastTimer=win.setTimeout(()=>toast.hidden=true,5000);
  }
  async function pick(id){
    if(!live())return;
    try{
      const task=inspectRoom(v,id);
      update();
      await task;
      if(live())update();
    }catch{notify('Det gick inte att öppna rummet.');}
  }
  function update(){
    if(!live())return;
    const {areas,selected}=roomIndex(v);
    const id=selected?.id,query=filter.value.trim().toLocaleLowerCase('sv');
    const mapName=(v.encounter&&v.separateBoard?.map||v.map).name;
    if(map.textContent!==mapName)map.textContent=mapName;
    const key=JSON.stringify([areas.map(a=>[a.id,a.name]),query,!!v.encounter]);
    const rebuild=key!==menuKey;
    if(rebuild){
      menuKey=key;rooms.replaceChildren();
      for(const area of areas){
        const label=area.name||'Rum';
        if(!label.toLocaleLowerCase('sv').includes(query))continue;
        const item=button(doc,label,()=>pick(area.id));
        item.dataset.id=area.id;
        item.disabled=!!v.encounter;
        rooms.append(item);
      }
      if(!rooms.children.length)rooms.append(node(doc,'p',query?'Inga träffar.':'Inga rum på kartan.'));
    }
    const room=id?readManuscript():null;
    const events=room&&selected.location_id&&room.sections.some(s=>s.title==='Händelser')
      ?readEvents(v,selected.location_id):null;
    const signature=JSON.stringify([id,room,events,!!v.encounter]);
    if(previous!==signature||rebuild){
      for(const el of rooms.querySelectorAll('button')){
        el.setAttribute('aria-current',el.dataset.id===id?'true':'false');
        if(el.dataset.id===id&&!query)el.scrollIntoView({block:'nearest'});
      }
    }
    if(previous!==signature){
      previous=signature;
      const keep=lastRoom===id&&!!room;
      const scroll=keep?book.scrollTop:0;
      const opened=keep?Array.from(book.querySelectorAll('details[open]'),el=>el.dataset.id):[];
      lastRoom=id;
      const title=room?.title||selected?.name;
      mediaRoom.textContent=title||'Välj ett rum för bilder och film.';
      book.replaceChildren(node(doc,'small','Rumsbeskrivning'),node(doc,'h1',title||'Äventyrsbok'));
      if(!room)book.append(node(doc,'p',id?'Väntar på rumstexten…':v.encounter?
        'Välj rum på utforskningskartan när striden är över.':'Välj ett rum här eller på kartan för att läsa texten.'));
      else if(!room.sections.length)book.append(node(doc,'p','Rummet saknar anteckningar.'));
      else for(const section of room.sections){
        const part=node(doc,'section');
        if(/^(Beskrivning|Läs högt)/.test(section.title))part.className='ob-description';
        part.append(node(doc,'h2',section.title),node(doc,'p',section.text));
        if(section.title==='Händelser'&&events)appendEvents(doc,part,events);
        book.append(part);
      }
      if(opened.length)for(const el of book.querySelectorAll('details'))el.open=opened.includes(el.dataset.id);
      book.scrollTop=scroll;
    }
    media?.update(v);
  }
  function destroy(){
    destroyed=true;win.clearTimeout(toastTimer);
    media?.destroy();
    for(const sheet of sheets)sheet.remove();
    root.replaceChildren();
  }
  try{
    filter.oninput=update;
    media=mountMedia(side,v,{css,notify,showMap:ctx.returnToMap,current:()=>live()?v:null,
      room:()=>live()?roomIndex(v).selected?.id:null});
    update();
    return {update,check:update,destroy};
  }catch(error){destroy();throw error;}
}
