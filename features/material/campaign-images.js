/* Campaign image library - shared campaign asset administration. */
(function(){
'use strict';
const types={place:['Platser','campaign_locations','name'],person:['Personer','campaign_npcs','name'],enemy:['Fiender','campaign_monsters','name'],event:['Händelser','campaign_events','name'],item:['Föremål','campaign_materials','title']};
const state={imageSearch:'',type:'place',target:'',images:[],links:[],targets:[],urls:[],search:''};
const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=()=>String(centralCampaignId||'');
const host=()=>document.getElementById('campaignImageLibrary');
function notice(s){const el=document.getElementById('cilNotice');if(el)el.textContent=s}
function resetUrls(){state.urls.forEach(u=>URL.revokeObjectURL(u));state.urls=[]}
async function request(table,params=''){return dbJson(table+'?campaign_id=eq.'+encodeURIComponent(id())+'&'+params)}
async function refresh(){
 if(!host()||!id())return;
 notice('Läser bildbiblioteket …');
 try{
  const [images,links,targets,old]=await Promise.all([
   request('campaign_images','select=*&order=created_at.desc'),
   request('campaign_image_links','select=*&order=sort_order.asc'),
   request(types[state.type][1],'select=id,'+types[state.type][2]+'&order='+types[state.type][2]+'.asc'),
   state.type==='place'?request('campaign_location_assets','select=id,location_id,title,storage_path,sort_order,player_visible&asset_type=eq.image'):Promise.resolve([])
  ]);
  state.images=images||[];state.links=links||[];state.targets=targets||[];state.old=old||[];
  if(state.target&&!state.targets.some(t=>t.id===state.target))state.target='';
  render();
 }catch(err){notice('Kunde inte läsa biblioteket: '+err.message)}
}
function imageOf(link){return state.images.find(i=>i.id===link.image_id)}
function markupLink(link){
 const img=imageOf(link);if(!img)return '';
 const primary=link.is_primary?'★ Huvudbild':'Stödbild';
 return '<article class="cil-card" data-link="'+e(link.id)+'"><div class="cil-preview" data-preview="'+e(img.id)+'">Laddar bild …</div><strong>'+e(img.title)+'</strong><small>'+e(primary)+'</small><label>Bildtext<input class="cil-caption" value="'+e(link.caption)+'"></label><div class="cil-actions"><button data-command="primary">★ Huvudbild</button><button data-command="up">↑</button><button data-command="down">↓</button><button data-command="visible">'+(link.player_visible?'👁 Spelarsynlig':'🔒 SL-bild')+'</button><button data-command="unlink">Ta bort koppling</button></div></article>';
}
function render(){
 const targets=state.targets.filter(t=>String(t[types[state.type][2]]||'').toLowerCase().includes(state.search.toLowerCase()));
 const selected=state.links.filter(l=>l.object_type===state.type&&l.object_id===state.target).sort((a,b)=>a.sort_order-b.sort_order);
 const linked=new Set(selected.map(l=>l.image_id));
 const available=state.images.filter(i=>!linked.has(i.id));
 const old=state.old.filter(i=>i.location_id===state.target);
 host().innerHTML='<div class="cil-heading"><div><h3>Kampanjens bildbibliotek</h3><p>Gemensamma bilder för platser, personer, fiender, händelser och föremål.</p></div><button id="cilReload">Uppdatera</button></div><div class="cil-layout"><aside><label>Kategori<select id="cilType">'+Object.entries(types).map(([key,v])=>'<option value="'+key+'" '+(key===state.type?'selected':'')+'>'+v[0]+'</option>').join('')+'</select></label><label>Sök objekt<input id="cilSearch" placeholder="Sök namn" value="'+e(state.search)+'"></label><div class="cil-targets">'+targets.map(t=>'<button class="'+(state.target===t.id?'selected':'')+'" data-target="'+e(t.id)+'">'+e(t[types[state.type][2]]||'Namnlös')+'</button>').join('')+'</div></aside><main><p id="cilNotice" role="status"></p>'+(state.target?'<div class="cil-toolbar"><b>'+e(state.targets.find(t=>t.id===state.target)?.[types[state.type][2]]||'Objekt')+'</b><label class="cil-upload">+ Ladda upp bilder<input id="cilFiles" type="file" accept="image/png,image/jpeg,image/webp" multiple></label></div><div class="cil-grid">'+selected.map(markupLink).join('')+'</div><h4>Koppla befintlig bild</h4><div class="cil-add"><select id="cilExisting"><option value="">Välj en bild …</option>'+available.map(i=>'<option value="'+e(i.id)+'">'+e(i.title)+'</option>').join('')+'</select><button id="cilLink">Koppla</button></div>'+(old.length?'<h4>Äldre platsbilder ('+old.length+')</h4><p>De här visas fortfarande av gamla platsvyn. Kopiera dem till det nya biblioteket utan att ta bort originalen.</p><button id="cilMigrate">Importera äldre platsbilder</button>':''):'<p>Välj ett objekt till vänster för att hantera dess bilder.</p>')+'</main></div>';
 const index=document.createElement('details');
 index.innerHTML='<summary>Sök kampanjens bilder</summary><label>Bildnamn<input type="search"></label><ul aria-label="Bildresultat"></ul>';
 host().querySelector('.cil-heading').after(index);
 const field=index.querySelector('input'),results=index.querySelector('ul');
 field.value=state.imageSearch;
 field.oninput=()=>{
  state.imageSearch=field.value;
  const term=field.value.trim().toLocaleLowerCase('sv-SE');
  const images=state.images.filter(img=>String(img.title||'').toLocaleLowerCase('sv-SE').includes(term));
  results.replaceChildren(...images.map(img=>{
   const row=document.createElement('li'),uses=state.links.filter(l=>l.image_id===img.id);
   row.textContent=(img.title||'Bild')+' · '+uses.length+' '+(uses.length===1?'koppling':'kopplingar');
   return row;
  }));
 };
 field.oninput();
 wire();loadPreviews(selected);
}
async function loadPreviews(links){
 resetUrls();
 await Promise.all(links.map(async link=>{
  const img=imageOf(link);if(!img)return;
  const el=host()?.querySelector('[data-preview="'+img.id+'"]');if(!el)return;
  try{
   const r=await locationAssetStorageFetch('object/'+img.storage_bucket+'/'+encodeStoragePath(img.storage_path),{method:'GET'});
   if(!r.ok)throw Error('Bild saknas');
   const url=URL.createObjectURL(await r.blob());state.urls.push(url);
   if(el.isConnected){const node=document.createElement('img');node.src=url;node.alt=img.title;el.replaceChildren(node)}
  }catch(err){if(el.isConnected)el.textContent='Förhandsvisning saknas'}
 }));
}
async function mutate(table,query,body,method='PATCH'){
 await dbJson(table+query,{method,body:JSON.stringify(body)});
 await refresh();
}
async function action(linkId,command,card){
 const link=state.links.find(l=>l.id===linkId);if(!link)return;
 try{
  if(command==='unlink'){
   if(!confirm('Ta bort bildens koppling till objektet? Bildfilen behålls.'))return;
   await dbJson('campaign_image_links?id=eq.'+encodeURIComponent(linkId),{method:'DELETE'});return refresh();
  }
  if(command==='visible')return mutate('campaign_image_links','?id=eq.'+linkId,{player_visible:!link.player_visible});
  if(command==='primary'){
   const others=state.links.filter(l=>l.object_type===state.type&&l.object_id===state.target&&l.is_primary&&l.id!==linkId);
   for(const other of others)await dbJson('campaign_image_links?id=eq.'+other.id,{method:'PATCH',body:JSON.stringify({is_primary:false})});
   return mutate('campaign_image_links','?id=eq.'+linkId,{is_primary:true});
  }
  if(command==='up'||command==='down'){
   const list=state.links.filter(l=>l.object_type===state.type&&l.object_id===state.target).sort((a,b)=>a.sort_order-b.sort_order);
   const i=list.findIndex(l=>l.id===linkId),j=i+(command==='up'?-1:1);if(j<0||j>=list.length)return;
   await dbJson('campaign_image_links?id=eq.'+list[i].id,{method:'PATCH',body:JSON.stringify({sort_order:j})});
   await dbJson('campaign_image_links?id=eq.'+list[j].id,{method:'PATCH',body:JSON.stringify({sort_order:i})});return refresh();
  }
 }catch(err){notice(err.message)}
}
// A room switch must never change where an in-flight upload is attached.
function imageTarget(type, target){
 const person=activeUser();
 if(!person?.id||!id()||!target||!types[type]||!canManageCampaignMaps()||adventurePlayerPreview)return null;
 return Object.freeze({campaign:id(),type,target,user:person.id});
}
function assertTarget(ctx){
 if(ctx?.campaign!==id()||ctx.user!==activeUser()?.id||!canManageCampaignMaps()||adventurePlayerPreview)
  throw Error('Kampanjen eller SL-läget har ändrats. Öppna bildverktyget igen.');
}
function targetLinks(ctx){
 return dbJson('campaign_image_links?campaign_id=eq.'+encodeURIComponent(ctx.campaign)+
  '&object_type=eq.'+encodeURIComponent(ctx.type)+'&object_id=eq.'+encodeURIComponent(ctx.target)+
  '&select=id,image_id,sort_order,is_primary,player_visible');
}
async function linkPrivateImage(ctx,imageId){
 assertTarget(ctx);
 const links=(await targetLinks(ctx))||[];
 assertTarget(ctx);
 if(links.some(link=>link.image_id===imageId))return false;
 const order=links.reduce((last,link)=>Math.max(last,Number(link.sort_order)||0),-1)+1;
 await dbJson('campaign_image_links',{method:'POST',body:JSON.stringify({campaign_id:ctx.campaign,
  image_id:imageId,object_type:ctx.type,object_id:ctx.target,sort_order:order,
  is_primary:links.length===0,player_visible:false})});
 return true;
}
async function storeImage(ctx,file){
 assertTarget(ctx);
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size===0||file.size>20*1024*1024)
  throw Error('Välj PNG, JPEG eller WebP, högst 20 MB per bild.');
 const bucket='campaign-location-assets';
 const path=ctx.campaign+'/library/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-140);
 const res=await locationAssetStorageFetch('object/'+bucket+'/'+encodeStoragePath(path),
  {method:'POST',headers:{'Content-Type':file.type,'x-upsert':'false'},body:file});
 if(!res.ok)throw Error('Bilduppladdningen misslyckades ('+res.status+').');
 assertTarget(ctx);
 const rows=await dbJson('campaign_images',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({
  campaign_id:ctx.campaign,title:file.name.replace(/\.[^.]+$/,'')||'Bild',storage_bucket:bucket,
  storage_path:path,mime_type:file.type,source:'upload'})});
 if(!rows?.[0]?.id)throw Error('Filen laddades upp men kunde inte registreras.');
 return rows[0].id;
}
async function uploadPrivateImage(ctx,file){
 const imageId=await storeImage(ctx,file);
 try{return await linkPrivateImage(ctx,imageId);}
 catch(error){throw Error('Bilden sparades i biblioteket men kunde inte kopplas. Välj den under Befintlig bild. '+error.message);}
}
async function attach(imageId){
 const ctx=imageTarget(state.type,state.target);
 if(!ctx||!imageId)return;
 await linkPrivateImage(ctx,imageId);
 if(ctx.campaign===id()&&ctx.type===state.type&&ctx.target===state.target)await refresh();
}
async function upload(files){
 const ctx=imageTarget(state.type,state.target);
 if(!ctx||!files.length)return;
 const errors=[];
 for(const file of files)try{await uploadPrivateImage(ctx,file);}
 catch(error){errors.push(file.name+': '+error.message);}
 if(ctx.campaign===id()&&ctx.type===state.type&&ctx.target===state.target){
  await refresh();
  if(errors.length)notice(errors.join(' '));
 }
}

