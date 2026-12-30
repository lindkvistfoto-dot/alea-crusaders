// One gallery for both roles. Selection and presentation windows belong to this client.
const root=document.getElementById('explorerGallery');
const page=document.getElementById('mapPage');
const holder=root.closest('aside');
const work=holder.closest('.mapworkarea');
const artNames=['COMPASS','ICON_MAP','ICON_GROUP'];
const btn=(action,label,body='')=>'<button type="button" data-do="'+action+'" aria-label="'+label+'">'+body+'</button>';
const icon=key=>'<i class="eg-icon" data-art="'+key+'" aria-hidden="true"></i>';
const television='<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="13" rx="2"/><path d="M8 21h8m-4-3v3"/></svg>';
const fullscreen='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg>';
root.innerHTML='<div class="eg-heading"><span class="eg-eyebrow">ALEA CRUSADERS</span><h3></h3></div>'+
 '<section class="eg-location"><label class="eg-room-picker"><span>Bilder per rum</span><select aria-label="Välj rum för bilder"></select></label>'+
 btn('add-image','Lägg till bild i rummet','+ Lägg till bild')+
 '<figure class="eg-stage" aria-label="Delningsram" hidden>'+btn('full','Öppna bilden i helskärm','<img alt="" hidden><span class="eg-empty"></span>')+'</figure>'+
 '<div class="eg-room-thumbs eg-thumbs"></div><p class="eg-no-room"></p>'+
 '<p class="eg-presented" hidden>Visas av SL</p>'+
 '<p class="eg-result" role="status"></p></section>'+
 '<section class="eg-nav"><h4>'+icon('ICON_MAP')+'Karta / Struktur'+btn('info','Om kartvisning','i')+'</h4>'+
 '<p class="eg-info" hidden>Följ gruppens karta eller studera en delad karta på egen hand. Spelledaren kan samla gruppen igen.</p>'+
 '<div class="eg-modes">'+btn('follow','Följer gruppen',icon('ICON_GROUP')+'<span>Följer gruppen</span>')+btn('free','Fri kartvisning',icon('COMPASS')+'<span>Fri kartvisning</span>')+'</div>'+
 '<label class="eg-picker"><span></span><select aria-label="Välj delad karta eller struktur"></select></label></section>';
