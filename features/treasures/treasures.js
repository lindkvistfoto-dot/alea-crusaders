import {treasureClient,treasureStatus,distribution} from './client.js';
import './treasures.css';

function el(tag,text,cls){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function button(label,run,cls=''){
  const node=el('button',label,'btn '+cls);
  node.type='button';
  node.onclick=run;
  return node;
}
function select(label,choices,value=''){
  const node=el('select');
  node.setAttribute('aria-label',label);
  for(const [id,title] of choices)node.append(new Option(title,id));
  node.value=value;
  return node;
}
const names={coin:'Mynt',jewel:'Juvel',weapon:'Vapen',artifact:'Magisk artefakt',equipment:'Utrustning',item:'Föremål'};
const statuses={planned:'Planerad',active:'Aktiv',resolved:'Avslutad',disabled:'Avstängd'};
const characterName=c=>c.identity?.namn||c.name||'Namnlös rollperson';
const errorText=err=>err.name==='TimeoutError'||err instanceof TypeError
  ?'Kunde inte bekräfta svaret. Uppdatera listan innan du försöker igen.'
  :err.message||'Kunde inte läsa kampanjens skatter.';

// No reads during animation or map polling. A new room panel mounts once.
// A slow response for a previous polygon cannot populate the next one.
function mountRoom(panel,location){
  if(!location||panel.querySelector('.map-location-items,.group-treasure-button'))return;
  if(!adventureCanManage()){
    panel.append(button('Gruppens skatter',()=>openTreasures({group:true,fromMap:true}),'group-treasure-button'));
    return;
  }
  const campaign=centralCampaignId,user=activeUser()?.id,key=panel.locationView.key;
  const section=el('div',null,'map-location-section map-location-items');
  const summary=el('div','Läser skatter …','map-location-empty');
  const valid=()=>section.isConnected&&panel.locationView?.key===key&&adventureCanManage()&&
    campaign===centralCampaignId&&!!user&&activeUser()?.id===user;
  const client=treasureClient({campaign,valid,request:dbJson});
  const open=button('Hantera skatter',()=>{if(valid())openTreasures({location,fromMap:true});});
  section.append(el('h4','Föremål och skatter'),summary,open);
  panel.append(section);
  let generation=0;
  section.refresh=async()=>{
    const version=++generation;
    try{
      const rows=await client.read(location);
      if(!valid()||version!==generation)return;
      summary.className=rows.length?'map-location-text':'map-location-empty';
      summary.textContent=rows.length?rows.map(row=>row.name+' · '+treasureStatus(row)).join('\n'):'Inga skatter i rummet.';
      open.textContent=rows.some(row=>!row.awarded_at)?'Visa och tilldela':'Hantera skatter';
    }catch{
      if(valid()&&version===generation)summary.textContent='Skatterna kunde inte läsas.';
    }
  };
  void section.refresh();
}

function openTreasures({group=false,location='',event='',admin,fromMap=false}={}){
  const campaign=admin?.id||centralCampaignId,user=activeUser()?.id;
  const canManage=()=>canManageCharacters()&&(!fromMap||adventureCanManage());
  const manager=canManage();
  const scope=()=>!!user&&activeUser()?.id===user&&supabaseSession?.user?.id===user&&
    (admin?activeUser().admin&&admin.valid():centralCampaignId===campaign&&centralReady)&&
    (group||manager)&&manager===canManage();
  if(!campaign||!scope()){showBackupToast('Välj en tillgänglig kampanj först.');return;}
  const dialog=el('dialog',null,'treasure-list');
  const title=group?'Gruppens skatter':'Skatter och föremål';
  dialog.setAttribute('aria-label',title);
  const valid=()=>dialog.open&&scope();
  const api=treasureClient({campaign,valid,verify:admin?.verify,request:dbJson,group});
  const head=el('div',null,'tr-head'),copy=el('div'),tools=el('div',null,'tr-tools');
  const info=el('p',null,'tr-intro'),list=el('div',null,'tr-list'),notice=el('div',null,'tr-status');
  const close=button('Stäng',()=>dialog.close()),reload=button('Uppdatera',()=>run(load));
  const add=button('+ Lägg till skatt',()=>run(()=>edit()),'tr-primary');
  let rows=[],locations=[],events=[],busy=false;
  copy.append(el('small',admin?.name||(group?'Gemensamma fynd':'Endast SL')),el('h2',title));
  head.append(copy,close);
  notice.setAttribute('role','status');
  info.textContent=group
    ?manager?'Välj Fördela för att ge en rollperson hela eller delar av ett fynd.':'Här ser du gruppens fynd och vem som har fått vad.'
    :'Du avgör när gruppen hittar skatten. En kopplad händelse ger ingen automatisk utdelning.';
  dialog.append(head,info,tools,notice,list);
  document.body.append(dialog);
  dialog.showModal();
  const guard=setInterval(()=>{if(!scope())dialog.close();},500);
  dialog.onclose=()=>{clearInterval(guard);dialog.remove();};
  dialog.oncancel=e=>{if(busy)e.preventDefault();};

  async function run(task){
    if(busy||!valid())return;
    busy=true;
    tools.inert=list.inert=true;
    close.disabled=true;
    notice.textContent='';
    try{await task();}
    catch(error){if(valid())notice.textContent=errorText(error);}
    finally{
      busy=false;
      close.disabled=false;
      tools.inert=list.inert=false;
      if(!scope())dialog.close();
    }
  }
  async function load(){
    notice.textContent='Läser skatter …';
    tools.replaceChildren(reload);
    list.replaceChildren();
    const [data,options]=await Promise.all([api.read(),group?null:api.choices()]);
    if(!valid())return;
    rows=data;
    if(options){
      ({locations,events}=options);
      if(!locations.some(l=>l.id===location))location='';
      if(!events.some(e=>e.id===event))event='';
    }
    notice.textContent='';
    paint();
  }
  async function save(action,row,data){
    const saved=await api.write(action,row,data);
    if(!valid())return;
    if(row)rows=rows.filter(r=>r.id!==row.id);
    if(saved)rows.unshift(saved);
    if(campaign===centralCampaignId)document.querySelector('#mapLocationPanel .map-location-items')?.refresh?.();
    if(action==='save'){
      if(location)location=saved.location_id;
      if(event)event=saved.event_id||'';
    }
    paint();
    notice.textContent=({award:'Gruppen har fått skatten.',save:'Skatten är sparad.',delete:'Skatten är borttagen.',
      distribute:'Fördelningen är sparad.'})[action];
  }
  async function edit(row){
    const {editTreasure}=await import('./editor.js');
    if(!valid())return;
    await editTreasure({treasure:row||{location_id:location,event_id:event},campaign,locations,events,valid,
      save:data=>save('save',row,data)});
  }
  function paint(){
    tools.replaceChildren();
    if(!group){
      const room=select('Filtrera på rum',[['','Alla rum'],...locations.map(l=>[l.id,l.name])],location);
      room.onchange=()=>{location=room.value;paint();};
      tools.append(room);
      if(events.length){
        const trigger=select('Filtrera på händelse',[['','Alla händelser'],...events.map(e=>[e.id,e.name])],event);
        trigger.onchange=()=>{event=trigger.value;paint();};
        tools.append(trigger);
      }
      add.disabled=!locations.length;
      tools.append(add);
    }
    tools.append(reload);
    const visible=rows.filter(r=>(!location||location===r.location_id)&&(!event||event===r.event_id));
    list.replaceChildren();
    if(!group&&!locations.length)list.append(el('p','Skapa ett rum under Platser för att kunna lägga till skatter.'));
    else if(!visible.length)list.append(el('p',group?'Gruppen har ännu inte fått någon skatt.':'Inga skatter i urvalet.'));
    for(const row of visible)list.append(card(row));
  }
  function card(row){
    const article=el('article'),bar=el('div',null,'tr-bar');
    const awarded=!!row.awarded_at;
    bar.append(el('h3',row.name),el('span',treasureStatus(row),awarded?'tr-badge tr-awarded':'tr-badge'));
    article.append(bar);
    if(!group){
      const room=locations.find(l=>l.id===row.location_id),trigger=events.find(e=>e.id===row.event_id);
      article.append(el('small',room?.name||'Rummet har tagits bort'));
      if(trigger)article.append(el('small','Händelse · '+trigger.name+' · '+(statuses[trigger.status]||'')));
    }
    if(row.description)article.append(el('p',row.description));
    const actions=el('div',null,'tr-actions'),prompt=el('div',null,'tr-prompt');
    for(const [index,item] of row.items.entries()){
      const line=el('div',null,'tr-line'),text=el('div');
      text.append(el('b',item.name));
      const meta=[names[item.kind]];
      if(item.value_sm!=null)meta.push(item.value_sm.toLocaleString('sv-SE')+' SM/st');
      if(item.bep)meta.push(item.bep.toLocaleString('sv-SE')+' BEP/st');
      text.append(el('small',meta.join(' · ')));
      line.append(text,el('span',awarded?item.remaining+' av '+item.quantity+' kvar':'× '+item.quantity));
      if(awarded&&item.remaining>0&&manager&&centralCampaignId===campaign){
        const share=button('Fördela',()=>distribute(prompt,row,index));
        share.setAttribute('aria-label','Fördela '+item.name);
        line.append(share);
      }
      article.append(line);
    }
    if(row.distributions?.length){
      const history=el('details');
      history.append(el('summary','Utdelat till rollpersoner ('+row.distributions.length+')'));
      for(const entry of row.distributions)
        history.append(el('p',entry.name+' · '+entry.quantity+' × '+row.items[entry.index].name));
      article.append(history);
    }
    if(!awarded&&!group){
      const award=button('Tilldela gruppen',()=>confirmAction('award'),'tr-primary');
      award.disabled=!row.location_id;
      actions.append(award,button('Redigera',()=>run(()=>edit(row))),button('Ta bort',()=>confirmAction('delete'),'tr-remove'));
      article.append(actions);
    }
    function confirmAction(action){
      const removing=action==='delete';
      const text=removing?'Ta bort ”'+row.name+'”?':'Visa ”'+row.name+'” med allt innehåll för gruppen'+
        (admin?.name?' i '+admin.name:'')+'? Skatten låses när den tilldelas.';
      const confirm=button(removing?'Ja, ta bort':'Ja, tilldela',()=>run(()=>save(action,row)),'tr-primary');
      prompt.replaceChildren(el('p',text),confirm,button('Avbryt',()=>prompt.replaceChildren()));
      confirm.focus();
    }
    article.append(prompt);
    return article;
  }
  function distribute(prompt,row,index){
    const gifts=window.aleaGifts;
    const people=gifts.recipients();
    const item=row.items[index];
    const to=select('Mottagare',[['','Välj rollperson'],...people.map(c=>[c._dbId,characterName(c)])]);
    const amount=el('input');
    Object.assign(amount,{type:'number',min:'1',max:String(item.remaining),step:'1',value:'1',required:true});
    amount.setAttribute('aria-label','Antal att fördela');
    const form=el('form');
    const submit=el('button','Ge till rollperson','btn tr-primary');
    submit.type='submit';to.required=true;
    form.append(to,amount,submit,button('Avbryt',()=>prompt.replaceChildren()));
    form.onsubmit=e=>{
      e.preventDefault();
      void run(async()=>{
        const roster=gifts.recipients();
        const data=distribution(row,index,amount.valueAsNumber,to.value,roster);
        const recipient=roster.find(c=>c._dbId===data.character_id);
        await gifts.flush([recipient]);
        await save('distribute',row,data);
        if(!valid())return;
        try{await gifts.refresh([recipient]);}
        catch{if(valid())notice.textContent='Fördelningen är sparad. Läs in rollformuläret igen för att se ändringen.';}
      });
    };
    prompt.replaceChildren(el('p',people.length?'Fördela '+item.name+' · '+item.remaining+' kvar':'Inga rollpersoner i gruppen.'),
      people.length?form:button('Stäng',()=>prompt.replaceChildren()));
    if(people.length)to.focus();
  }
  void run(load);
}

window.aleaTreasures={
  admin:admin=>openTreasures({admin}),
  group:()=>openTreasures({group:true}),
  room:location=>openTreasures({location}),
  event:event=>openTreasures({event}),
  mountRoom
};
