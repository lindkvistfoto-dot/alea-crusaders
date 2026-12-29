import {node,button} from './panels.js';
import styles from './media.css?inline';

// Only these loops can be persisted by the campaign soundboard. One-shots
// use its combat cue channel, including configured sounds from the registry.
const loops=new Set(['rain','wind','cave','tavern','forest','water','ruins','crypt','fire','night'].map(k=>'ambience.'+k));
const effects=new Set(['ambience.thunder','ambience.door','ambience.ghost','ambience.battle','magic.fire','magic.heal',
  'dice.roll','dice.land','melee.swing','melee.hit','melee.parry','melee.miss','melee.fumble','magic.cast','magic.success','magic.fail','magic.antimagic']);
export function soundChoices(audio,background){
  return (audio?.cues?.()||[]).filter(({cue_key:key,enabled,asset_path})=>key&&enabled!==false&&
    (background?loops.has(key):!loops.has(key)&&(effects.has(key)||asset_path)))
    .map(({cue_key:key,title})=>[key,title||key]);
}

function select(doc,label){
  const el=node(doc,'select');
  el.setAttribute('aria-label',label);
  return el;
}
function tabIcon(doc,index){
  const paths=[
    'M3 5h13v14H3z M16 10l5-3v10l-5-3z',
    'M9 17V6l11-2v11 M9 17a3 3 0 1 1-3-3h3 M20 15a3 3 0 1 1-3-3h3',
    'M3 10v4 M7.5 6v12 M12 3v18 M16.5 7v10 M21 10v4',
    'M3 6h7l2 2h9v12H3z M3 11h18'
  ];
  const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg'),path=doc.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',paths[index]);svg.append(path);return svg;
}
// Do not rebuild an open menu on each board refresh.
function options(el,items,empty,preferred){
  const signature=JSON.stringify([items,empty]);
  if(el.optionsKey===signature)return;
  el.optionsKey=signature;
  const previous=el.value;
  el.replaceChildren(...(items.length?items:[['',empty]]).map(([id,title])=>{
    const option=node(el.ownerDocument,'option',title);
    option.value=id;
    return option;
  }));
  el.disabled=!items.length;
  const id=previous||preferred;
  if(items.some(([value])=>id===value))el.value=id;
}