const $=s=>root.querySelector(s);
const control=id=>$('[data-do="'+id+'"]');
const mainImage=$('.eg-stage img'),empty=$('.eg-empty'),picker=$('.eg-picker select'),roomPicker=$('.eg-room-picker select'),strip=$('.eg-room-thumbs');
const dialog=document.createElement('dialog');
dialog.className='explorer-image-viewer';dialog.setAttribute('aria-label','Helbild');
dialog.innerHTML='<button type="button" aria-label="Stäng helbild">Stäng</button><img alt="">';
document.body.append(dialog);
const fullImage=dialog.querySelector('img');
const player=document.createElement('video'),playStatus=document.createElement('p');
player.controls=true;player.playsInline=true;player.hidden=true;
playStatus.className='eg-play-status';playStatus.setAttribute('role','status');playStatus.hidden=true;
dialog.append(player,playStatus);
let clipRequest=null,clipUrl='';
function stopClip(){
 clipRequest?.abort();clipRequest=null;
 player.onerror=null;player.pause();
 if(player.hasAttribute('src')){player.removeAttribute('src');player.load();}
 player.removeAttribute('poster');
 if(clipUrl)URL.revokeObjectURL(clipUrl);
 clipUrl='';player.hidden=true;playStatus.hidden=true;fullImage.hidden=false;
 dialog.setAttribute('aria-label','Helbild');
}
async function clipBlob(id,poster,signal){
 const body=JSON.stringify({p_campaign:centralCampaignId,p_clip:id,p_poster:poster});
 const request=accept=>authFetch('/rest/v1/rpc/read_location_clip',{
  method:'POST',body,signal,cache:'no-store',headers:dbHeaders({Accept:accept})
 });
 let res=await request('application/octet-stream');
 // Older REST configurations may only offer JSON for bytea.
 if(res.status===406)res=await request('application/json');
 if(!res.ok)throw Error('Kunde inte hämta filmen.');
 let bytes;
 if(res.headers.get('content-type')?.includes('application/json')){
  const hex=await res.json();
  if(!hex?.startsWith('\\x')||hex.length%2)throw Error('Filmen är inte tillgänglig.');
  bytes=new Uint8Array((hex.length-2)/2);
  for(let i=0;i<bytes.length;i++)bytes[i]=parseInt(hex.slice(2+2*i,4+2*i),16);
 }else bytes=await res.arrayBuffer();
 if(!bytes.byteLength)throw Error('Filmen är inte tillgänglig.');
 return new Blob([bytes],{type:poster?'image/jpeg':'video/mp4'});
}
async function showMedia(row,url,play=false){
 stopClip();
 dialog.setAttribute('aria-label',row.source==='clip'?row.title:'Helbild');
 if(!dialog.open)dialog.showModal();
 if(row.source!=='clip'){fullImage.src=url;fullImage.alt=row.title||'Bild';return;}
 fullImage.hidden=true;player.hidden=false;player.poster=url;player.setAttribute('aria-label',row.title);
 playStatus.textContent='Hämtar film …';playStatus.hidden=false;
 const request=clipRequest=new AbortController();
 const valid=()=>request===clipRequest&&dialog.open;
 const failed=()=>{if(valid()){playStatus.textContent='Filmen kunde inte spelas upp. Stäng och försök igen.';playStatus.hidden=false;}};
 try{
  const blob=await clipBlob(row.picture,false,request.signal);
  if(!valid())return;
  player.onerror=failed;
  player.src=clipUrl=URL.createObjectURL(blob);playStatus.hidden=true;
  // A remote presentation never starts sound. Native controls remain available on mobile.
  if(play)await player.play().catch(()=>{});
 }catch{failed();}
}
dialog.querySelector('button').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
dialog.onclose=()=>{
 if(dialog.open)return;
 stopClip();
 fullImage.removeAttribute('src');
 const fallback=control('full').disabled?null:control('full');
 if(!root.hidden)(returnFocus?.isConnected?returnFocus:fallback)?.focus({preventScroll:true});
 returnFocus=null;fullscreenThumb=null;
};
let scope='',roomKey='',roomRows=[],selected='',shown='',pendingRoom=false;
let menuKey='',thumbKey='',busyRoom=false,artLoading=false,artReady=false,artRetry=0;
const media=new Map();
let galleryAreaId='', mapAreaId='', mapKey='', roomMenuKey='', roomRequest=0;
let galleryFailed=false,posterRevision=0;
let presented=null, requestedWindow='', windowValid=null, returnFocus=null, previewRequest=0;
let fullscreenThumb=null;
const pending=new Map();
const extra=()=>presented&&!roomRows.some(r=>r.id===presented.id)?presented:null;
const rows=()=>[...roomRows,...(extra()?[presented]:[])];
const manage=()=>adventureCanManage() && !!activeUser();
const rooms=()=>campaignMapAreas.filter(a=>manage()||a.status==='explored');
const area=()=>rooms().find(a=>a.id===galleryAreaId);
const usable=()=>!root.hidden && !page.classList.contains('hidden') && !holder.classList.contains('in-battle') && !work.classList.contains('encounter-active');
function forget(id,entry){
 media.delete(id);
 if(entry.url)URL.revokeObjectURL(entry.url);
}
function release(){
 roomRequest++;previewRequest++;pending.clear();galleryAreaId='';mapAreaId='';mapKey='';roomMenuKey='';galleryFailed=false;
 for(const [id,entry] of media)forget(id,entry);
 if(dialog.open)dialog.close();
 presented=null;requestedWindow='';windowValid=null;returnFocus=null;fullscreenThumb=null;$('.eg-result').textContent='';
 roomRows=[];selected='';shown='';roomKey='';thumbKey='';menuKey='';pendingRoom=false;
 $('.eg-presented').hidden=true;
 fullImage.removeAttribute('src');fullImage.alt='';strip.replaceChildren();mainImage.removeAttribute('src');mainImage.alt='';mainImage.hidden=true;
}
async function load(row){
 let entry=media.get(row.id);
 if(entry&&entry.version===row.version)return entry.task;
 if(entry)forget(row.id,entry);
 entry={version:row.version};media.set(row.id,entry);
 entry.task=Promise.resolve().then(()=>media.get(row.id)===entry?row.read():null).then(blob=>{
  if(!blob||media.get(row.id)!==entry)return '';
  entry.url=URL.createObjectURL(blob);return entry.url;
 }).catch(()=>{if(media.get(row.id)===entry)media.delete(row.id);return '';});
 return entry.task;
}
function openPicture(play=false){
 if(mainImage.hidden || !mainImage.getAttribute('src'))return;
 fullscreenThumb=null;
 const row=rows().find(r=>r.id===selected);
 if(row)void showMedia(row,mainImage.src,play);
}
function paintThumbControls(){
 const byId=new Map(rows().map(row=>[row.id,row]));
 for(const tile of root.querySelectorAll('.eg-photo')){
  const row=byId.get(tile.dataset.photo);
  if(!row)continue;
  tile.querySelector('.eg-photo-open').setAttribute('aria-pressed',String(row.id===selected));
  const check=tile.querySelector('.eg-share-check');
  if(!check)continue;
  const job=pending.get(row.id);
  check.checked=job?.desired??row.visible;
  check.disabled=!!job;
  const cast=tile.querySelector('[data-do="cast"]');
  cast.disabled=!row.visible||!!job;
  cast.title=row.visible?'Visa i spelarnas delningsram':row.source==='clip'?'Dela filmen först':'Dela bilden först';
  tile.querySelector('.eg-shared-mark').hidden=!row.visible;
 }
}
async function openThumbnail(row, focus){
 const stamp=scope, token=++previewRequest;
 const url=await load(row);
 if(!url||token!==previewRequest||stamp!==scope||!rows().some(r=>r.id===row.id&&r.version===row.version))return;
 returnFocus=focus;
 fullscreenThumb={id:row.id,version:row.version};
 void showMedia(row,url,true);
}
function openRequested(){
 if(requestedWindow&&(!windowValid||windowValid()))openPicture();
 requestedWindow='';windowValid=null;
}
function paintSelected(){
 const all=rows(),r=all.find(x=>x.id===selected);
 paintThumbControls();
 $('.eg-presented').hidden=!r || extra()?.id!==r.id;
 if(!r){
  $('.eg-stage').hidden=true;
  shown='';mainImage.removeAttribute('src');mainImage.alt='';mainImage.hidden=true;
  if(dialog.open&&!fullscreenThumb)dialog.close();
  empty.textContent=pendingRoom?'Hämtar platsens bilder …':'Inga delade bilder ännu';empty.hidden=false;
  control('full').disabled=true;return;
 }
 $('.eg-stage').hidden=false;
 const film=r.source==='clip';
 control('full').classList.toggle('eg-film',film);
 control('full').setAttribute('aria-label',film?'Spela '+r.title:'Öppna bilden i helskärm');
 const current=r.id+'|'+(r.version||'');
 if(shown===current){if(requestedWindow && !mainImage.hidden)openRequested();return;}
 shown=current;mainImage.hidden=true;mainImage.removeAttribute('src');empty.hidden=false;empty.textContent='Hämtar bilden …';
 control('full').disabled=true;
 if(dialog.open&&!fullscreenThumb)dialog.close();
 void load(r).then(async url=>{
  if(shown!==current||!url){if(shown===current){empty.textContent='Bilden kunde inte läsas.';shown='';}return;}
  mainImage.src=url;mainImage.alt=r.title||'Delad bild';
  try{await mainImage.decode();}catch{if(shown===current){empty.textContent='Bilden kunde inte öppnas.';shown='';}return;}
  if(shown!==current||mainImage.getAttribute('src')!==url)return;
  mainImage.hidden=false;empty.hidden=true;control('full').disabled=false;
  if(requestedWindow)openRequested();
 });
}
function paintPhotos(){
 const add=control('add-image');
 add.hidden=!(manage()&&area()?.location_id&&typeof window.openPlaceImageAuthoring==='function');
 const all=rows(),valid=new Map(all.map(r=>[r.id,r.version]));
 for(const [id,e] of media)if(!valid.has(id)||valid.get(id)!==e.version)forget(id,e);
 // An open room never preselects a picture. Only a click or an explicit presentation fills the frame.
 if(!valid.has(selected))selected='';
 if(fullscreenThumb&&valid.get(fullscreenThumb.id)!==fullscreenThumb.version){
  fullscreenThumb=null;if(dialog.open)dialog.close();
 }
 const key=JSON.stringify(roomRows.map(r=>[r.id,r.version,r.title,manage()]));
 if(thumbKey!==key){posterRevision++;thumbKey=key;strip.replaceChildren(...roomRows.map(r=>thumbnail(r,manage())));}
 const msg=$('.eg-no-room');msg.hidden=roomRows.length>0;
 msg.textContent=galleryFailed?'Kunde inte läsa rummets bilder.':pendingRoom?'Hämtar bilder …':area()?(manage()?'Det finns inga bilder i rummet.':'Inga delade bilder i rummet.'):'Det finns inga rum med tillgängliga bilder.';
 paintSelected();
}
function thumbnail(row,manager=false){
 const tile=document.createElement('div'),b=document.createElement('button'),img=document.createElement('img');
 tile.className='eg-photo';tile.dataset.photo=row.id;
 b.type='button';b.className='eg-photo-open';b.dataset.id=row.id;b.setAttribute('aria-label',row.title);b.title=row.title;
 if(row.source==='clip'){
  b.classList.add('eg-film');b.setAttribute('aria-label','Film · '+row.title);
  b.title='Film · '+row.title;
 }
 img.alt='';b.append(img);tile.append(b);
 if(manager&&row.source){
  const check=document.createElement('input');
  check.type='checkbox';check.className='eg-share-check';check.setAttribute('aria-label','Dela '+row.title);
  check.title='Dela eller sluta dela';
  tile.append(check);
  const corners=document.createElement('div');
  corners.innerHTML=btn('cast','Visa i spelarnas delningsram',television)+btn('thumb-full','Öppna i helskärm',fullscreen);
  corners.firstElementChild.setAttribute('aria-label','Visa '+row.title+' i spelarnas delningsram');
  corners.lastElementChild.setAttribute('aria-label','Öppna '+row.title+' i helskärm');
  tile.append(...corners.children);
  const mark=document.createElement('span');
  mark.className='eg-shared-mark';mark.textContent='✓';mark.setAttribute('aria-label','Delad med spelarna');
  mark.title='Delad med spelarna';tile.append(mark);
 }
 void load(row).then(url=>{if(url&&b.isConnected)img.src=url;});return tile;
}
function sync(mapClickId){
 const authenticated=!!centralCampaignId&&!!activeUser()&&document.getElementById('loginScreen').classList.contains('hidden');
 const enabled=authenticated&&!page.classList.contains('hidden');
 root.hidden=!enabled;
 holder.classList.toggle('explorer-gallery-panel',enabled);
 const current=authenticated?[centralCampaignId,activeUser().id,manage(),adventurePlayerPreview].join('|'):'';
 if(current!==scope){release();scope=current;}
 if(clipRequest&&dialog.open&&!usable())dialog.close();
 if(!enabled)return;
 const mapId=activeCampaignMap?.id||'';
 const available=rooms(), selectedOnMap=available.find(r=>r.id===mapSelectedAreaId)?.id||'';
 const clicked=typeof mapClickId==='string' && selectedOnMap && mapClickId===selectedOnMap;
 if(clicked||mapKey!==mapId||mapAreaId!==selectedOnMap||!available.some(r=>r.id===galleryAreaId)){
  const next=selectedOnMap||available[0]?.id||'';
  mapAreaId=selectedOnMap;mapKey=mapId;
  chooseRoom(next);
 }
 const roomSignature=JSON.stringify(available.map(r=>[r.id,r.name]));
 if(roomMenuKey!==roomSignature){
  roomMenuKey=roomSignature;
  roomPicker.replaceChildren(...available.map(r=>new Option(r.name||'Rum',r.id)));
 }
 roomPicker.disabled=!available.length;roomPicker.value=galleryAreaId;
 $('.eg-heading h3').textContent=activeCampaignMap?.name||'Äventyrskarta';
 const maps=campaignMaps.filter(m=>manage()||m.player_visible);
 $('.eg-modes').hidden=manage();
 const sig=JSON.stringify([campaignActiveMapId,...maps.map(m=>[m.id,m.name])]);
 if(sig!==menuKey){
  menuKey=sig;picker.replaceChildren(...maps.map(m=>new Option(m.name+(m.id===campaignActiveMapId?' (aktuell)':''),m.id)));
 }
 picker.value=activeCampaignMap?.id||'';picker.disabled=!maps.length;
 $('.eg-picker span').textContent=picker.selectedOptions[0]?.textContent||'Ingen delad karta';
 const free=Boolean(requestedAdventureMap(maps));
 control('follow').setAttribute('aria-pressed',String(!free));control('free').setAttribute('aria-pressed',String(free));
 control('free').disabled=!activeCampaignMap;control('follow').disabled=!campaignActiveMapId;
 paintPhotos();void ensureArt();
}
function chooseRoom(id){
 const nextKey=mapKey+'|'+id;
 if(nextKey===roomKey)return;
 previewRequest++;roomKey=nextKey;galleryAreaId=id;roomRows=[];selected='';pendingRoom=!!area()?.location_id;galleryFailed=false;
 requestedWindow='';windowValid=null;$('.eg-result').textContent='';
 paintPhotos();
 void refreshRoom(id);
}
async function refreshRoom(id=galleryAreaId){
 const target=area(), stamp=scope, key=roomKey;
 if(!id||target?.id!==id||!target.location_id||root.hidden)return;
 const token=++roomRequest;
 const valid=()=>token===roomRequest&&stamp===scope&&key===roomKey&&area()?.id===id&&!root.hidden;
 try{
  // Fetch only identifiers here. Posters are cached by clip ID and playback is on demand.
  const path='campaign_location_clips?select=id,title,player_visible&campaign_id=eq.'+
   encodeURIComponent(centralCampaignId)+'&location_id=eq.'+encodeURIComponent(target.location_id)+'&order=title,id';
  const [pictures,clips]=await Promise.all([
   window.readExplorerRoomPhotos(target),dbJson(path).catch(()=>null)
  ]);
  if(!valid())return;
  const incoming=pictures.filter(r=>manage()||r.player_visible===true).map(r=>pictureRow(r));
  for(const clip of clips||[]){
   if(manage()||clip.player_visible===true)incoming.push(pictureRow({...clip,source:'clip'}));
  }
  pendingRoom=false;galleryFailed=false;roomRows=incoming;paintPhotos();
 }catch{
  if(valid()){roomRows=[];pendingRoom=false;galleryFailed=true;paintPhotos();}
 }
}
function pictureRow(row,read=window.readExplorerImageBlob){
 const source=row.source||'legacy';
 if(source==='clip')return {id:'room:clip:'+row.id,picture:row.id,source,visible:row.player_visible===true,
  title:row.title||'Platsfilm',version:row.id,read:()=>clipBlob(row.id,true)};
 return {id:'room:'+source+':'+row.id,picture:row.id,source,visible:row.player_visible===true,title:row.title||'Platsbild',
  version:(row.storage_bucket||'campaign-location-assets')+'/'+row.storage_path,read:()=>read(row)};
}
const rpc=(method,body)=>dbJson('rpc/'+method,{method:'POST',body:JSON.stringify(body)});
async function recheckPresented(){
 const before=presented,stamp=scope;
 if(!before)return;
 let row;
 try{row=await rpc('read_arcane_gallery_image',{p_campaign:centralCampaignId,p_source:before.source,p_picture:before.picture});}
 catch{row=null;}
 if(stamp!==scope||before!==presented)return;
 if(!row?.player_visible){presented=null;requestedWindow='';
  roomRows=roomRows.filter(r=>r.id!==before.id);paintPhotos();}
}
async function receive(session,event,valid){
 if(!valid()||manage())return;
 sync();
 const stamp=scope,ok=()=>valid()&&stamp===scope&&!manage()&&!!activeUser();
 if(!['refresh','frame','full'].includes(event.mode))return;
 const picture=event.mode==='refresh'?null:await rpc('read_arcane_reveal',{p_session:session,p_command:event.id,p_ref:event.ref});
 if(!ok())return;
 const a=area();
 if(a?.location_id)await refreshRoom(a.id);
 if(!ok())return;
 if(!picture?.player_visible){await recheckPresented();return;}
 presented=pictureRow(picture);selected=presented.id;
 windowValid=ok;requestedWindow=event.mode==='full'?'full':'';
 if(!requestedWindow && dialog.open)dialog.close();
 paintPhotos();void ensureArt();
}
async function command(action,row){
 const a=area(),stamp=scope;
 if(!manage()||!row?.source||!a||!roomRows.includes(row)||pending.has(row.id))return;
 const job={desired:action==='share'?true:action==='revoke'?false:undefined};
 pending.set(row.id,job);$('.eg-result').textContent='';paintThumbControls();
 try{
  await rpc('command_arcane_reveal',{p_campaign:centralCampaignId,p_source:row.source,p_picture:row.picture,p_action:action==='share'?'share_only':action,p_command:crypto.randomUUID()});
  if(scope!==stamp||area()?.id!==a.id)return;
  // Update just the acknowledged row immediately; refresh reconciles linked/legacy data.
  if(job.desired!==undefined){
   const current=roomRows.find(r=>r.id===row.id);
   if(current)current.visible=job.desired;
  }
  const item=row.source==='clip'?'Filmen':'Bilden';
  $('.eg-result').textContent=item+(action==='share'?' är delad.':action==='revoke'?' är inte längre delad.':' visas i spelarnas delningsram.');
  await refreshRoom(a.id);
  return true;
 }catch(error){if(scope===stamp&&area()?.id===a.id)$('.eg-result').textContent=error.message||'Bildåtgärden misslyckades. Försök igen.';}
 finally{if(pending.get(row.id)===job){pending.delete(row.id);paintThumbControls();}}
}
// OLYMPUS borrows the active gallery. No storage paths, bearer tokens or
// playback URLs are copied into an auxiliary window.
function olympus(campaign,map){
 const stamp=scope,key=roomKey;
 const valid=()=>usable()&&manage()&&!adventurePlayerPreview&&campaign===centralCampaignId&&
  map===activeCampaignMap?.id&&mapKey===map&&scope===stamp&&roomKey===key&&
  scope===[campaign,activeUser().id,manage(),adventurePlayerPreview].join('|');
 if(!valid())return null;
 return {
  room:galleryAreaId,rooms:rooms().map(({id,name})=>[id,name||'Rum']),
  loading:pendingRoom,failed:galleryFailed,
  posterRevision,items:roomRows.map(({id,title,source,visible})=>({id,title,film:source==='clip',visible,busy:pending.has(id)})),
  // Reuse the decoded GM thumbnail. Neither the source URL nor a new
  // request is needed for the book on the left monitor.
  paintPoster(id,canvas){
   if(!valid()||!roomRows.some(row=>row.id===id))return false;
   const tile=Array.from(strip.children).find(el=>el.dataset.photo===id);
   const img=tile?.querySelector('img');
   if(!img?.complete||!img.naturalWidth||!img.naturalHeight)return false;
   const scale=Math.min(1,1000/img.naturalWidth,800/img.naturalHeight);
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
   canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=canvas.getContext('2d');
   if(!ctx)return false;
   ctx.drawImage(img,0,0,canvas.width,canvas.height);
   return true;
  },
  select(id){
   if(!valid()||!rooms().some(room=>room.id===id))return;
   chooseRoom(id);sync();
  },
  run(action,id){
   if(!valid())return false;
   const row=roomRows.find(item=>item.id===id);
   if(!row||pending.has(id))return false;
   if(action==='preview')return openThumbnail(row,control('full'));
   if(!(row.visible?['frame','full','revoke']:['share']).includes(action))return false;
   return command(action,row);
  }
 };
}
window.aleaExplorerGallery={sync,olympus,mapSelected(id){sync(id);},refreshRoom,receive,enabled:()=>!root.hidden,closeViewer:()=>{if(dialog.open)dialog.close();},
 roomFailed(id){if(area()?.id===id)void refreshRoom(id);}};
