import { isId, query } from './data.js';
import { adminScope, syncAdminPicker } from './admin-scope.js';
import { contentTypes, renderCampaignContent } from './campaign-content.js';
import { verifiedHonorImageUrl } from '../../features/honors/honors-image-resolver.js';

const posterFrameKey='arcane-campaign-poster-frame';

const bucket='campaign-location-assets';
const imageFields='id,campaign_id,title,storage_bucket,storage_path,mime_type';
const medalFields='id,campaign_id,name,description,image_asset_id';
const typeOk=/^image\/(?:png|jpeg|webp)$/;
const node=(tag,text,cls)=>Object.assign(document.createElement(tag),{
  ...(text!=null ? {textContent:text}:{}),...(cls ? {className:cls}:{})
});
const button=(text,action,cls='cb-button')=>{
  const el=node('button',text,cls);el.type='button';el.addEventListener('click',action);return el;
};
const filter=(campaign,rest={})=>({campaign_id:'eq.'+campaign,...rest});
const matchScope=(scope)=>typeof centralReady!=='undefined' && centralReady &&
  scope.id===centralCampaignId && scope.user===supabaseSession?.user?.id;
const canEdit=(scope)=>scope?.mode==='admin'&&adminScope.valid(scope);
const assertScope=(scope,write=false)=>{
  if(!(scope?.mode==='admin' ? canEdit(scope) : !write&&matchScope(scope)))
    throw Error('Kampanjen eller behörigheten har ändrats.');
};
const verifyAdmin=async scope=>{
  if(!await adminScope.verify(scope))throw Error('Kampanjen eller behörigheten har ändrats.');
};
const rest=(scope,path,options)=>{
  assertScope(scope,!!options?.method);
  return dbJson(path,options);
};
const pathSafe=(path,id)=>typeof path==='string' && !/[\\\u0000-\u001f]/.test(path) && path.startsWith(id+'/') &&
  path.split('/').every(part=>part && part!=='.' && part!=='..');
export const imageInCampaign=(image,id)=>image?.campaign_id===id && isId(image.id) &&
  image.storage_bucket===bucket && pathSafe(image.storage_path,id) && (!image.mime_type || typeOk.test(image.mime_type));
export const medalInCampaign=(medal,id)=>isId(medal?.id) && (medal.campaign_id==null || medal.campaign_id===id);
export const readSlots=(get,id)=>get(query('campaign_presentation',filter(id,{select:'poster_image_id,banner_image_id,medal_id',limit:1}))).then(rows=>rows?.[0]??null);
export const imageAt=(get,id,selected)=>isId(selected) ? get(query('campaign_images',filter(id,{id:'eq.'+selected,select:imageFields,limit:1})))
  .then(rows=>rows.find(image=>image.id===selected && imageInCampaign(image,id))??null):Promise.resolve(null);