export function mountMedia(root,v,ui){
  const doc=root.ownerDocument,win=doc.defaultView,urls=win.URL;
  const cancelTimer=win.clearInterval.bind(win);
  const campaign=v.campaign;
  const current=()=>!destroyed&&v?.gm&&v.campaign===campaign&&ui.current()===v;
  const row=()=>node(doc,'div',null,'olm-row');
  const deck=node(doc,'div',null,'olm-deck'),bar=row(),shared=row(),local=row();
  const status=node(doc,'span',null,'olm-state');
  status.setAttribute('role','status');
  const tabs=['Video / foto','Ljudspår','Ljudeffekt'];
  let destroyed=false,tab=0,pending=false,revision=0;
  ui.css(styles);
  const buttons=tabs.map((title,i)=>button(doc,title,()=>{
    if(!current())return;
    if(tab!==i)closeViewer();
    tab=i;render();
  }));
  const files=button(doc,'Lokala filer',()=>{
    if(!current())return;
    channels[tab].local=!channels[tab].local;
    closeViewer();render();
  },'Växla mellan kampanjen och privata filer på den här datorn');
  bar.setAttribute('role','group');bar.setAttribute('aria-label','Mediespelare');
  [...buttons,files].forEach((el,i)=>el.append(tabIcon(doc,i)));
  bar.append(...buttons,files);
  const rooms=select(doc,'Rum'),items=select(doc,'Film eller bild');
  const gallery=()=>current()&&!v.encounter?window.aleaExplorerGallery?.olympus?.(campaign,v.map?.id):null;
  rooms.onchange=()=>{gallery()?.select(rooms.value);render();};
  const poster=ui.room?node(doc,'canvas'):null;
  let painted;
  function showPoster(g,item){
    if(!poster)return;
    const key=item&&JSON.stringify([g.room,item.id,g.posterRevision]);
    if(key&&painted===key||!key&&poster.hidden)return;
    painted=null;poster.hidden=true;poster.width=0;
    if(item&&g.paintPoster?.(item.id,poster)){
      poster.setAttribute('role','img');poster.setAttribute('aria-label',item.title);
      poster.hidden=false;painted=key;
    }
  }
  items.onchange=render;
  const preview=button(doc,'Granska',()=>present('preview'),'Öppna i kartfönstret för SL');
  const share=button(doc,'Dela',()=>present(share.dataset.action));
  const frame=button(doc,'Visa i ram',()=>present('frame'));
  const full=button(doc,'Helbild',()=>present('full'),'Visa i helbild för spelarna. Varje spelare startar filmen själv.');
  const track=select(doc,'Miljöljud'),cue=select(doc,'Ljudeffekt');
  const listen=button(doc,'Provlyssna',()=>sound('listen'),'Bara du hör provet');
  const play=button(doc,'Spela för alla',()=>sound('play'));
  const stop=button(doc,'Stoppa',()=>sound('stop'),'Stoppa miljöljudet för hela kampanjen');
  play.className=full.className='olm-primary';
  const channels=tabs.map((name,i)=>privateChannel(i,name));
  const viewer=node(doc,'dialog',null,'olm-view');
  viewer.setAttribute('aria-label','Privat visning');
  const video=node(doc,'video'),image=node(doc,'img');
  video.controls=true;video.playsInline=true;
  viewer.append(button(doc,'Stäng',()=>viewer.close()),video,image);
  viewer.onclose=()=>{if(!viewer.open)resetViewer();};
  deck.append(bar,shared,local,status,viewer);
  root.append(deck);
  let mode;
  function render(){
    if(destroyed)return;
    const channel=channels[tab],privateMode=channel.local;
    const next=privateMode?'local'+tab:'shared'+tab;
    if(next!==mode){
      buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(tab===i)));
      files.setAttribute('aria-pressed',String(privateMode));
      shared.hidden=privateMode;local.hidden=!privateMode;
      channels.forEach((c,i)=>c.el.hidden=i!==tab);
      showPoster();
      if(!privateMode)shared.replaceChildren(...(tab===0?[...(poster?[poster]:[rooms]),items,preview,share,frame,full]:
        tab===1?[track,listen,play,stop]:[cue,listen,play]));
      mode=next;
    }
    if(privateMode){
      status.textContent='Privat · bara på SL:s dator';
      channel.paint();return;
    }
    if(tab===0){
      const source=gallery();
      const g=source&&ui.room&&source.room!==ui.room()?null:source;
      options(rooms,g?.rooms||[],'Inga rum');
      if(g?.room)rooms.value=g.room;
      options(items,g?.items.map(r=>[r.id,(r.film?'Film · ':'Bild · ')+r.title])||[],
        g?.loading?'Hämtar…':'Inga bilder eller filmer');
      const item=g?.items.find(i=>i.id===items.value);
      showPoster(g,item);
      share.textContent=item?.visible?'Sluta dela':'Dela';
      share.dataset.action=item?.visible?'revoke':'share';
      preview.disabled=share.disabled=!item||item.busy||pending;
      frame.disabled=full.disabled=share.disabled||!item?.visible;
      status.textContent=source&&!g?'Välj rummet i äventyrsboken för att hämta dess media.':!g?'Dela bilder och filmer under utforskning. Lokala filer kan visas privat även i strid.':g.failed?'Kunde inte läsa rumsgalleriet.':
        !item?'Välj ett rum med bilder eller filmer.':!item.visible?'Endast SL · dela först för att visa.':
        item.film?'Delad · spelarna startar filmen själva.':'Delad med spelarna';
      return;
    }
    const bg=tab===1,menu=bg?track:cue,state=window.aleaSoundboard?.snapshot?.();
    const available=current()&&state?.campaign===campaign;
    const choices=soundChoices(window.aleaAudio,bg);
    options(menu,choices,'Inga ljud',available&&state.ambience);
    listen.disabled=!current()||menu.disabled;
    play.disabled=!available||state.busy||pending||menu.disabled;
    stop.disabled=!available||state.busy||pending||!state.ambience;
    status.textContent=!available?'Väntar på kampanjens ljudbord…':!choices.length?'Inga ljud tillgängliga i registret.':bg?
      'Miljöljud · '+(choices.find(([id])=>id===state.ambience)?.[1]||(state.ambience?'Aktivt':'Av')):
      'Engångsljud · varje spelare styr sin volym';
  }

  async function run(task,message){
    if(pending||!current())return;
    const token=++revision,owner=v;
    pending=true;render();
    try{
      const ok=await task();
      if(token===revision&&current()&&v===owner&&message)
        ui.notify(ok?message:'Kunde inte dela ändringen. Kontrollera anslutningen och försök igen.');
    }catch{
      if(token===revision&&current()&&v===owner)ui.notify('Medieåtgärden misslyckades.');
    }finally{
      if(token===revision){pending=false;render();}
    }
  }
  function present(action){
    const g=gallery(),id=items.value;
    if(!g||rooms.value!==g.room||ui.room&&ui.room()!==g.room||!id)return render();
    const msg={share:'Delad med spelarna.',revoke:'Delningen är avslutad.',frame:'Visas i spelarnas ram.',full:'Helbild skickad till spelarna.'};
    const result=run(()=>g.run(action,id),msg[action]);
    if(action==='preview')ui.showMap?.();
    return result;
  }
  function sound(action){
    if(!current())return;
    const bg=tab===1,key=(bg?track:cue).value,board=window.aleaSoundboard,audio=window.aleaAudio;
    if(action!=='stop'&&!soundChoices(audio,bg).some(([id])=>id===key))return render();
    audio?.unlock?.();
    if(action==='listen'){
      if(!audio?.play(key))ui.notify('Kontrollera att ljudet är påslaget.');
      return;
    }
    const state=board?.snapshot?.();
    if(state?.campaign!==campaign||state.busy)return render();
    if(bg)return run(()=>board.writeAmbience(action==='stop'?null:key),
      action==='stop'?'Miljöljudet stoppat.':'Miljöljud skickat till spelarna.');
    return run(async()=>{
      // broadcastCue excludes the sender. Let the regular mixer handle local mute.
      const sent=await board.broadcastCue(key);
      if(sent&&current()&&board.snapshot().campaign===campaign)audio.play(key);
      return sent;
    },'Ljudeffekt skickad till spelarna.');
  }

  function unload(player){
    player.pause();player.removeAttribute('src');player.load();
  }
  function resetViewer(){
    unload(video);image.removeAttribute('src');
  }
  function closeViewer(){
    if(viewer.open)viewer.close();
    if(video.hasAttribute('src')||image.hasAttribute('src'))resetViewer();
  }
  function start(player){
    player.play().catch(error=>{
      if(current()&&error.name!=='AbortError')ui.notify('Filen kunde inte spelas. Kontrollera formatet.');
    });
  }
  function privateChannel(index,name){
    const el=row(),list=[],picker=node(doc,'input'),menu=select(doc,name+' · lokala filer');
    local.append(el);
    const audio=index?node(doc,'audio'):null;
    const selected=()=>list.find(entry=>entry.url===menu.value);
    const add=button(doc,'+ Filer',()=>{if(current())picker.click();});
    const show=button(doc,index?'Spela':'Öppna',()=>{
      const entry=selected();
      if(!entry||!current())return;
      if(audio){
        if(index===2)audio.currentTime=0;
        start(audio);return;
      }
      image.hidden=!entry.photo;video.hidden=entry.photo;
      viewer.showModal();
      if(entry.photo){image.alt=entry.name;image.src=entry.url;}
      else{video.src=entry.url;start(video);}
    });
    const remove=button(doc,'Ta bort',()=>{
      const entry=selected();
      if(!entry||!current())return;
      list.splice(list.indexOf(entry),1);
      paint();
      urls.revokeObjectURL(entry.url);
    },'Ta bort från den privata listan');
    picker.type='file';picker.multiple=true;picker.hidden=true;
    picker.accept=index?'audio/*,.wav,.mp3,.ogg,.flac,.m4a':'video/*,.mp4,.webm,.mov,.m4v,image/jpeg,image/png,image/webp,image/gif,image/avif';
    picker.onchange=()=>{
      if(!current()||tab!==index)return;
      const before=list.length;
      for(const file of picker.files){
        const photo=/^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)||(!file.type&&/\.(jpe?g|png|webp|gif|avif)$/i.test(file.name));
        const sound=file.type.startsWith('audio/')||(!file.type&&/\.(wav|mp3|ogg|flac|m4a)$/i.test(file.name));
        const film=file.type.startsWith('video/')||(!file.type&&/\.(mp4|webm|mov|m4v)$/i.test(file.name));
        if(index?!sound:!photo&&!film)continue;
        list.push({url:urls.createObjectURL(file),name:file.name,photo});
      }
      if(list.length-before!==picker.files.length)ui.notify('Någon fil hade fel format för den här fliken.');
      picker.value='';
      paint(list[before]?.url);
    };
    menu.onchange=()=>paint();
    el.append(picker,menu,add,show,remove);
    if(audio){
      audio.controls=true;audio.preload='metadata';audio.loop=index===1;
      audio.onplay=()=>buttons[index].classList.add('olm-playing');
      audio.onpause=()=>buttons[index].classList.remove('olm-playing');
      audio.setAttribute('aria-label',name+' · privat uppspelning');
      el.append(audio);
    }
    function paint(value){
      options(menu,list.map(e=>[e.url,e.name]),'Välj lokala filer');
      if(value)menu.value=value;
      const entry=selected();
      show.disabled=remove.disabled=!entry;
      if(audio&&audio.getAttribute('src')!==(entry?.url||null)){
        if(entry)audio.src=entry.url;
        else unload(audio);
      }
    }
    function clear(){
      if(audio)unload(audio);
      for(const entry of list)urls.revokeObjectURL(entry.url);
      list.length=0;picker.value='';menu.replaceChildren();
    }
    return {el,paint,clear,local:false,hasFiles:()=>list.length>0};
  }
  function update(next){
    if(!next?.gm||next.campaign!==campaign)return destroy();
    v=next;render();
  }
  function destroy(){
    if(destroyed)return;
    destroyed=true;revision++;
    cancelTimer(timer);
    closeViewer();channels.forEach(c=>c.clear());deck.remove();
  }
  // Existing playback and gallery updates can arrive between map renders.
  const timer=win.setInterval(()=>{if(current()&&!channels[tab].local)render();},1000);
  render();
  return {update,destroy,hasPrivateFiles:()=>channels.some(channel=>channel.hasFiles())};
}
