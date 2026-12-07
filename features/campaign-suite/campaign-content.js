import {isId,query} from './data.js';

export const contentTypes=Object.freeze({
  events:{table:'campaign_events',label:'Händelser',fields:'id,campaign_id,name,summary,status,player_visible,updated_at'},
  npcs:{table:'campaign_npcs',label:'SLP',rename:true},
  sites:{table:'campaign_sites',label:'Platsstruktur',rename:true},
  locations:{table:'campaign_locations',label:'Platser',rename:true},
  maps:{table:'campaign_maps',label:'Kartor',rename:true},
  enemies:{table:'campaign_monsters',label:'Fiender',rename:true},
  scenes:{table:'campaign_combat_scenes',label:'Stridsscener'},
  images:{table:'campaign_images',label:'Bildbibliotek',name:'title'},
  materials:{table:'campaign_materials',label:'Materiallagring',name:'title',visibility:{archived_at:'is.null'}},
  characters:{table:'characters',label:'Rollpersoner',visibility:{is_npc:'eq.false'}}
});
const privateEvent=row=>row?.status==='planned'&&row.player_visible===false;
const displaySize=25;

export function createCampaignContentClient({scope,rest,verify}){
  if(scope?.mode!=='admin'||!isId(scope.id)||!isId(scope.user))throw Error('Välj en kampanj att administrera.');
  const campaign=scope.id,user=scope.user;
  const filter={campaign_id:'eq.'+campaign};
  async function list(type,page=0){
    const definition=Object.hasOwn(contentTypes,type)?contentTypes[type]:null;
    if(!definition||!Number.isSafeInteger(page)||page<0||page>10000)throw Error('Ogiltigt val av kampanjinnehåll.');
    const name=definition.name||'name';
    const rows=await rest(query(definition.table,{...filter,...definition.visibility,select:definition.fields||'id,campaign_id,'+name,
      order:name+'.asc,id.asc',limit:displaySize+1,offset:page*displaySize}));
    const scoped=rows.filter(row=>row.campaign_id===campaign&&isId(row.id));
    return {rows:scoped.slice(0,displaySize),hasMore:scoped.length>displaySize};
  }
  async function saveEvent({id,original,name,summary}){
    const title=String(name??'').trim(),description=String(summary??'').trim();
    if(!isId(id)||!title||title.length>160||description.length>6000)throw Error('Ange ett namn och högst 6 000 tecken i sammanfattningen.');
    if(original&&(!privateEvent(original)||original.campaign_id!==campaign||original.id!==id||typeof original.updated_at!=='string'))
      throw Error('Bara privata planerade händelser i den valda kampanjen kan ändras här.');
    if(!await verify())throw Error('Kampanjen eller behörigheten har ändrats.');
    const values={name:title,summary:description};
    const url=original?query('campaign_events',{...filter,id:'eq.'+id,status:'eq.planned',player_visible:'eq.false',
      updated_at:'eq.'+original.updated_at,select:contentTypes.events.fields}):'campaign_events';
    const payload=original?values:{...values,id,campaign_id:campaign,created_by:user,status:'planned',player_visible:false};
    const rows=await rest(url,{method:original?'PATCH':'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(payload)});
    const row=rows?.find(item=>item.id===id&&item.campaign_id===campaign);
    if(!row||!privateEvent(row))throw Error('Kunde inte bekräfta sparningen. Läs om kampanjens händelser.');
    return row;
  }
  async function rename(type,{original,name}){
    const definition=Object.hasOwn(contentTypes,type)?contentTypes[type]:null;
    const value=String(name??'').trim();
    if(!definition?.rename||!isId(original?.id)||original.campaign_id!==campaign||typeof original.name!=='string')
      throw Error('Bara poster i den valda kampanjen kan byta namn här.');
    if(!value||value.length>160)throw Error('Ange ett namn på högst 160 tecken.');
    if(!await verify())throw Error('Kampanjen eller behörigheten har ändrats.');
    const path=query(definition.table,{...filter,id:'eq.'+original.id,name:'eq.'+original.name,select:'id,campaign_id,name'});
    const rows=await rest(path,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({name:value})});
    const row=rows?.find(item=>item.id===original.id&&item.campaign_id===campaign&&item.name===value);
    if(!row)throw Error('Kunde inte bekräfta namnbytet. Läs om kampanjens innehåll.');
    return row;
  }
  return {list,saveEvent,rename};
}

const node=(tag,text)=>Object.assign(document.createElement(tag),text!==undefined?{textContent:text}:{});
const button=(text,action)=>{
  const el=node('button',text);el.type='button';el.addEventListener('click',action);return el;
};
export function renderCampaignContent({scope,rest,verify,valid,onlyType}){
  const api=createCampaignContentClient({scope,rest,verify});
  const section=node('details');section.className='cb-content-admin';
  const heading=node('summary','Kampanjinnehåll');
  const label=node('label','Innehållstyp '),type=node('select');
  for(const [key,def] of Object.entries(contentTypes))type.append(new Option(def.label,key));
  label.append(type);
  if(onlyType&&Object.hasOwn(contentTypes,onlyType)){type.value=onlyType;label.hidden=true;heading.hidden=true;}
  const notice=node('p','');notice.setAttribute('role','status');
  const body=node('div');
  section.append(heading,label,notice,body);
  let generation=0,page=0,draft=null;
  const active=()=>section.isConnected&&valid();
  async function load(){
    const token=++generation,key=type.value;
    body.replaceChildren();notice.textContent='Hämtar innehåll…';
    try{
      const data=await api.list(key,page);
      if(!active()||token!==generation)return;
      notice.textContent=data.rows.length?'':'Inget registrerat i den här kampanjen.';
      const create=button('+ Lägg till privat händelse',()=>edit());
      if(key==='events'){
        body.append(create,node('p','Bara privata planerade händelser kan redigeras här. Inget publiceras vid sparning.'));
      }else body.append(node('p',contentTypes[key].rename?'Du kan byta namn här utan att byta spelkampanj.':'Översikt över den valda kampanjens innehåll. Redigeringen är ännu inte ansluten här.'));
      if(data.rows.length){
        const list=node('ul');
        for(const row of data.rows){
          const li=node('li');
          const name=row[contentTypes[key].name||'name']||'Namnlös';
          li.append(node('span',name));
          if(key==='events'&&privateEvent(row)){
            const editButton=button('Redigera',()=>edit(row));editButton.setAttribute('aria-label','Redigera '+name);li.append(editButton);
          }
          if(contentTypes[key].rename&&typeof row.name==='string'){
            const renameButton=button('Byt namn',()=>rename(key,row));renameButton.setAttribute('aria-label','Byt namn på '+name);li.append(renameButton);
          }
          list.append(li);
        }
        body.append(list);
      }
      if(page>0)body.append(button('Föregående',()=>{page--;void load();}));
      if(data.hasMore)body.append(button('Nästa',()=>{page++;void load();}));
    }catch(error){if(active()&&token===generation)notice.textContent=error.message||'Kunde inte läsa kampanjens innehåll.';}
  }
  function rename(key,original){
    if(!active())return;
    ++generation;draft=original.id;type.disabled=true;
    const card=node('div'),label=node('label','Nytt namn');
    const name=node('input');name.required=true;name.maxLength=160;name.value=original.name;label.append(name);
    const cancel=button('Avbryt',()=>{draft=null;type.disabled=false;void load();});
    const save=button('Spara namn',async()=>{
      if(save.disabled||!name.reportValidity())return;
      save.disabled=true;cancel.disabled=true;notice.textContent='Sparar…';
      try{
        await api.rename(key,{original,name:name.value});
        if(!active())return;
        draft=null;type.disabled=false;await load();
        if(active())notice.textContent='Namnet sparades i den valda kampanjen.';
      }catch(error){if(active())notice.textContent=error.message;}
      finally{save.disabled=false;cancel.disabled=false;}
    });
    card.append(label,save,cancel);body.replaceChildren(card);notice.textContent='Bara namnet ändras.';name.focus();
  }
  function edit(original){
    if(!active())return;
    ++generation;draft=original?.id||crypto.randomUUID();
    const card=node('div'),title=node('label','Händelsens namn'),desc=node('label','Sammanfattning för SL');
    const name=node('input');name.required=true;name.maxLength=160;name.value=original?.name||'';
    const summary=node('textarea');summary.rows=3;summary.maxLength=6000;summary.value=original?.summary||'';
    title.append(name);desc.append(summary);
    const save=button('Spara privat händelse',async()=>{
      if(save.disabled||!name.reportValidity())return;
      save.disabled=true;cancel.disabled=true;type.disabled=true;notice.textContent='Sparar…';
      try{
        await api.saveEvent({id:draft,original,name:name.value,summary:summary.value});
        if(!active())return;
        draft=null;type.disabled=false;await load();
        if(active())notice.textContent='Den privata händelsen sparades i den valda kampanjen.';
      }catch(error){if(active())notice.textContent=error.message;}
      finally{save.disabled=false;cancel.disabled=false;type.disabled=Boolean(draft);}
    });
    const cancel=button('Avbryt',()=>{draft=null;type.disabled=false;void load();});
    card.append(title,desc,save,cancel);
    type.disabled=true;body.replaceChildren(card);notice.textContent='Privat för SL.';name.focus();
  }
  type.addEventListener('change',()=>{page=0;void load();});
  section.addEventListener('toggle',()=>{if(section.open&&!draft&&active())void load();});
  return section;
}