export const medalsFor=async(get,id,selected)=>{
  if(selected && !isId(selected))return [];
  const rows=await get(query('arcane_trophy_public_definitions',{select:medalFields,category:'eq.medal',status:'eq.active',
    visibility:'eq.public',or:'(campaign_id.is.null,campaign_id.eq.'+id+')',order:'name.asc',...(selected ? {id:'eq.'+selected,limit:1}:{})}));
  return rows.filter(m=>medalInCampaign(m,id) && (!selected || m.id===selected));
};
export const presentationPayload=(id,description,poster,banner,medal)=>{
  if(!isId(id) || [poster,banner,medal].some(value=>value && !isId(value))) throw Error('Ogiltig kampanjkoppling.');
  return {p_campaign_id:id,p_description:description,p_poster_image_id:poster||null,p_banner_image_id:banner||null,p_medal_id:medal||null};
};
export async function uploadImage(scope,file){
  if(!matchScope(scope))throw Error('Välj en befintlig bild i kampanjens bibliotek.');
  await verifyAdmin(scope);
  if(!matchScope(scope))throw Error('Spelkampanjen har ändrats.');
  if(!file || !typeOk.test(file.type) || !file.size || file.size>20*1024*1024)
    throw Error('Välj PNG, JPEG eller WebP, högst 20 MB.');
  const path=scope.id+'/library/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-140);
  const object='object/'+bucket+'/'+encodeStoragePath(path);
  const uploaded=await locationAssetStorageFetch(object,{method:'POST',headers:{'Content-Type':file.type,'x-upsert':'false'},body:file});
  if(!uploaded.ok)throw Error('Uppladdningen misslyckades ('+uploaded.status+').');
  assertScope(scope,true);
  const rows=await rest(scope,'campaign_images',{method:'POST',body:JSON.stringify({
    campaign_id:scope.id,title:file.name.replace(/\.[^.]+$/,'')||'Kampanjbild',storage_bucket:bucket,storage_path:path,mime_type:file.type,source:'upload'
  })});
  const image=rows?.[0];
  if(!imageInCampaign(image,scope.id)) throw Error('Bilden kunde inte registreras.');
  return image;
}
async function imageUrl(scope,image){
  if(!imageInCampaign(image,scope.id))return '';
  assertScope(scope);
  const response=await locationAssetStorageFetch('object/'+bucket+'/'+encodeStoragePath(image.storage_path),{method:'GET',signal:AbortSignal.timeout(10000)});
  if(!response.ok)return '';
  const blob=await response.blob();
  assertScope(scope);
  return typeOk.test(blob.type) ? URL.createObjectURL(blob):'';
}
async function medalUrl(medal){
  const key=medal?.image_asset_id;
  if(!key)return '';
  const images=await window.ArcaneAwardRenderer?.trophyImageUrls?.([key]);
  return images?.get(key)||'';
}
export async function bookPresentation(scope,get){
  const slots=await readSlots(get,scope.id);
  if(!slots)return null;
  const [banner,medals]=await Promise.all([
    imageAt(get,scope.id,slots.banner_image_id),
    slots.medal_id ? get(query('rpc/campaign_linked_medal',{p_campaign_id:scope.id})).catch(()=>[]):[]
  ]);
  const medal=medals.find(row=>row.id===slots.medal_id)??null;
  const [bannerUrl,art]=await Promise.all([imageUrl(scope,banner).catch(()=>''),medalUrl(medal).catch(()=>'')]);
  if(!matchScope(scope)){if(bannerUrl)URL.revokeObjectURL(bannerUrl);return null;}
  return {bannerUrl,medal:medal&&{...medal,art}};
}

