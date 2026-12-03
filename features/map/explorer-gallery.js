// One gallery for both roles. Selection and presentation windows belong to this client.
const root=document.getElementById('explorerGallery');
const page=document.getElementById('mapPage');
const holder=root.closest('aside');
const work=holder.closest('.mapworkarea');
const artNames=[
 'NAV_INFO',
 'COMPASS','BUTTON_NORMAL','BUTTON_ACTIVE','DROPDOWN_MAP','ICON_MAP','ICON_GROUP','ICON_IMAGE'];
const btn=(action,label,body='')=>'<button type="button" data-do="'+action+'" aria-label="'+label+'">'+body+'</button>';
const icon=key=>'<i class="eg-icon" data-art="'+key+'" aria-hidden="true"></i>';
const television='<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="13" rx="2"/><path d="M8 21h8m-4-3v3"/></svg>';
const fullscreen='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/></svg>';
root.innerHTML='<div class="eg-heading"><h3></h3><p></p></div>'+
 '<section class="eg-location"><h4>'+icon('ICON_IMAGE')+'Bilder per rum</h4><label class="eg-room-picker">Rum<select aria-label="Välj rum för bilder"></select></label>'+
 '<figure class="eg-stage" aria-label="Delningsram" hidden>'+btn('full','Öppna bilden i helskärm','<img alt="" hidden><span class="eg-empty"></span>')+'</figure>'+
 '<div class="eg-room-thumbs eg-thumbs"></div><p class="eg-no-room"></p>'+
 '<div class="eg-presented" hidden><small>Visas av SL</small><div class="eg-thumbs"></div></div>'+
 '<div class="eg-shared" hidden><small>Övriga delade bilder</small><div class="eg-thumbs"></div></div>'+
 '<p class="eg-result" role="status"></p></section>'+
 '<section class="eg-nav"><h4>'+icon('ICON_MAP')+'Karta / Struktur'+btn('info','Om kartvisning')+'</h4>'+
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
dialog.querySelector('button').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
dialog.onclose=()=>{if(dialog.open)return;fullImage.removeAttribute('src');if(!root.hidden&&!control('full').disabled)(returnFocus?.isConnected ? returnFocus : control('full')).focus({preventScroll:true}); returnFocus=null;};
let scope='',roomKey='',roomRows=[],shared=[],selected='',shown='',liveToken='',newRoom=false,pendingRoom=false;
let menuKey='',thumbKey='',busyRoom=false,artLoading=false,artReady=false,artRetry=0;
const media=new Map();
let galleryAreaId='', mapAreaId='', mapKey='', roomMenuKey='', roomRequest=0;
let galleryFailed=false;
let presented=null, requestedWindow='', windowValid=null, externalKey='', sharedKey='', returnFocus=null, previewRequest=0;
const pending=new Map();
const extra=()=>presented&&!roomRows.some(r=>r.id===presented.id)?presented:null;
const rows=()=>[...roomRows,...(extra()?[presented]:[]),...shared];
const manage=()=>adventureCanManage() && !!activeUser();
const rooms=()=>campaignMapAreas.filter(a=>a.location_id&&(manage()||a.status==='explored'));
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
 presented=null;requestedWindow='';windowValid=null;externalKey='';sharedKey='';returnFocus=null;$('.eg-result').textContent='';
 roomRows=[];shared=[];selected='';shown='';roomKey='';liveToken='';thumbKey='';menuKey='';pendingRoom=false;
 $('.eg-presented .eg-thumbs').replaceChildren();$('.eg-presented').hidden=true;
 $('.eg-shared .eg-thumbs').replaceChildren();$('.eg-shared').hidden=true;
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
function openPicture(){
 if(mainImage.hidden || !mainImage.getAttribute('src'))return;
 fullImage.src=mainImage.src;fullImage.alt=mainImage.alt;
 if(!dialog.open)dialog.showModal();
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
  cast.title=row.visible?'Visa i spelarnas delningsram':'Dela bilden först';
  tile.querySelector('.eg-shared-mark').hidden=!row.visible;
 }
}
async function openThumbnail(row, focus){
 const stamp=scope, token=++previewRequest;
 const url=await load(row);
 if(!url||token!==previewRequest||stamp!==scope||!rows().some(r=>r.id===row.id&&r.version===row.version))return;
 returnFocus=focus;
 fullImage.src=url;fullImage.alt=row.title||'Bild';
 if(!dialog.open)dialog.showModal();
}
function openRequested(){
 if(requestedWindow&&(!windowValid||windowValid()))openPicture();
 requestedWindow='';windowValid=null;
}
function paintSelected(){
 const all=rows(),r=all.find(x=>x.id===selected);
 paintThumbControls();
 if(!r){
  $('.eg-stage').hidden=true;
  shown='';mainImage.removeAttribute('src');mainImage.alt='';mainImage.hidden=true;
  if(dialog.open)dialog.close();
  empty.textContent=pendingRoom?'Hämtar platsens bilder …':'Inga delade bilder ännu';empty.hidden=false;
  control('full').disabled=true;return;
 }
 $('.eg-stage').hidden=false;
 const current=r.id+'|'+(r.version||'');
 if(shown===current){if(requestedWindow && !mainImage.hidden)openRequested();return;}
 shown=current;mainImage.hidden=true;mainImage.removeAttribute('src');empty.hidden=false;empty.textContent='Hämtar bilden …';
 control('full').disabled=true;
 if(dialog.open)dialog.close();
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
 const all=rows(),valid=new Map(all.map(r=>[r.id,r.version]));
 for(const [id,e] of media)if(!valid.has(id)||valid.get(id)!==e.version)forget(id,e);
 if(!valid.has(selected))selected=roomRows[0]?.id||shared.at(-1)?.id||'';
 const key=JSON.stringify(roomRows.map(r=>[r.id,r.version,r.title,manage()]));
 if(thumbKey!==key){thumbKey=key;strip.replaceChildren(...roomRows.map(r=>thumbnail(r,manage())));}
 const other=extra(),otherBox=$('.eg-presented');
 const nextExternal=other?other.id+'|'+other.version:'';
 if(nextExternal!==externalKey){
  externalKey=nextExternal;
  otherBox.querySelector('.eg-thumbs').replaceChildren(...(other?[thumbnail(other)]:[]));
 }
 otherBox.hidden=!other;
 const sharedBox=$('.eg-shared'), nextShared=JSON.stringify(shared.map(r=>[r.id,r.version,r.title]));
 if(nextShared!==sharedKey){sharedKey=nextShared;sharedBox.querySelector('.eg-thumbs').replaceChildren(...shared.map(r=>thumbnail(r)));}
 sharedBox.hidden=!shared.length;
 const msg=$('.eg-no-room');msg.hidden=roomRows.length>0;
 msg.textContent=galleryFailed?'Kunde inte läsa rummets bilder.':pendingRoom?'Hämtar bilder …':area()?(manage()?'Det finns inga bilder i rummet.':'Inga delade bilder i rummet.'):'Det finns inga rum med tillgängliga bilder.';
 paintSelected();
}
function thumbnail(row,manager=false){
 const tile=document.createElement('div'),b=document.createElement('button'),img=document.createElement('img');
 tile.className='eg-photo';tile.dataset.photo=row.id;
 b.type='button';b.className='eg-photo-open';b.dataset.id=row.id;b.setAttribute('aria-label',row.title);b.title=row.title;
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
function readShared(){
 const feed=window.aleaPresentedImages?.()||{rows:[],live:'',revision:-1};
 shared=feed.rows;
 const next=feed.revision+'|'+feed.live;
 if(feed.live&&next!==liveToken&&shared.some(r=>r.id==='material:'+feed.live)){
  if(!manage() && (!presented || liveToken)){requestedWindow='';selected='material:'+feed.live;newRoom=false;}liveToken=next;
 }
 if(!feed.live)liveToken=next;
}
function sync(){
 const authenticated=!!centralCampaignId&&!!activeUser()&&document.getElementById('loginScreen').classList.contains('hidden');
 const enabled=authenticated&&!page.classList.contains('hidden');
 root.hidden=!enabled;
 holder.classList.toggle('explorer-gallery-panel',enabled);
 const current=authenticated?[centralCampaignId,activeUser().id,manage(),adventurePlayerPreview].join('|'):'';
 if(current!==scope){release();scope=current;}
 if(!enabled)return;
 const mapId=activeCampaignMap?.id||'';
 const available=rooms(), selectedOnMap=available.find(r=>r.id===mapSelectedAreaId)?.id||'';
 if(mapKey!==mapId||mapAreaId!==selectedOnMap||!available.some(r=>r.id===galleryAreaId)){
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
 $('.eg-heading p').textContent=area()?.name||'Utforskning';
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
 readShared();paintPhotos();void ensureArt();
}
function chooseRoom(id){
 const nextKey=mapKey+'|'+id;
 if(nextKey===roomKey)return;
 previewRequest++;roomKey=nextKey;galleryAreaId=id;roomRows=[];selected='';newRoom=!!id;pendingRoom=!!id;galleryFailed=false;
 requestedWindow='';windowValid=null;$('.eg-result').textContent='';
 paintPhotos();
 void refreshRoom(id);
}
async function refreshRoom(id=galleryAreaId){
 const target=area(), stamp=scope, key=roomKey;
 if(!id||target?.id!==id||root.hidden)return;
 const token=++roomRequest;
 const valid=()=>token===roomRequest&&stamp===scope&&key===roomKey&&area()?.id===id&&!root.hidden;
 try{
  const pictures=await window.readExplorerRoomPhotos(target);
  if(!valid())return;
  const incoming=pictures.filter(r=>manage()||r.player_visible===true).map(r=>pictureRow(r));
  if(newRoom&&incoming.length)selected=incoming[0].id;
  newRoom=false;pendingRoom=false;galleryFailed=false;roomRows=incoming;paintPhotos();
 }catch{
  if(valid()){roomRows=[];pendingRoom=false;galleryFailed=true;paintPhotos();}
 }
}
function pictureRow(row,read=window.readExplorerImageBlob){
 const source=row.source||'legacy';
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
 presented=pictureRow(picture);selected=presented.id;newRoom=false;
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
  $('.eg-result').textContent=action==='share'?'Bilden är delad.':action==='revoke'?'Bilden är inte längre delad.':'Bilden visas i spelarnas delningsram.';
  await refreshRoom(a.id);
 }catch(error){if(scope===stamp&&area()?.id===a.id)$('.eg-result').textContent=error.message||'Bildåtgärden misslyckades. Försök igen.';}
 finally{if(pending.get(row.id)===job){pending.delete(row.id);paintThumbControls();}}
}
window.aleaExplorerGallery={sync,refreshRoom,receive,enabled:()=>!root.hidden,closeViewer:()=>{if(dialog.open)dialog.close();},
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
 if(action==='cast'||action==='thumb-full'){
  const row=roomRows.find(r=>r.id===button.closest('.eg-photo')?.dataset.photo);
  if(!row||!manage())return;
  if(action==='thumb-full'){void openThumbnail(row,button);return;}
  selected=row.id;paintSelected();void command('frame',row);return;
 }
 if(action==='full'){returnFocus=button;openPicture();}
 else if(action==='info'){$('.eg-info').hidden=!$('.eg-info').hidden;}
 else if(action==='follow'){void goToActiveCampaignMap();}
 else if(action==='free' && activeCampaignMap){adventureRequestedMap={campaign:centralCampaignId,id:activeCampaignMap.id};sync();picker.focus();}
};
picker.onchange=()=>{void selectAdventureMap(picker.value,{free:true});};
window.addEventListener('alea:presented-images',()=>{if(!root.hidden){readShared();paintPhotos();}});
// Folder changes are signalled by Galadriel. Recheck the authorized history
// after returning to a tab and during long sessions if a signal was missed.
let checkingHistory=false;
async function recheckHistory(){
 if(document.hidden||checkingHistory||(!usable()&&!presented))return;
 checkingHistory=true;
 try{await Promise.all([window.refreshExplorerPresentedImages?.(),recheckPresented()]);}finally{checkingHistory=false;}
}
document.addEventListener('visibilitychange',recheckHistory);
window.setInterval(recheckHistory,30000);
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
   if(name==='BUTTON_NORMAL')dialog.style.setProperty('--eg-'+name,root.style.getPropertyValue('--eg-'+name));
  }
  artReady=keys.every(k=>root.style.getPropertyValue('--eg-'+k.slice(15)));
 }catch(error){console.warn('Kunde inte läsa ARCANE GALLERYs systembilder',error);}
 finally{artLoading=false;artRetry=Date.now()+5000;}
}
sync();
