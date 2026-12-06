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

const legacyKeys=['events','people','places','enemies','scenes'];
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
function portal(host,id,open){
  let root=document.getElementById(id);
  if(root)return root;
  root=element('div',null,'cb-admin-scope');root.id=id;
  const label=element('label','Administrera kampanj');
  const menu=element('select');menu.setAttribute('aria-label','Administrera kampanj');
  label.append(menu);
  const edit=element('button','Kampanjpresentation');edit.type='button';
  const play=element('p',null,'cb-play-campaign');
  const notice=element('p');notice.setAttribute('role','status');
  root.append(label,edit,play,notice);
  if(id==='cb-admin-campaign-picker')host.prepend(root);else host.append(root);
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
  notice.textContent=rows.length?'':loaded?'Du har ingen kampanj att administrera.':'Kampanjer att administrera kunde inte bekräftas ännu.';
}
function arrangeOverview(overview){
  if(overview.dataset.cbAdminSplit)return overview.querySelector('.admin-overview-intro');
  const title=overview.querySelector('.admin-overview-intro'),systemTitle=[...overview.querySelectorAll('h3')].find(el=>el.textContent.trim()==='System');
  const systemGrid=systemTitle?.parentElement?.nextElementSibling;
  if(!title) return null;
  if(systemGrid?.classList.contains('admin-card-grid')){
    for(const card of overview.querySelectorAll('.admin-nav-card')){
      const action=card.getAttribute('onclick')||'';
      if(globalKeys.some(k=>action.includes("'"+k+"'"))||action.includes('openArcaneHonorsAdmin'))systemGrid.append(card);
    }
  }
  const legacyGrid=overview.querySelector('.admin-card-grid-primary');
  if(legacyGrid && [...legacyGrid.children].some(el=>legacyKeys.some(k=>(el.getAttribute('onclick')||'').includes("'"+k+"'")))){
    legacyGrid.before(element('p','Verktygen nedan använder fortfarande spelkampanjen, inte kampanjvalet för Kampanjpresentation.','cb-legacy-play-note'));
  }
  title.classList.add('cb-admin-scope-host');
  overview.dataset.cbAdminSplit='1';
  return title;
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
export function syncAdminPicker(play,open){
  if(!adminScope.sync(play?.id)){
    for(const id of ['cb-admin-overview-picker','cb-admin-campaign-picker','cb-admin-gm-picker']){
      const root=document.getElementById(id);if(root)root.hidden=true;
    }
    return;
  }
  const overview=document.getElementById('adminOverview');
  const campaigns=document.querySelector('[data-admin-section="campaigns"]');
  const systemAdmin=!!activeUser()?.admin;
  if(systemAdmin)labelLocalCampaignRegister(campaigns);
  const hosts=[
    ['cb-admin-overview-picker',overview&&arrangeOverview(overview),systemAdmin],
    ['cb-admin-campaign-picker',campaigns,systemAdmin],
    ['cb-admin-gm-picker',document.getElementById('landing'),!systemAdmin&&adminScope.state.rows.length>0],
  ];
  for(const [id,host,visible] of hosts){
    const root=visible&&host?portal(host,id,open):document.getElementById(id);
    if(root){root.hidden=!visible;if(visible)paint(root);}
    if(id==='cb-admin-campaign-picker'&&systemAdmin&&campaigns&&campaigns.querySelector('.adminsectionhead')?.nextElementSibling!==root){
      campaigns.querySelector('.adminsectionhead')?.after(root);
    }
  }
}