let entry,poster,posterUrl='',scopeKey='',admin,generation=0,onOpen,playScope;
function resetPoster(){
  const slot=document.getElementById('currentCampaignPoster');
  if(slot)slot.hidden=true;
  poster?.remove();poster=null;
  if(posterUrl)URL.revokeObjectURL(posterUrl);posterUrl='';
  if(entry)entry.hidden=false;
}
export async function readPosterFrame(get){
  const rows=await get(query('arcane_system_assets',{
    select:'asset_key,asset_path',asset_key:'eq.'+posterFrameKey,limit:1
  }));
  return verifiedHonorImageUrl(rows?.find(row=>row.asset_key===posterFrameKey))||'';
}
async function loadPosterFrame(get,card,isCurrent){
  const url=await readPosterFrame(get);
  if(!url || !isCurrent())return;
  const frame=node('img',null,'cb-poster-frame');frame.alt='';frame.decoding='async';
  frame.src=url;
  await frame.decode();
  if(!isCurrent())return;
  card.append(frame);
  card.classList.add('cb-poster-with-frame');
}
async function updatePoster(scope,seq){
  const slot=document.getElementById('currentCampaignPoster');
  if(!slot)return;
  const get=path=>rest(scope,path);
  try{
    const [slots,campaign]=await Promise.all([
      readSlots(get,scope.id).catch(()=>null),
      get(query('campaigns',{id:'eq.'+scope.id,select:'id,name',limit:1})).then(rows=>rows.find(row=>row.id===scope.id))
    ]);
    if(!campaign?.name || seq!==generation || !matchScope(scope))return;
    poster=button('',()=>{
      if(seq===generation && matchScope(scope))onOpen?.();
    },'cb-campaign-poster');
    const copy=node('span',null,'cb-poster-copy');
    const divider=node('span',null,'cb-poster-divider');divider.setAttribute('aria-hidden','true');
    copy.append(node('strong',campaign.name),divider,node('span','Öppna kampanjboken →','cb-poster-cta'));
    poster.append(node('span','Aktuell kampanj','cb-poster-label'),copy);
    slot.replaceChildren(poster);slot.hidden=false;if(entry)entry.hidden=true;
    const card=poster;
    void loadPosterFrame(get,card,()=>poster===card && seq===generation && matchScope(scope)).catch(()=>{});
    const image=await imageAt(get,scope.id,slots?.poster_image_id);
    if(!image || seq!==generation || !matchScope(scope))return;
    const url=await imageUrl(scope,image);if(!url)return;
    if(seq!==generation || !matchScope(scope)){URL.revokeObjectURL(url);return;}
    posterUrl=url;
    const art=node('img',null,'cb-poster-art');art.alt='';art.decoding='async';
    art.addEventListener('error',()=>{art.remove();URL.revokeObjectURL(url);if(posterUrl===url)posterUrl='';},{once:true});
    art.src=url;poster.prepend(art);
  }catch{ /* Missing metadata or media must not prevent use of the book. */ }
}
function select(label,rows,selected,empty){
  const wrap=node('label',label),el=node('select');
  el.add(new Option(empty,''));
  for(const item of rows)el.add(new Option(item.title||item.name||'Namnlös',item.id));
  const unknown=selected && !rows.some(item=>item.id===selected);
  if(unknown){const option=new Option('Tidigare koppling är inte längre valbar',selected);option.disabled=true;el.add(option);}
  el.value=selected||'';wrap.append(el);return {wrap,el,unknown};
}
export async function addCampaignParticipant({scope,verify,write,userId,role}){
  if(scope?.mode!=='admin'||!isId(scope.id)||!isId(userId)||!['player','gm'].includes(role))
    throw Error('Välj en befintlig användare och en roll.');
  if(!await verify())throw Error('Kampanjen eller behörigheten har ändrats.');
  const rows=await write('campaign_members',{
    method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},
    body:JSON.stringify({campaign_id:scope.id,user_id:userId,role})
  });
  if(!rows?.some(row=>row.campaign_id===scope.id&&row.user_id===userId&&row.role===role))
    throw Error('Deltagaren kan redan vara med. Ingen befintlig roll ändrades.');
}

