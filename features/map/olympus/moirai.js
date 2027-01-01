import {button,node} from './panels.js';

const labels={planned:'Planerad',active:'Aktiv',resolved:'Avslutad',disabled:'Avstängd'};

// Only the GM's current map participates. A location can have several
// polygons and a campaign event can have more than one linked location.
export function linkedEvents(v,areas,links,events){
  const places=new Map();
  for(const a of areas){
    if(!a.location_id||a.map_id&&a.map_id!==v.map.id||a.campaign_id&&a.campaign_id!==v.campaign)continue;
    if(!places.has(a.location_id))places.set(a.location_id,a.name||'Plats');
  }
  const locations=new Map();
  for(const link of links){
    if(!places.has(link.location_id)||link.campaign_id&&link.campaign_id!==v.campaign)continue;
    if(!locations.has(link.event_id))locations.set(link.event_id,new Set());
    locations.get(link.event_id).add(places.get(link.location_id));
  }
  const rows=[];
  for(const e of events){
    const names=locations.get(e.id);
    if(!e.id||e.campaign_id!==v.campaign||!names)continue;
    rows.push({id:e.id,name:e.name||'Händelse',status:e.status,places:[...names].join(' · '),
      trigger:e.trigger_text||'',summary:e.summary||'',readAloud:e.read_aloud||''});
  }
  return rows;
}

// Reuse the same campaign cache and status command as the location panel.
// Trigger text is a GM note. It never schedules a write or runs as code.
export function readEvents(v,location){
  if(!v.gm||v.separateBoard&&(v.encounter||v.pausedEncounter)||
     typeof activeCampaignMap==='undefined'||activeCampaignMap?.id!==v.map.id||
     activeCampaignMap.campaign_id!==v.campaign||centralCampaignId!==v.campaign||
     !adventureCanManage()||!campaignContentReady)return null;
  const areas=location?campaignMapAreas.filter(a=>a.location_id===location):campaignMapAreas;
  return linkedEvents(v,areas,campaignLocationEventLinks,campaignEvents);
}

export function mountEvents(root,v,ui){
  const doc=root.ownerDocument;
  let previous,pending,disposed=false;
  const valid=()=>!disposed&&ui.current()===v;
  const nextStatus=row=>row.status==='active'?'resolved':row.status==='planned'?'active':null;
  async function change(row){
    if(pending||!valid()||v.busy)return;
    const target=nextStatus(row);
    const current=readEvents(v)?.find(entry=>entry.id===row.id);
    if(!target||!current||current.status!==row.status){update();return;}
    pending=row.id;update();
    try{
      await setCampaignEventStatusFromMap(row.id,target);
      if(!valid())return;
      const saved=readEvents(v)?.find(entry=>entry.id===row.id);
      if(saved)ui.notify(saved.status===target?row.name+' · '+labels[target]:'Statusändringen kunde inte bekräftas.');
    }catch{if(valid())ui.notify('Kunde inte ändra händelsens status.');}
    finally{pending=null;if(valid()){update();ui.refresh();}}
  }
  function update(){
    if(!valid())return;
    const rows=readEvents(v);
    const signature=JSON.stringify([rows,pending,!!v.busy,!!v.separateBoard]);
    if(signature===previous)return;
    previous=signature;
    const scroll=root.scrollTop;
    const opened=new Set(Array.from(root.querySelectorAll('details[open]'),el=>el.dataset.id));
    root.replaceChildren();
    if(!rows?.length){
      const empty=rows?'Inga händelser är kopplade till platserna på den här kartan.':
        v.separateBoard?'Platsens händelser visas på utforskningskartan.':'Kartans händelser är inte tillgängliga ännu.';
      root.append(node(doc,'p',empty));return;
    }
    for(const row of rows){
      const line=node(doc,'div',null,'om-line'),info=node(doc,'details'),head=node(doc,'summary');
      info.dataset.id=row.id;info.open=opened.has(row.id);
      const tag=node(doc,'span',Object.hasOwn(labels,row.status)?labels[row.status]:'Okänd');
      if(row.status==='active')tag.className='om-active';
      const meta=node(doc,'small');meta.append(tag,' · '+row.places);
      head.append(node(doc,'b',row.name),meta);
      info.append(head);
      for(const [name,value] of [['Utlösare · SL avgör',row.trigger],['Sammanfattning',row.summary],['Läs högt',row.readAloud]]){
        if(value)info.append(node(doc,'small',name),node(doc,'p',value));
      }
      if(!row.trigger&&!row.summary&&!row.readAloud)info.append(node(doc,'p','Ingen beskrivning.'));
      if(window.aleaTreasures)info.append(button(doc,'Skatter',()=>{
        if(!valid()||!readEvents(v)?.some(e=>e.id===row.id))return;
        window.focus();
        window.aleaTreasures.event(row.id);
      },'Visa händelsens skatter i kartfönstret'));
      line.append(info);
      if(nextStatus(row)){
        const active=row.status==='active',label=active?'Avsluta':'Aktivera';
        const action=button(doc,pending===row.id?'Sparar…':label,()=>change(row),'Ändra händelsens status');
        action.setAttribute('aria-label',label+' '+row.name);
        action.disabled=!!pending||!!v.busy;line.append(action);
      }
      root.append(line);
    }
    root.scrollTop=scroll;
  }
  return {update,destroy(){disposed=true;root.replaceChildren();}};
}