let authorDialog;
function openImageAuthoring(target,label,onChange){
 const ctx=imageTarget('place',target);
 if(!ctx||authorDialog?.open)return;
 const dialog=document.createElement('dialog');
 authorDialog=dialog;
 dialog.className='place-image-author';
 dialog.setAttribute('aria-labelledby','placeImageAuthorTitle');
 dialog.innerHTML='<header><h2 id="placeImageAuthorTitle">Lägg till platsbild</h2><button class="btn" type="button" data-close>Stäng</button></header>'+
  '<p><strong data-target-name></strong></p><p>Bilden är privat för SL när den läggs till.</p>'+
  '<form data-upload><label>Ladda upp ny bild<input type="file" accept="image/png,image/jpeg,image/webp" multiple required></label>'+
  '<button class="btn primary" type="submit">Ladda upp</button></form>'+
  '<form data-existing><label>Sök i kampanjens bilder<input type="search" placeholder="Bildnamn"></label>'+
  '<label>Befintlig bild<select required></select></label><button class="btn" type="submit">Koppla bild</button></form>'+
  '<p data-status role="status" aria-live="polite"></p>';
 const q=selector=>dialog.querySelector(selector);
 const status=q('[data-status]'),close=q('[data-close]'),form=q('[data-existing]');
 const search=form.querySelector('input'),options=form.querySelector('select'),input=q('[type=file]');
 let available=[],busy=false,loading=true;
 const ready=()=>dialog.open;
 q('[data-target-name]').textContent=label||'Valt rum';
 close.onclick=()=>dialog.close();
 dialog.addEventListener('cancel',ev=>{if(busy)ev.preventDefault()});
 dialog.addEventListener('close',()=>{dialog.remove();if(authorDialog===dialog)authorDialog=null},{once:true});
 function paint(){
  const term=search.value.trim().toLocaleLowerCase('sv-SE');
  const matches=available.filter(img=>img.title.toLocaleLowerCase('sv-SE').includes(term));
  options.replaceChildren(new Option(loading?'Hämtar bilder …':matches.length?'Välj bild …':'Inga bilder att välja',''),
   ...matches.map(img=>new Option(img.title,img.id)));
  options.disabled=busy||loading||!matches.length;
  form.querySelector('button').disabled=options.disabled;
 }
 search.oninput=paint;
 async function readAvailable(){
  const scope='campaign_id=eq.'+encodeURIComponent(ctx.campaign);
  assertTarget(ctx);
  loading=true;paint();
  try{
   const [images,links,old]=await Promise.all([
    dbJson('campaign_images?'+scope+'&select=id,title,storage_bucket,storage_path&order=title.asc'),
    targetLinks(ctx),
    dbJson('campaign_location_assets?'+scope+'&location_id=eq.'+encodeURIComponent(ctx.target)+'&asset_type=eq.image&select=storage_path')
   ]);
   assertTarget(ctx);
   const used=new Set((links||[]).map(x=>x.image_id)),paths=new Set((old||[]).map(x=>x.storage_path));
   available=(images||[]).filter(img=>!used.has(img.id)&&!(img.storage_bucket==='campaign-location-assets'&&paths.has(img.storage_path)))
    .map(img=>({id:img.id,title:img.title||'Bild'}));
  }catch(error){available=[];if(ready())status.textContent='Kunde inte läsa befintliga bilder: '+error.message;}
  finally{loading=false;if(ready())paint();}
 }
 async function run(work){
  if(busy)return;
  busy=true;close.disabled=true;input.disabled=true;q('[data-upload] button').disabled=true;paint();
  status.textContent='Sparar för '+(label||'valt rum')+' …';
  try{
   const {count,errors}=await work();
   if(count)try{await onChange?.();}catch{errors.push('Uppdatera platsvyn för att se bilden.');}
   if(ready()){
    const message=count?(count===1?'Bilden har lagts till privat.':count+' bilder har lagts till privat.'):'Ingen ny koppling skapades.';
    status.textContent=[message,...errors].join(' ');
    // Keep the result visible and remove the already-linked choices without reloading.
    await readAvailable();
   }
  }catch(error){if(ready())status.textContent=error.message;}
  finally{busy=false;close.disabled=false;input.disabled=false;q('[data-upload] button').disabled=false;if(ready())paint();}
 }
 q('[data-upload]').onsubmit=ev=>{
  ev.preventDefault();const files=[...input.files];if(!files.length)return;
  void run(async()=>{
   let count=0;const errors=[];
   for(const file of files)try{if(await uploadPrivateImage(ctx,file))count++;}
   catch(error){errors.push(file.name+': '+error.message);}
   input.value='';
   return {count,errors};
  });
 };
 form.onsubmit=ev=>{
  ev.preventDefault();const imageId=options.value;
  if(!available.some(img=>img.id===imageId))return;
  void run(async()=>({count:Number(await linkPrivateImage(ctx,imageId)),errors:[]}));
 };
 document.body.append(dialog);dialog.showModal();void readAvailable();
}
window.openPlaceImageAuthoring=openImageAuthoring;
async function migrateOld(){
 const old=state.old.filter(i=>i.location_id===state.target);
 for(const a of old){
  try{
   let image=state.images.find(i=>i.storage_bucket==='campaign-location-assets'&&i.storage_path===a.storage_path);
   if(!image){const rows=await dbJson('campaign_images',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({campaign_id:id(),title:a.title||'Platsbild',storage_bucket:'campaign-location-assets',storage_path:a.storage_path,source:'legacy'})});image=rows?.[0]}
   if(image&&!state.links.some(l=>l.image_id===image.id&&l.object_type==='place'&&l.object_id===a.location_id)){
    await dbJson('campaign_image_links',{method:'POST',body:JSON.stringify({campaign_id:id(),image_id:image.id,object_type:'place',object_id:a.location_id,sort_order:a.sort_order||0,player_visible:!!a.player_visible,is_primary:(a.sort_order||0)===0&&!state.links.some(l=>l.is_primary&&l.object_id===a.location_id)})});
   }
  }catch(err){notice('Import av äldre bilder avbröts: '+err.message);break}
 }
 await refresh();
}
function wire(){
 host().querySelector('#cilType').onchange=ev=>{state.type=ev.target.value;state.target='';state.search='';refresh()};
 host().querySelector('#cilSearch').oninput=ev=>{state.search=ev.target.value;const q=state.search.toLowerCase();host().querySelectorAll('[data-target]').forEach(b=>{b.hidden=!b.textContent.toLowerCase().includes(q)})};
 host().querySelector('#cilReload').onclick=refresh;
 host().querySelectorAll('[data-target]').forEach(b=>b.onclick=()=>{state.target=b.dataset.target;render()});
 host().querySelectorAll('[data-command]').forEach(b=>b.onclick=()=>action(b.closest('[data-link]').dataset.link,b.dataset.command,b.closest('[data-link]')));
 host().querySelectorAll('.cil-caption').forEach(el=>el.onchange=async()=>{try{await mutate('campaign_image_links','?id=eq.'+el.closest('[data-link]').dataset.link,{caption:el.value})}catch(err){notice(err.message)}});
 const files=host().querySelector('#cilFiles');if(files)files.onchange=ev=>upload([...ev.target.files]);
 const link=host().querySelector('#cilLink');if(link)link.onclick=async()=>{try{await attach(host().querySelector('#cilExisting').value)}catch(err){notice(err.message)}};
 const migrate=host().querySelector('#cilMigrate');if(migrate)migrate.onclick=migrateOld;
}
window.openCampaignImageLibrary=async function(type,target){
 if(typeof activeUser!=='function'||!activeUser()?.admin)return;
 await openAdminSection('overview');
 document.getElementById('adminOverview')?.classList.add('hidden');
 document.querySelectorAll('#admin .admin-detail').forEach(el=>el.classList.add('hidden'));
 document.getElementById('adminOverviewBtn')?.classList.remove('hidden');
 const h=document.getElementById('adminPageTitle');if(h)h.textContent='Kampanjens bildbibliotek';
 const sub=document.getElementById('adminPageSubtitle');if(sub)sub.textContent='Alla kampanjbilder på ett ställe';
 host().classList.remove('hidden');
 state.type=types[type]?type:'place';state.target=target||'';state.search='';
 await refresh();
};
const oldOpen=window.openAdminSection;
window.openAdminSection=async function(key,...rest){
 if(key==='images')return window.openCampaignImageLibrary();
 host()?.classList.add('hidden');
 return oldOpen.apply(this,[key,...rest]);
};
})();