function participantEditor(scope,settings,refreshPeople){
  const block=node('details',null,'cb-campaign-people');
  const summary=node('summary','Lägg till deltagare');
  const notice=node('p','');notice.setAttribute('role','status');
  block.append(summary,notice);
  block.addEventListener('toggle',async()=>{
    if(!block.open||block.querySelector('form')||notice.textContent)return;
    notice.textContent='Hämtar användare…';
    try{
      const get=path=>rest(scope,path);
      const [profiles,members]=await Promise.all([
        get(query('profiles',{select:'id,display_name',order:'display_name.asc,id.asc'})),
        get(query('campaign_members',filter(scope.id,{select:'campaign_id,user_id'})))
      ]);
      if(!settings.open||!canEdit(scope))return;
      const included=new Set(members.filter(m=>m.campaign_id===scope.id).map(m=>m.user_id));
      const available=profiles.filter(x=>isId(x.id)&&typeof x.display_name==='string'&&x.display_name.trim()&&!included.has(x.id));
      const user=select('Befintlig användare',available.map(x=>({
        id:x.id,name:available.some(other=>other.id!==x.id&&other.display_name===x.display_name)
          ? x.display_name+' ('+x.id.slice(0,8)+')':x.display_name
      })),'','Välj användare…');
      const role=select('Roll',[{id:'player',name:'Spelare'},{id:'gm',name:'SL'}],'player','Välj roll…');
      const form=node('form',null,'cb-settings-form'),save=node('button','Lägg till i kampanjen','cb-button');save.type='submit';
      user.el.required=true;role.el.required=true;save.disabled=!available.length;
      form.append(user.wrap,role.wrap,save);block.append(form);
      notice.textContent=available.length?'Deltagaren får tillgång till den här kampanjen. Ingen rollperson flyttas.':'Inga fler namngivna användare att välja.';
      form.onsubmit=async ev=>{
        ev.preventDefault();if(save.disabled||!settings.open||!activeUser()?.admin)return;
        save.disabled=true;
        const chosen=user.el.value;
        try{
          await addCampaignParticipant({scope,userId:chosen,role:role.el.value,
            verify:async()=>await adminScope.verify(scope)&&settings.open&&!!activeUser()?.admin,
            write:(path,opts)=>rest(scope,path,opts)});
          if(!settings.open||!canEdit(scope))return;
          [...user.el.options].find(x=>x.value===chosen)?.remove();
          user.el.value='';notice.textContent='Deltagaren lades till i den valda kampanjen.';
          void refreshPeople();
        }catch(error){if(settings.open&&canEdit(scope))notice.textContent=error.message;}
        finally{save.disabled=user.el.options.length<=1;}
      };
    }catch{if(settings.open&&canEdit(scope))notice.textContent='Användarlistan kunde inte hämtas.';}
  });
  return block;
}

