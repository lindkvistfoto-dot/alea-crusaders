import { isId, query } from './data.js';

// Admin campaign authority is independent of the currently loaded play campaign.
export async function listManagedCampaigns(read,{user,admin}) {
  if(!isId(user))return [];
  let allowed=null;
  if(!admin){
    const members=await read(query('campaign_members',{select:'campaign_id,user_id,role',user_id:'eq.'+user,role:'eq.gm'}));
    allowed=new Set(members.filter(row=>row.user_id===user&&row.role==='gm'&&isId(row.campaign_id)).map(row=>row.campaign_id));
    if(!allowed.size)return [];
  }
  const batches=allowed ? [...allowed]:null;
  const result=batches ? (await Promise.all(Array.from({length:Math.ceil(batches.length/50)},(_,i)=>
    read(query('campaigns',{select:'id,name',id:'in.('+batches.slice(i*50,i*50+50).join(',')+')',order:'name.asc,id.asc'}))
  ))).flat():await read(query('campaigns',{select:'id,name',order:'name.asc,id.asc'}));
  return result.filter(row=>isId(row.id)&&(!allowed||allowed.has(row.id))&&typeof row.name==='string')
    .map(({id,name})=>({id,name}));
}

export function createAdminScope({read,readArchive,getIdentity,now=()=>Date.now(),ttl=20000}){
  let identityKey='',playId='',selection='',rows=[],archived=[],archiveReady=false,ticket=0,loaded=false,inFlight=null,expires=0,scope=null;
  const identity=()=>getIdentity()??{};
  const key=({user,admin})=>isId(user)?user+'/'+Number(!!admin):'';
  const reset=(k)=>{++ticket;identityKey=k;selection='';rows=[];archived=[];archiveReady=false;loaded=false;scope=null;inFlight=null;expires=0;};
  function valid(value){
    return !!value && scope===value && identityKey===key(identity()) && rows.some(row=>row.id===value.id);
  }
  function select(id){
    if(identityKey!==key(identity()) || !rows.some(row=>row.id===id)){selection='';scope=null;return null;}
    if(selection!==id || !scope){
      selection=id;
      scope=Object.freeze({id,user:identity().user,mode:'admin'});
    }
    return scope;
  }
  async function refresh(forced=false){
    const current=identity(),k=key(current);
    if(k!==identityKey)reset(k);
    if(!k)return false;
    if(inFlight)return inFlight;
    if(!forced && expires>now())return loaded;
    const seq=++ticket;
    inFlight=(async()=>{
      try{
        const [fresh,markers]=await Promise.all([
          listManagedCampaigns(read,current),
          readArchive ? Promise.resolve().then(readArchive).catch(error=>{
            // The standalone PR preview can be served before the DEV migration.
            if(/could not find the table.*campaign_admin_archive|relation.*campaign_admin_archive.*does not exist/i.test(error?.message||''))return null;
            throw error;
          }) : null
        ]);
        if(seq!==ticket || k!==key(identity()))return false;
        archiveReady=Array.isArray(markers);
        const ids=new Set((markers??[]).map(row=>row.campaign_id).filter(isId));
        archived=fresh.filter(row=>ids.has(row.id));
        rows=fresh.filter(row=>!ids.has(row.id));
        loaded=true;expires=now()+ttl;
        if(!selection && rows.some(row=>row.id===playId))select(playId);
        else if(selection && !rows.some(row=>row.id===selection)){selection='';scope=null;}
        else if(selection && !scope)select(selection);
        return true;
      }catch{
        if(seq===ticket){rows=[];archived=[];archiveReady=false;loaded=false;scope=null;expires=now()+ttl;}
        return false;
      }finally{if(seq===ticket)inFlight=null;}
    })();
    return inFlight;
  }
  function sync(activePlayId,defer=false){
    playId=activePlayId||'';
    const k=key(identity());
    if(k!==identityKey)reset(k);
    // Expired admin rows may not be reused on return. Identity changes
    // above and forced verification before edits are never deferred.
    if(k&&defer){
      if(loaded&&expires<=now()&&!inFlight){
        rows=[];archived=[];archiveReady=false;loaded=false;scope=null;
      }
    }else if(k)void refresh();
    return !!k;
  }
  async function verify(value) {
    if(!valid(value))return false;
    const ok=await refresh(true);
    return ok&&valid(value);
  }
  return {sync,select,refresh,verify,valid,get state(){return {rows,archived,archiveReady,scope,loaded,playId}}};
}

