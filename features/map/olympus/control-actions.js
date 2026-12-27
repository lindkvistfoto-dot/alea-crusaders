import {node,button,choose} from './panels.js';

// Use the lobby's list for admins. A regular GM only sees campaigns they
// manage, not every campaign they can read as a player.
export async function managedCampaigns(){
  if(activeUser()?.admin)return readPlayableAdminCampaigns();
  const user=supabaseSession?.user?.id;
  if(!user)return [];
  const memberships=await dbJson('campaign_members?user_id=eq.'+encodeURIComponent(user)+'&role=eq.gm&select=campaign_id');
  const permitted=new Set(memberships.map(r=>r.campaign_id));
  return (await dbJson('campaigns?select=id,name&order=name.asc,id.asc')).filter(r=>permitted.has(r.id));
}

async function changeCampaign(v,id,live){
  const origin=v.campaign,user=activeUser()?.id;
  const valid=()=>live()&&centralCampaignId===origin&&activeUser()?.id===user&&
    !v.busy&&!v.encounter&&!v.pausedEncounter;
  if(!valid()||id===origin||!campaignIdPattern.test(id))return;
  const campaigns=await managedCampaigns();
  if(!valid()||!campaigns.some(c=>c.id===id))throw Error('Kampanjen är inte längre tillgänglig.');
  // Flush pending character edits in their original campaign, as in Admin.
  if(centralReady&&origin){
    clearTimeout(centralSaveTimer);
    for(const character of chars){
      if(!valid())return;
      if(character._dbId)await syncCharacterToCentral(character);
    }
  }
  if(!valid())return;
  const url=new URL(window.location.href);
  url.searchParams.delete('map');
  url.searchParams.set('campaign',id);
  url.searchParams.set('view','adventure');url.hash='';
  window.aleaRefreshLocation?.clear?.();
  window.location.assign(url.href);
}

export function dayCommand(campaign,type,value){
  if(type==='day')return ['advance_campaign_day',{p_campaign_id:campaign,p_weather:value||'',p_rest_hours:0}];
  if(type==='rest'&&Number.isInteger(value)&&value>=1&&value<=24)
    return ['apply_campaign_rest',{p_campaign_id:campaign,p_rest_hours:value}];
  throw Error('Välj 1–24 hela timmar.');
}
const dayOf=v=>campaignDayState?.campaign_id===v.campaign?campaignDayState:null;
export async function advance(v,type,value,live){
  if(!live()||!campaignDayManager()||centralCampaignId!==v.campaign)return;
  const [name,body]=dayCommand(v.campaign,type,value);
  await dbJson('rpc/'+name,{method:'POST',body:JSON.stringify(body)});
  if(!live()||centralCampaignId!==v.campaign)return;
  await loadCampaignDayState();
  if(live())window.aleaRefreshChroniclePanel?.();
}