async function campaignPeople(get,id){
  const [members,characters]=await Promise.all([
    get(query('campaign_members',filter(id,{select:'campaign_id,user_id,role',order:'role.asc,user_id.asc'}))),
    get(query('characters',filter(id,{select:'id,campaign_id,owner_id,name',is_npc:'eq.false',order:'name.asc'}))),
  ]);
  const scoped=members.filter(row=>row.campaign_id===id&&isId(row.user_id));
  const ids=[...new Set(scoped.map(row=>row.user_id))];
  const profiles=(await Promise.all(Array.from({length:Math.ceil(ids.length/40)},(_,i)=>
    get(query('profiles',{select:'id,display_name',id:'in.('+ids.slice(i*40,i*40+40).join(',')+')'})).catch(()=>[])
  ))).flat();
  const names=new Map(profiles.filter(row=>ids.includes(row.id)).map(row=>[row.id,row.display_name]));
  const label=(members,empty)=>members.map(row=>names.get(row.user_id)||'Kampanjdeltagare').join(', ')||empty;
  return {gm:label(scoped.filter(row=>row.role==='gm'),'Ingen SL vald'),
    players:label(scoped.filter(row=>row.role==='player'),'Inga spelare tillagda'),
    characters:characters.filter(row=>row.campaign_id===id).map(row=>row.name||'Namnlös')};
}
function renderCampaignPeople(people){
  const section=node('section',null,'cb-campaign-people');
  section.append(node('h3','Deltagare och rollpersoner'));
  if(!people){section.append(node('p','Kampanjens deltagare kunde inte hämtas.'));return section;}
  const rows=node('dl');
  for(const [key,value] of [['SL',people.gm],['Spelare',people.players],['Rollpersoner',people.characters.join(', ')||'Inga rollpersoner kopplade']]){
    rows.append(node('dt',key),node('dd',value));
  }
  section.append(rows);return section;
}
async function openAdmin(scope){
  if(admin?.open || !await adminScope.verify(scope) || admin?.open)return;
  const settings=node('dialog',null,'cb-campaign-settings');admin=settings;
  settings.setAttribute('aria-label','Redigera kampanj');
  document.body.append(settings);
  const adminTimer=setInterval(()=>{if(!canEdit(scope))settings.close();},250);
  settings.addEventListener('close',()=>{settings.remove();clearInterval(adminTimer);if(admin===settings)admin=null;},{once:true});
  const heading=node('h2','Kampanjpresentation');
  const close=button('Stäng',()=>settings.close());
  const notice=node('p','Hämtar kampanjens inställningar…','cb-status');notice.setAttribute('role','status');
  settings.append(heading,notice,close);settings.showModal();
  void loadSettings();
  async function loadSettings(){
    const get=path=>rest(scope,path);
    try{
      const [campaigns,slots,images,medals]=await Promise.all([
        get(query('campaigns',{id:'eq.'+scope.id,select:'id,name,description',limit:1})),
        readSlots(get,scope.id),get(query('campaign_images',filter(scope.id,{select:imageFields,order:'title.asc'}))),
        medalsFor(get,scope.id)
      ]);
      if(!canEdit(scope)||!settings.open)return;
      const campaign=campaigns.find(row=>row.id===scope.id);
      if(!campaign)throw Error('Kampanjen kan inte läsas.');
      heading.textContent=campaign.name;
      let people=renderCampaignPeople(null);
      people.lastChild.textContent='Hämtar kampanjens deltagare…';
      async function refreshPeople(){
        const result=await campaignPeople(get,scope.id).catch(()=>null);
        if(canEdit(scope)&&settings.open){
          const updated=renderCampaignPeople(result);people.replaceWith(updated);people=updated;
        }
      }
      settings.append(people);
      if(activeUser()?.admin)settings.append(participantEditor(scope,settings,refreshPeople));
      settings.append(renderCampaignContent({scope,rest:(path,options)=>rest(scope,path,options),
        verify:()=>adminScope.verify(scope),valid:()=>settings.open&&canEdit(scope)}),node('h3','Kampanjpresentation'));
      void refreshPeople();
      const form=node('form',null,'cb-settings-form');
      const description=node('textarea');description.value=campaign.description||'';description.rows=4;
      const descriptionLabel=node('label','Kampanjbeskrivning');descriptionLabel.append(description);
      const safeImages=images.filter(i=>imageInCampaign(i,scope.id));
      const poster=select('Affischbild på förstasidan',safeImages,slots?.poster_image_id,'Ingen affischbild');
      const banner=select('Banner i Kampanjboken',safeImages,slots?.banner_image_id,'Ingen bokbanner');
      const medal=select('Befintlig medalj från Troférummet',medals,slots?.medal_id,'Ingen kampanjmedalj');
      const save=node('button','Spara kampanjpresentation','cb-button');save.type='submit';
      const upload=(target,caption)=>{
        const wrap=node('label',caption);const file=node('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';wrap.append(file);
        file.onchange=async()=>{
          if(!file.files[0] || save.disabled)return;
          save.disabled=true;notice.textContent='Laddar upp bilden…';
          try{
            const row=await uploadImage(scope,file.files[0]);
            if(!canEdit(scope)||!form.isConnected)return;
            for(const field of [poster,banner])field.el.add(new Option(row.title,row.id));
            target.el.value=row.id;notice.textContent='Bilden finns i biblioteket. Spara för att visa den för kampanjens spelare.';
          }catch(error){if(form.isConnected)notice.textContent=error.message;}
          finally{file.value='';save.disabled=false;}
        };
        return wrap;
      };
      form.append(descriptionLabel,poster.wrap,banner.wrap);
      if(matchScope(scope))form.append(upload(poster,'Ladda upp affischbild'),upload(banner,'Ladda upp bokbanner'));
      else form.append(node('p','Välj bilder som redan finns i den valda kampanjens bildbibliotek.','cb-caption'));
      form.append(medal.wrap,
        node('p',medals.length?'Kopplingen visar medaljen i boken men delar inte ut den.':'Ingen befintlig medalj är tillgänglig för den här kampanjen.','cb-caption'),save);
      form.onsubmit=async ev=>{
        ev.preventDefault();if(save.disabled)return;save.disabled=true;notice.textContent='Sparar…';
        try{
          await verifyAdmin(scope);
          if(!settings.open)return;
          const payload=presentationPayload(scope.id,description.value,poster.el.value,banner.el.value,medal.el.value);
          for(const [field,item] of [[poster,payload.p_poster_image_id],[banner,payload.p_banner_image_id],[medal,payload.p_medal_id]]){
            if(item && [...field.el.options].find(o=>o.value===item)?.disabled)throw Error('Välj bort den tidigare otillgängliga kopplingen före sparning.');
          }
          const result=await rest(scope,'rpc/save_campaign_presentation',{method:'POST',body:JSON.stringify(payload)});
          if(result!==scope.id)throw Error('Kunde inte verifiera att kampanjen sparades.');
          if(!canEdit(scope)||!form.isConnected)return;
          notice.textContent='Kampanjpresentationen sparades.';
          if(playScope?.id===scope.id && matchScope(playScope)){resetPoster();void updatePoster(playScope,++generation);}
        }catch(error){if(form.isConnected)notice.textContent=error.message;}
        finally{save.disabled=false;}
      };
      notice.textContent='Valda bilder blir synliga för kampanjens spelare när du sparar.';
      settings.append(form);
    }catch{if(settings.open)notice.textContent='Kampanjinställningarna gick inte att läsa. DEV behöver stöd för kampanjpresentation.';}
  }
}
let categoryDialog;
function openCampaignCategory(scope,campaignName,type,legacy){
  if(type==='treasures'&&!categoryDialog?.open&&canEdit(scope)){
    window.aleaTreasures.admin({id:scope.id,name:campaignName,valid:()=>canEdit(scope),verify:()=>adminScope.verify(scope)});
    return;
  }
  if(categoryDialog?.open||!canEdit(scope)||!Object.hasOwn(contentTypes,type))return;
  const dialog=node('dialog',null,'cb-campaign-settings');categoryDialog=dialog;
  const title=contentTypes[type].label;
  dialog.setAttribute('aria-label',title);
  const content=renderCampaignContent({scope,onlyType:type,rest:(path,opts)=>rest(scope,path,opts),
    verify:()=>adminScope.verify(scope),valid:()=>dialog.open&&canEdit(scope)});
  content.open=true;
  const close=button('Stäng',()=>dialog.close());
  dialog.append(node('h2',title),node('p',campaignName,'cb-caption'),close,content);
  if(matchScope(scope)&&legacy){
    const full=button('Öppna full redigering för '+campaignName,async()=>{
      full.disabled=true;
      try{
        if(!await adminScope.verify(scope)||!dialog.open||!matchScope(scope))return;
        dialog.close();void legacy();
      }finally{full.disabled=false;}
    });
    dialog.append(full);
  }
  document.body.append(dialog);
  const guard=setInterval(()=>{if(!canEdit(scope))dialog.close();},250);
  dialog.addEventListener('close',()=>{clearInterval(guard);dialog.remove();if(categoryDialog===dialog)categoryDialog=null;},{once:true});
  dialog.showModal();
}
export function syncPresentation(scope,bookEntry,openBook){
  entry=bookEntry;onOpen=openBook;playScope=scope;
  const key=scope ? scope.user+'/'+scope.id : '';
  if(key!==scopeKey){
    scopeKey=key;resetPoster();
    if(!scope&&entry)entry.hidden=true;
    if(scope)void updatePoster(scope,++generation);
    else ++generation;
  }
  if(entry)entry.hidden=!scope||!!poster;
  syncAdminPicker(scope,openAdmin,openCampaignCategory);
}
