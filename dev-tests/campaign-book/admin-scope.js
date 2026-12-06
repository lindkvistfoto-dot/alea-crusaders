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

export function createAdminScope({read,getIdentity,now=()=>Date.now(),ttl=20000}){
  let identityKey='',playId='',selection='',rows=[],ticket=0,loaded=false,inFlight=null,expires=0,scope=null;
  const identity=()=>getIdentity()??{};
  const key=({user,admin})=>isId(user)?user+'/'+Number(!!admin):'';
  const reset=(k)=>{++ticket;identityKey=k;selection='';rows=[];loaded=false;scope=null;inFlight=null;expires=0;};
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
        const fresh=await listManagedCampaigns(read,current);
        if(seq!==ticket || k!==key(identity()))return false;
        rows=fresh;loaded=true;expires=now()+ttl;
        if(!selection && rows.some(row=>row.id===playId))select(playId);
        else if(selection && !rows.some(row=>row.id===selection)){selection='';scope=null;}
        else if(selection && !scope)select(selection);
        return true;
      }catch{
        if(seq===ticket){rows=[];loaded=false;scope=null;expires=now()+ttl;}
        return false;
      }finally{if(seq===ticket)inFlight=null;}
    })();
    return inFlight;
  }
  function sync(activePlayId){
    playId=activePlayId||'';
    const k=key(identity());
    if(k!==identityKey)reset(k);
    if(k)void refresh();
    return !!k;
  }
  async function verify(value) {
    if(!valid(value))return false;
    const ok=await refresh(true);
    return ok&&valid(value);
  }
  return {sync,select,refresh,verify,valid,get state(){return {rows,scope,loaded,playId}}};
}

const globalKeys=['animations','sounds','paperDollWorkshop','battlefieldWorkshop','arcaneSystem','specialImages'];
function element(tag,text,cls){
  const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;
}
export const adminScope=createAdminScope({
  read:path=>dbJson(path),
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
function portal(host,id,open,renderContent){
  let root=document.getElementById(id);
  if(root)return root;
  root=element('div',null,'cb-admin-scope');root.id=id;
  const label=element('label','Administrera kampanj');
  const menu=element('select');menu.setAttribute('aria-label','Administrera kampanj');
  label.append(menu);
  const edit=element('button','Redigera kampanj');edit.type='button';
  const play=element('p',null,'cb-play-campaign');
  const notice=element('p');notice.setAttribute('role','status');
  root.append(label,edit,play,notice);
  if(id==='cb-admin-campaign-picker'&&activeUser()?.admin){
    const create=element('button','+ Lägg till kampanj','cb-add-campaign');create.type='button';
    create.onclick=()=>openCreateCampaign(open,root);root.append(create);
  }
  if(id==='cb-admin-campaign-picker'){
    const content=element('section',null,'cb-campaign-workspace');
    content.setAttribute('aria-label','Innehåll för vald kampanj');
    root.isWorkspaceVisible=()=>!root.hidden&&!host.classList.contains('hidden')&&!host.closest('#admin')?.classList.contains('hidden');
    root.renderSelectedContent=scope=>{
      content.replaceChildren();
      content.hidden=!scope;
      if(scope){
        const name=adminScope.state.rows.find(row=>row.id===scope.id)?.name;
        content.append(element('h3',name),renderContent(scope,root.isWorkspaceVisible));
      }
    };
    const header=host.querySelector('.adminsectionhead');
    if(header)header.after(root,content);else host.prepend(root,content);
  }else host.append(root);
  menu.addEventListener('change',()=>{adminScope.select(menu.value);paint(root);});
  edit.addEventListener('click',()=>{const {scope}=adminScope.state;if(scope)open(scope);});
  paint(root);
  return root;
}
function paint(root){
  if(!root)return;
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
  const shown=root.isWorkspaceVisible?.()?scope:null;
  if(root.renderSelectedContent && root.renderedScope!==shown){
    root.renderedScope=shown;
    root.renderSelectedContent(shown);
  }
  notice.textContent=rows.length?'':loaded?'Du har ingen kampanj att administrera.':'Kampanjer att administrera kunde inte bekräftas ännu.';
}
function arrangeOverview(overview){
  if(overview.dataset.cbAdminSplit)return;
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
  intro.querySelector('h3').textContent='Kampanjadmin';
  intro.querySelector('p').textContent='Välj vilken kampanj du vill administrera på sidan Kampanjer. Det ändrar inte ert spel.';
  const primary=element('div',null,'admin-card-grid cb-campaign-entry');
  campaignsCard.querySelector('small').textContent='Kampanjval, deltagare, presentation och innehåll';
  campaignsCard.querySelector('.admin-nav-count')?.remove();
  primary.append(campaignsCard);
  intro.after(primary);
  const old=element('details',null,'cb-legacy-editors');
  old.append(element('summary','Äldre verktyg för spelkampanjen'),element('p',null,'cb-legacy-play-note'));
  legacyGrid.before(old);
  old.append(legacyGrid);
  overview.dataset.cbAdminSplit='1';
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
  section.append(legacy);legacy.append(table,current);
}
export function syncAdminPicker(play,open,renderContent){
  if(!adminScope.sync(play?.id)){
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
    if(overview){
      arrangeOverview(overview);
      const note=overview.querySelector('.cb-legacy-play-note');
      const {rows,playId}=adminScope.state;
      const name=rows.find(row=>row.id===playId)?.name;
      if(note)note.textContent=name?'Verktygen nedan följer spelkampanjen: '+name+'.':'Verktygen nedan följer alltid den kampanj ni spelar.';
    }
  }
  const hosts=[
    ['cb-admin-campaign-picker',campaigns,systemAdmin],
    ['cb-admin-gm-picker',document.getElementById('landing'),!systemAdmin&&adminScope.state.rows.length>0],
  ];
  for(const [id,host,visible] of hosts){
    const root=visible&&host?portal(host,id,open,renderContent):document.getElementById(id);
    if(root){root.hidden=!visible;paint(root);}
  }
}