roomPicker.onchange=()=>{chooseRoom(roomPicker.value);sync();};
root.addEventListener('change',e=>{
 const check=e.target.closest('.eg-share-check');
 if(!check)return;
 const row=roomRows.find(r=>r.id===check.closest('.eg-photo')?.dataset.photo);
 if(row)void command(check.checked?'share':'revoke',row);
});
root.onclick=e=>{
 const button=e.target.closest('button');if(!button||button.disabled)return;
 const action=button.dataset.do;
 if(button.dataset.id){previewRequest++;requestedWindow='';selected=button.dataset.id;$('.eg-result').textContent='';paintSelected();return;}
 if(action==='add-image'){
  const target=area(),campaign=centralCampaignId;
  if(manage()&&target?.location_id)window.openPlaceImageAuthoring?.(target.location_id,target.name,()=>{
   if(centralCampaignId===campaign&&manage()&&area()?.id===target.id)return refreshRoom(target.id);
  });
  return;
 }
 if(action==='cast'||action==='thumb-full'){
  const row=roomRows.find(r=>r.id===button.closest('.eg-photo')?.dataset.photo);
  if(!row||!manage())return;
  if(action==='thumb-full'){void openThumbnail(row,button);return;}
  selected=row.id;paintSelected();void command('frame',row);return;
 }
 if(action==='full'){returnFocus=button;openPicture(true);}
 else if(action==='info'){$('.eg-info').hidden=!$('.eg-info').hidden;}
 else if(action==='follow'){void goToActiveCampaignMap();}
 else if(action==='free' && activeCampaignMap){adventureRequestedMap={campaign:centralCampaignId,id:activeCampaignMap.id};sync();picker.focus();}
};
picker.onchange=()=>{void selectAdventureMap(picker.value,{free:true});};
// Recheck only an explicit SL presentation after reconnecting or returning to the tab.
let checkingPresentation=false;
async function recheckPresentation(){
 if(document.hidden||checkingPresentation||!presented)return;
 checkingPresentation=true;
 try{await recheckPresented();}finally{checkingPresentation=false;}
}
document.addEventListener('visibilitychange',recheckPresentation);
window.setInterval(recheckPresentation,30000);
const lifecycle=new MutationObserver(sync);
for(const el of [page,work,holder,document.getElementById('loginScreen')])lifecycle.observe(el,{attributes:true,attributeFilter:['class']});
window.setInterval(async()=>{
 const a=area();if(!usable()||document.hidden||busyRoom||!a?.location_id)return;
 busyRoom=true;try{await refreshRoom(a.id);}finally{busyRoom=false;}
},7000);
async function ensureArt(){
 if(artReady||artLoading||Date.now()<artRetry)return;
 artLoading=true;
 try{
  const keys=artNames.map(n=>'ARCANE_GALLERY_'+n);
  const entries=await dbJson('arcane_system_assets?asset_key=in.('+keys.join(',')+')&select=asset_key,asset_path,alpha_preserved');
  for(const row of entries){
   if(!keys.includes(row.asset_key)||!row.alpha_preserved||!row.asset_path.startsWith('hermes/system-asset/'+row.asset_key+'/')||!/[0-9a-f]{64}\.webp$/.test(row.asset_path))continue;
   const src=ALEA_SUPABASE_CONFIG.endpoint('/storage/v1/object/public/alea-hermes-public/'+row.asset_path);
   const name=row.asset_key.slice(15);root.style.setProperty('--eg-'+name,'url("'+src+'")');
  }
  artReady=keys.every(k=>root.style.getPropertyValue('--eg-'+k.slice(15)));
 }catch(error){console.warn('Kunde inte läsa ARCANE GALLERYs systembilder',error);}
 finally{artLoading=false;artRetry=Date.now()+5000;}
}
sync();