const globalKeys=['animations','sounds','paperDollWorkshop','battlefieldWorkshop','arcaneSystem','specialImages'];
function element(tag,text,cls){
  const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;
}
export const adminScope=createAdminScope({
  read:path=>dbJson(path),
  readArchive:()=>dbJson(query('campaign_admin_archive',{select:'campaign_id'})),
  getIdentity:()=>{
    if(typeof ALEA_SUPABASE_CONFIG==='undefined'||ALEA_SUPABASE_CONFIG.url!=='https://wkiuyklzzroavclnsxna.supabase.co'||
      typeof centralReady==='undefined'||!centralReady||!supabaseSession?.user?.id)return null;
    return {user:supabaseSession.user.id,admin:!!activeUser()?.admin};
  }
});
let createPanel;
function openCreateCampaign(open,root){
  if(createPanel?.open||!activeUser()?.admin)return;
  const dialog=element('dialog',null,'cb-campaign-settings');createPanel=dialog;
  dialog.setAttribute('aria-label','Lägg till kampanj');
  const title=element('h2','Lägg till kampanj');
  const note=element('p','Den nya kampanjen öppnas för redigering utan att byta spelkampanj. Du blir dess första SL.','cb-caption');
  const form=element('form',null,'cb-settings-form'), label=element('label','Kampanjnamn');
  const input=element('input');input.required=true;input.maxLength=120;label.append(input);
  const submit=element('button','Skapa kampanj','cb-button');submit.type='submit';
  const cancel=element('button','Avbryt','cb-button');cancel.type='button';cancel.onclick=()=>dialog.close();
  const status=element('p',null,'cb-status');status.setAttribute('role','status');
  form.append(label,submit,cancel,status);dialog.append(title,note,form);document.body.append(dialog);
  const account=supabaseSession?.user?.id;
  let attempt;
  form.onsubmit=async event=>{
    event.preventDefault();
    const name=input.value.trim();
    if(!name||submit.disabled||!activeUser()?.admin||supabaseSession?.user?.id!==account)return;
    if(attempt?.name!==name)attempt={name,id:crypto.randomUUID()};
    submit.disabled=true;input.readOnly=true;
    try{
      const id=await dbJson('rpc/create_campaign_from_admin',{method:'POST',
        body:JSON.stringify({p_name:name,p_request_id:attempt.id})});
      if(!dialog.open||supabaseSession?.user?.id!==account)return;
      if(id!==attempt.id)throw Error('Kunde inte verifiera att kampanjen skapades.');
      if(!await adminScope.refresh(true)||!dialog.open||supabaseSession?.user?.id!==account){
        status.textContent='Kampanjen är skapad, men listan kunde inte laddas. Ladda om sidan för att redigera den.';
        return;
      }
      const selected=adminScope.select(id);
      if(!selected){status.textContent='Kampanjen är skapad men kunde inte öppnas. Ladda om listan.';return;}
      paint(root);dialog.close();void open(selected);
    }catch(error){if(dialog.open)status.textContent=error.message||'Kampanjen kunde inte skapas.';}
    finally{submit.disabled=false;input.readOnly=false;}
  };
  dialog.addEventListener('close',()=>{dialog.remove();if(createPanel===dialog)createPanel=null;},{once:true});
  dialog.showModal();
}
function campaignRows(host,id,open){
  const root=element('section',null,'cb-campaign-rows');root.id=id;
  root.setAttribute('aria-label','Kampanjlista');
  const help=element('p',null,'cb-caption');
  const play=element('p',null,'cb-play-campaign');
  const rows=element('ul',null,'cb-campaign-row-list');rows.setAttribute('aria-label','Kampanjer');
  const actions=element('div',null,'cb-campaign-row-actions');
  const status=element('p',null,'cb-status');status.setAttribute('role','status');
  const old=element('details',null,'cb-campaign-archive');
  const archivedRows=element('ul',null,'cb-campaign-row-list');
  const archivedTitle=element('summary','Arkiverade kampanjer');
  old.append(archivedTitle,archivedRows);
  root.append(play,help,rows,actions,status,old);
  host.querySelector('.adminsectionhead')?.after(root);
  let mode=false,target='',pending=false,snapshot='',account=null;
  const makeButton=(label,action)=>{
    const button=element('button',label);button.type='button';button.onclick=action;return button;
  };
  const setMode=(on)=>{mode=on;target='';status.textContent='';draw(true);};
  async function changeArchive(id,toArchive){
    const user=supabaseSession?.user?.id;
    const state=adminScope.state;
    const row=(toArchive?state.rows:state.archived).find(item=>item.id===id);
    if(pending||root.hidden||!state.archiveReady||!activeUser()?.admin||!user||!row||
      (toArchive&&(!mode||target!==id||id===state.playId)))return;
    pending=true;status.textContent=toArchive?'Arkiverar…':'Återställer…';draw(true);
    try{
      const changed=await dbJson('rpc/set_campaign_admin_archived',{method:'POST',
        body:JSON.stringify({p_campaign_id:id,p_archived:toArchive})});
      if(changed!==id)throw Error('Kunde inte bekräfta kampanjens arkivering.');
      if(supabaseSession?.user?.id!==user||!activeUser()?.admin)return;
      mode=false;target='';
      const refreshed=await adminScope.refresh(true);
      if(supabaseSession?.user?.id===user&&activeUser()?.admin)
        status.textContent=refreshed
          ? row.name+(toArchive?' har arkiverats.':' har återställts.')
          : 'Ändringen är sparad, men listan kunde inte laddas om.';
    }catch(error){
      if(supabaseSession?.user?.id===user&&activeUser()?.admin)status.textContent=error.message||'Kunde inte ändra arkivet.';
    }finally{pending=false;draw(true);}
  }
  function draw(force=false){
    const {rows:active,archived,archiveReady,loaded,playId}=adminScope.state;
    const nextAccount=supabaseSession?.user?.id;
    if(account!==nextAccount||root.hidden){mode=false;target='';status.textContent='';account=nextAccount;}
    if(target===playId||!active.some(row=>row.id===target))target='';
    const sig=JSON.stringify([active,archived,archiveReady,loaded,playId,mode,pending]);
    if(!force&&sig===snapshot)return;
    snapshot=sig;
    const current=[...active,...archived].find(row=>row.id===playId);
    play.textContent=current?'Spelkampanj: '+current.name:'Spelkampanjen ändras inte här.';
    help.textContent=mode?'Välj en kampanj och klicka på Arkivera. Spelkampanjen kan inte väljas.':
      !loaded?'Hämtar kampanjer att administrera…':!archiveReady?'Arkivering är inte tillgänglig i den här versionen.':active.length?'':'Inga kampanjer i listan.';
    const confirmArchive=makeButton('Arkivera',()=>void changeArchive(target,true));
    confirmArchive.disabled=pending||!target||!archiveReady;
    rows.replaceChildren(...active.map(row=>{
      const li=element('li',null,'cb-campaign-row');
      if(mode){
        const label=element('label',row.name),radio=element('input');radio.type='radio';radio.name='cb-archive-campaign';
        radio.value=row.id;radio.checked=target===row.id;radio.disabled=pending||row.id===playId;
        radio.onchange=()=>{target=row.id;confirmArchive.disabled=false;};
        label.prepend(radio);li.append(label);
      }else li.append(element('strong',row.name));
      const edit=makeButton('Redigera',()=>{const scope=adminScope.select(row.id);if(scope)void open(scope);});
      edit.setAttribute('aria-label','Redigera '+row.name);edit.disabled=mode||pending;
      li.append(edit);return li;
    }));
    const create=makeButton('+ Lägg till kampanj',()=>openCreateCampaign(open,root));create.disabled=pending||mode;
    const archive=makeButton('Arkivera kampanj',()=>{
      setMode(true);rows.querySelector('input:not(:disabled)')?.focus();
    });
    archive.disabled=pending||!archiveReady||!active.some(row=>row.id!==playId);
    const cancel=makeButton('Avbryt',()=>{setMode(false);actions.lastElementChild?.focus();});cancel.disabled=pending;
    actions.replaceChildren(...(mode?[confirmArchive,cancel]:[create,archive]));
    old.hidden=!archived.length;
    archivedTitle.textContent='Arkiverade kampanjer ('+archived.length+')';
    archivedRows.replaceChildren(...archived.map(row=>{
      const li=element('li',null,'cb-campaign-row'),restore=makeButton('Återställ',()=>void changeArchive(row.id,false));
      restore.setAttribute('aria-label','Återställ '+row.name);restore.disabled=pending||mode||!archiveReady;
      li.append(element('strong',row.name),restore);return li;
    }));
  }
  root.paintRows=draw;
  draw();
  return root;
}
function portal(host,id,open){
  let root=document.getElementById(id);
  if(root)return root;
  if(id==='cb-admin-campaign-picker')return campaignRows(host,id,open);
  root=element('div',null,'cb-admin-scope');root.id=id;
  const label=element('label','Administrera kampanj');
  const menu=element('select');menu.setAttribute('aria-label','Administrera kampanj');
  label.append(menu);
  const edit=element('button','Redigera');edit.type='button';
  const play=element('p',null,'cb-play-campaign');
  const notice=element('p');notice.setAttribute('role','status');
  root.append(label,edit,play,notice);
  host.append(root);
  menu.addEventListener('change',()=>{adminScope.select(menu.value);paint(root);});
  edit.addEventListener('click',()=>{const {scope}=adminScope.state;if(scope)open(scope);});
  paint(root);
  return root;
}
function paint(root){
  if(!root)return;
  if(root.paintRows){root.paintRows();return;}
  const {rows,scope,loaded,playId}=adminScope.state;
  const select=root.querySelector('select'),edit=root.querySelector('button'),play=root.querySelector('.cb-play-campaign'),notice=root.querySelector('[role=status]');
  const options=JSON.stringify(rows);
  if(root.dataset.options!==options){
    select.replaceChildren(new Option('Välj kampanj…',''),...rows.map(row=>new Option(row.name,row.id)));
    root.dataset.options=options;
  }
  select.value=scope?.id||'';select.disabled=!rows.length;edit.disabled=!scope;
  const name=rows.find(row=>row.id===playId)?.name;
  play.textContent=name?'Spelkampanj: '+name:'Spelkampanjen ändras inte här.';
  notice.textContent=rows.length?'':loaded?'Du har ingen kampanj att administrera.':'Kampanjer att administrera kunde inte bekräftas ännu.';
}
const campaignCards=Object.freeze({
  events:'events',treasures:'treasures',people:'npcs',places:'locations',enemies:'enemies',scenes:'scenes',materials:'materials'
});
function arrangeOverview(overview,openContent){
  let context=overview.querySelector('.cb-overview-campaign');
  if(context)return context;
  const intro=overview.querySelector('.admin-overview-intro');
  const systemTitle=[...overview.querySelectorAll('h3')].find(el=>el.textContent.trim()==='System');
  const systemGrid=systemTitle?.parentElement?.nextElementSibling;
  const legacyGrid=overview.querySelector('.admin-card-grid-primary');
  const campaignsCard=systemGrid?.querySelector('[onclick="openAdminSection(\'campaigns\')"]');
  if(!intro||!legacyGrid||!campaignsCard)return;
  for(const card of overview.querySelectorAll('.admin-nav-card')){
    const action=card.getAttribute('onclick')||'';
    if(globalKeys.some(k=>action.includes("'"+k+"'"))||action.includes('openArcaneHonorsAdmin'))systemGrid.append(card);
  }
  intro.querySelector('p')?.remove();
  context=element('div',null,'cb-overview-campaign');
  campaignsCard.querySelector('b').textContent='Kampanjadministration';
  campaignsCard.querySelector('small').textContent='Lägg till eller redigera kampanjer';
  campaignsCard.querySelector('.admin-nav-count')?.remove();
  const controls=element('form',null,'cb-overview-campaign-controls');
  const label=element('label','Kampanj'),menu=element('select');
  menu.setAttribute('aria-label','Kampanj att administrera');label.append(menu);
  const apply=element('button','Administrera');apply.type='submit';controls.append(label,apply);
  const notice=element('p',null,'cb-overview-campaign-note');notice.setAttribute('role','status');
  context.append(campaignsCard,controls);intro.after(context,notice);

  let user='',campaignId='',options='',initialized=false;
  const entries=[];
  const attach=(card,type,legacy)=> {
    card.removeAttribute('onclick');card.querySelector('.admin-nav-count')?.remove();
    card.onclick=()=>{
      if(!activeUser()?.admin||!campaignId)return;
      const scope=adminScope.select(campaignId);
      const campaign=adminScope.state.rows.find(row=>row.id===campaignId);
      if(scope&&campaign)void openContent(scope,campaign.name,type,legacy);
    };
    entries.push(card);
  };
  for(const card of legacyGrid.querySelectorAll('.admin-nav-card')){
    const action=card.getAttribute('onclick')||'';
    const section=action.match(/^openAdminSection\('([^']+)'\)$/)?.[1];
    if(section&&Object.hasOwn(campaignCards,section))
      attach(card,campaignCards[section],()=>openAdminSection(section));
    else if(action==='openCampaignImageLibrary()')
      attach(card,'images',()=>openCampaignImageLibrary());
  }
  for(const [type,title,subtitle,symbol] of [
    ['characters','Rollpersoner','Kampanjens rollpersoner','♙'],
    ['sites','Platsstruktur','Kampanjens större områden','◇'],
    ['maps','Kartor','Kampanjens kartor','⬡']
  ]){
    const card=element('button',null,'admin-nav-card');card.type='button';
    const copy=element('span',null,'admin-nav-copy');
    copy.append(element('b',title),element('small',subtitle));
    card.append(element('span',symbol,'admin-nav-icon'),copy);
    attach(card,type,type==='characters'?null:()=>openAdminSection('places'));legacyGrid.append(card);
  }
  const stateText=value=>{if(notice.textContent!==value)notice.textContent=value;};
  controls.onsubmit=async ev=>{
    ev.preventDefault();
    const id=menu.value,account=supabaseSession?.user?.id;
    if(apply.disabled||!activeUser()?.admin||!adminScope.state.rows.some(row=>row.id===id))return;
    apply.dataset.pending='1';menu.disabled=true;apply.disabled=true;
    try{
      const accessible=await adminScope.refresh(true);
      if(!accessible||account!==supabaseSession?.user?.id||!activeUser()?.admin||
        !adminScope.state.rows.some(row=>row.id===id))return;
      campaignId=id;initialized=true;
    }finally{delete apply.dataset.pending;context.paintContext();}
  };
  menu.onchange=()=>context.paintContext();
  context.paintContext=()=>{
    const now=supabaseSession?.user?.id||'';
    if(now!==user){user=now;campaignId='';initialized=false;options='';menu.value='';}
    const {rows,playId,loaded}=adminScope.state;
    const authorized=!!user&&!!activeUser()?.admin;
    if(authorized&&!initialized&&loaded&&rows.some(row=>row.id===playId)){
      campaignId=playId;initialized=true;
    }
    if(authorized&&loaded&&campaignId&&!rows.some(row=>row.id===campaignId))campaignId='';
    const selected=authorized&&rows.find(row=>row.id===campaignId);
    const newOptions=JSON.stringify(authorized?rows:[]);
    if(options!==newOptions){
      const staged=menu.value;options=newOptions;
      menu.replaceChildren(new Option('Välj kampanj…',''),...(authorized?rows:[]).map(row=>new Option(row.name,row.id)));
      menu.value=rows.some(row=>row.id===staged)?staged:selected?.id||'';
    }
    if(!menu.value&&selected)menu.value=selected.id;
    menu.disabled=!!apply.dataset.pending||!authorized||!rows.length;
    apply.disabled=menu.disabled||!rows.some(row=>row.id===menu.value);
    for(const card of entries)card.disabled=!selected;
    stateText(selected?'Administrerar: '+selected.name+' · Spelkampanjen ändras inte.':'Välj vilken kampanj innehållskorten ska visa.');
  };
  return context;
}
function labelLocalCampaignRegister(section){
  if(!section||section.querySelector('.cb-local-campaigns'))return;
  const table=section.querySelector('#campaignTable'),current=section.querySelector('.currentcampaign');
  const header=section.querySelector('.adminsectionhead');
  if(!header||!table||!current)return;
  const legacy=element('details',null,'cb-local-campaigns');
  const summary=element('summary','Äldre lokalt kampanjregister');
  const hint=element('p','Den här listan finns bara i webbläsaren. Den ändrar inte kampanjer, presentationer eller spelkampanj i DEV.','cb-caption');
  legacy.append(summary,hint);
  const oldAdd=header.querySelector('button');
  if(oldAdd)legacy.append(oldAdd);
  header.hidden=true;
  section.append(legacy);legacy.append(table,current);
}
export function syncAdminPicker(play,open,openContent){
  const defer=window.aleaCombatForeground?.()&&
    document.getElementById('admin')?.classList.contains('hidden')&&
    document.getElementById('landing')?.classList.contains('hidden')&&!document.querySelector('dialog[open]');
  if(!adminScope.sync(play?.id,defer)){
    document.querySelector('.cb-overview-campaign')?.paintContext?.();
    if(createPanel?.open)createPanel.close();
    for(const id of ['cb-admin-campaign-picker','cb-admin-gm-picker']){
      const root=document.getElementById(id);if(root){root.hidden=true;paint(root);}
    }
    return;
  }
  const overview=document.getElementById('adminOverview');
  const campaigns=document.querySelector('[data-admin-section="campaigns"]');
  const systemAdmin=!!activeUser()?.admin;
  if(systemAdmin){
    labelLocalCampaignRegister(campaigns);
    const title=document.getElementById('adminPageTitle'),subtitle=document.getElementById('adminPageSubtitle');
    if(campaigns&&!campaigns.classList.contains('hidden')){
      if(title&&title.textContent!=='Kampanjadministration')title.textContent='Kampanjadministration';
      if(subtitle?.textContent)subtitle.textContent='';
    }else if(overview&&!overview.classList.contains('hidden')&&subtitle?.textContent)subtitle.textContent='';
    if(overview)arrangeOverview(overview,openContent)?.paintContext();
  }else overview?.querySelector('.cb-overview-campaign')?.paintContext?.();
  const hosts=[
    ['cb-admin-campaign-picker',campaigns,systemAdmin],
    ['cb-admin-gm-picker',document.getElementById('landing'),!systemAdmin&&adminScope.state.rows.length>0],
  ];
  for(const [id,host,visible] of hosts){
    const root=visible&&host?portal(host,id,open):document.getElementById(id);
    if(root){root.hidden=!visible;paint(root);}
  }
}