export function mountActions(header,strip,{control,live,returnToMap,close},ui){
  const doc=header.ownerDocument,win=doc.defaultView;
  const {v,command,startReason}=control;
  let busy=false,stamp,optionsKey;
  function label(name,input){
    const box=node(doc,'label',null,'oc-field'),title=node(doc,'span',name);
    box.append(title,input);header.append(box);return title;
  }
  async function run(fn){
    if(!live()||busy)return;
    busy=true;update(true);
    try{await fn();}
    catch(error){if(live())ui.notify(error.message||'Åtgärden kunde inte genomföras.');}
    finally{busy=false;if(live()){update(true);ui.refresh();}}
  }
  const locked=()=>!!(v.busy||v.encounter||v.pausedEncounter||v.objects?.active||control.placement.current);
  const campaign=choose(doc,[[v.campaign,'Aktiv kampanj']],v.campaign,id=>{
    const name=campaign.selectedOptions[0]?.textContent;campaign.value=v.campaign;
    if(id===v.campaign||locked()||!live())return;
    if(win.confirm('Öppna '+name+' i kartfönstret? Kontrollbordet stängs. Övriga spelare följer sin egen kampanjlänk.'))
      void run(()=>changeCampaign(v,id,live));
  },'Kampanj');
  label('Kampanj',campaign);
  managedCampaigns().then(rows=>{
    if(!live())return;
    if(rows.some(r=>r.id===v.campaign)){
      campaign.replaceChildren(...rows.map(r=>option(r.id,r.name)));
      campaign.value=v.campaign;
    }
    update(true);
  }).catch(()=>{if(live())ui.notify('Kunde inte läsa kampanjlistan.');});
  function option(id,name){const el=node(doc,'option',name);el.value=id;return el;}
  const maps=()=>campaignMaps.filter(m=>m.campaign_id===v.campaign&&(m.image_path||m.id===v.map.id));
  const map=choose(doc,[],v.map.id,id=>{
    map.value=v.map.id;
    if(!locked()&&maps().some(m=>m.id===id)&&id!==v.map.id)
      void run(()=>selectAdventureMap(id,{free:true}));
  },'Karta för SL');
  label('Karta',map);
  const phase=choose(doc,CAMPAIGN_DAY_TIMES.map(t=>[t.key,t.name]),'',value=>run(async()=>{
    if(campaignDayManager()&&dayOf(v)&&centralCampaignId===v.campaign)await setCampaignTimeOfDay(value);
  }),'Dygnsfas');
  const day=label('Dag',phase);
  const rest=button(doc,'Vila',()=>{
    if(!live())return;
    const value=win.prompt('Hur många timmar vilar gruppen? (1–24)',String(dayOf(v)?.rest_hours||6));
    if(value===null)return;
    void run(async()=>{
      const hours=Number(value);
      dayCommand(v.campaign,'rest',hours);
      if(!win.confirm('Registrera '+hours+' timmars vila enligt kampanjens regler för PSY och ERF?'))return;
      await advance(v,'rest',hours,live);ui.notify('Vila registrerad · '+hours+' h');
    });
  });
  const next=button(doc,'Ny dag',()=>{
    if(!live()||!win.confirm('Starta nästa kampanjdag utan vila? Vila registreras separat.'))return;
    void run(()=>advance(v,'day',dayOf(v)?.weather,live));
  });
  const session=button(doc,'Spelmöte',()=>{if(live()){command('session');returnToMap();}});
  header.append(rest,next,node(doc,'div',null,'oc-space'),session,
    button(doc,'Kartfönster',returnToMap,'Gå till huvudkartan'),button(doc,'×',close,'Stäng kontrollbordet'));
  const banner=node(doc,'img',null,'oc-banner');banner.alt='';banner.draggable=false;
  const ident=node(doc,'div',null,'oc-id'),title=node(doc,'h2'),tag=node(doc,'small');
  ident.append(tag,title);
  const message=node(doc,'div',null,'oc-summary'),turn=node(doc,'b'),detail=node(doc,'div');
  message.append(turn,detail);
  const activate=button(doc,'Gör aktuell',()=>{
    if(!live()||locked()||!maps().some(m=>m.id===v.map.id))return;
    if(win.confirm('Gör '+v.map.name+' aktuell för spelarna?'))void run(()=>activateCampaignMapById(v.map.id));
  });
  const finish=button(doc,'Avsluta strid',()=>{
    if(live()&&(v.encounter||v.pausedEncounter)){
      void run(()=>command('finish'));
      returnToMap();
    }
  });
  const play=button(doc,'Starta strid',()=>{
    if(!live())return;
    const action=v.encounter?'pause':v.pausedEncounter?'resume':'start';
    void run(()=>command(action));
    // The existing no-party confirmation belongs to the map document.
    if(action==='start'&&!v.draftMode&&!v.rows.some(r=>r.character_id&&r.place_participates!==false))returnToMap();
  });
  play.className='oc-primary';
  strip.append(banner,ident,message,activate,finish,play);
  function update(force=false){
    if(!live())return;
    const state=dayOf(v),current=campaignActiveMapId===v.map.id;
    const battle=v.encounter&&ui.battle(),fighting=!!(v.encounter||v.pausedEncounter);
    const rows=v.encounter?battle?.rows||[]:v.rows;
    const hidden=rows.filter(r=>r.player_visible===false).length;
    const reason=fighting?'':!v.session?'Starta ett spelmöte för att leda striden.':
      !v.ready||!v.grid?'Väntar på kartan.':startReason();
    const available=maps();
    const key=JSON.stringify(available.map(m=>[m.id,m.name]));
    const surface=v.encounter&&v.separateBoard?.map||v.map;
    if(surface.image_url&&banner.getAttribute('src')!==surface.image_url)banner.src=surface.image_url;
    const sig=JSON.stringify([key,surface.id,surface.name,state?.day_number,state?.time_of_day,current,locked(),v.busy,v.ready,
      v.session,v.encounter,v.pausedEncounter,battle?.turn,hidden,rows.length,v.transitionLabel,reason,v.draftMode]);
    if(!force&&stamp===sig)return;
    stamp=sig;
    if(optionsKey!==key){
      map.replaceChildren(...available.map(m=>option(m.id,m.name)));optionsKey=key;
    }
    map.value=v.map.id;
    campaign.disabled=busy||locked()||campaign.options.length<2;
    map.disabled=busy||locked()||map.options.length<2;
    day.textContent=state?'Dag '+state.day_number:'Dygnsfas';
    phase.value=state?.time_of_day||'morning';
    rest.disabled=next.disabled=busy||!campaignDayManager();
    phase.disabled=rest.disabled||!state;
    session.disabled=busy||v.busy;
    tag.textContent=current?'Aktuell karta':'Förhandsvisning · SL';
    title.textContent=surface.name;
    turn.textContent=v.transitionLabel||(v.encounter?battle?.turn||'Strid':v.pausedEncounter?'Pausad strid':
      v.draftMode?'Uppställning':'Utforskning');
    detail.textContent=reason||rows.length+' på kartan · '+hidden+' dolda';
    detail.title=detail.textContent;
    activate.hidden=current||fighting;activate.disabled=busy||locked();
    play.textContent=v.encounter?'Pausa strid':v.pausedEncounter?'Återuppta':'Starta strid';
    play.disabled=busy||!!v.busy||!v.ready||!!reason||!!v.objects?.active||!!control.placement.current;
    play.title=reason||'';
    finish.hidden=!fighting;finish.disabled=busy||!!v.busy||!v.ready;
  }
  update();
  return update;
}
