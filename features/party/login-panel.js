import {renderHealth} from './sync-health.js';
import {createMessenger} from './messenger.js';
import artRecords from './components.json';
import {verifiedHonorImageUrl} from '../honors/honors-image-resolver.js';
import {createPartyPanel,loadArt,buildPartyRoster} from './panel.js';
import honorArtStyles from '../honors/honor-art.css?inline';
import styles from './panel.css?inline';
import {createPersonDetails} from './person-details.js';
import detailStyles from './details.css?inline';
import sheetStyles from '../character/arcane-character-drawer.css?inline';
import dockStyles from './login-panel.css?inline';
import storyteller from './sl.webp';
import {connectPartyPresence} from './presence.js';

function start() {
  const login = document.getElementById('loginScreen');
  const main = document.querySelector('main');
  let host, panel, detailView, syncViewport, scope, live, loadedAt=0, loading=false, roster=[], people=[], rows=[];
  let inbox,health,box,expiry;
  window.addEventListener('alea-encounter-health',e=>{
    health=e.detail;
    clearTimeout(expiry);
    if(health)expiry=setTimeout(()=>{health=null;if(scope&&panel)paint();},4500);
    if(scope&&panel)paint();
  });
  const channelPeers=Object.fromEntries(['GROUP','SYSTEM'].map(id=>[id,{
    owner:id,channel:id,name:id==='GROUP'?'Följet':'System',
    portrait:verifiedHonorImageUrl(artRecords.find(c=>c.key==='ARCANE_MESSENGER_'+id+'_PORTRAIT'))
  }]));
  let lastToken, lastPage='', retryAfter=0, suspended=false;

  function mount() {
    host=document.createElement('aside');
    host.id='partyRail';
    host.setAttribute('aria-label','Spelarlista');
    const shadow=host.attachShadow({mode:'open'});
    const sheet=document.createElement('style');
    sheet.textContent=honorArtStyles+'\n'+sheetStyles+'\n'+styles+'\n'+detailStyles+'\n'+dockStyles;
    const mountPoint=document.createElement('div');
    box=document.createElement('details');
    box.className='sync-health';box.hidden=true;
    box.innerHTML='<summary title="Visa stridskartans synkstatus"></summary><div></div>';
    shadow.append(sheet,mountPoint,box);
    function details(container,onTab) {
      return createPersonDetails(container,{sheet:()=>window.aleaPartyCharacters,onTab,inbox,onPeer:(p,intent)=>panel.openPerson(p,intent),
        onManage(c,page){
          window.aleaPartyCharacters.closeParty();panel.setState(1);
          window.aleaPartyCharacters.manage(c,page);
        }
      });
    }
    function desktop(person, trigger, messages) {
      window.aleaPartyCharacters?.showParty(person,trigger,messages,details);
    }
    panel=createPartyPanel(mountPoint,loadArt(artRecords.map(record=>({...record,url:verifiedHonorImageUrl(record)})),host),{
      onPortrait:(person,trigger)=>desktop(person,trigger,false),
      onRead:(person,trigger,intent=true)=>desktop(person,trigger,intent),
      onDetails(container,person,messages){
        detailView??=details(container); detailView.select(person,messages);
      },
      onVisibility(full){
        host.classList.toggle('party-full',full);
        syncViewport?.(); detailView?.setVisible(full);
      }
    });
    syncViewport=()=>{
      const vv=window.visualViewport;
      if (!vv || !host) return;
      host.style.setProperty('--party-vbottom',(vv.offsetTop+vv.height)+'px');
      host.style.setProperty('--party-vtop',vv.offsetTop+'px');
    };
    window.visualViewport?.addEventListener('resize',syncViewport);
    window.visualViewport?.addEventListener('scroll',syncViewport);
    syncViewport();
    document.body.append(host);
  }
  function reset() {
    inbox?.close(); inbox=null;
    scope=null; loadedAt=retryAfter=0; loading=false; roster=[]; people=[]; rows=[]; lastPage='';
    live?.close(); live=null;
    window.aleaPartyCharacters?.closeParty();
    if(syncViewport){
      window.visualViewport?.removeEventListener('resize',syncViewport);
      window.visualViewport?.removeEventListener('scroll',syncViewport);
    }
    detailView?.dispose(); panel?.destroy(); syncViewport=detailView=null;
    host?.remove(); host=panel=null;
  }
  function paint() {
    const page=window.aleaRefreshLocation?.activePage() || 'landing';
    const adventure=page==='mapPage';
    host.classList.toggle('party-adventure',adventure);
    panel.setAdventure(adventure);
    live?.move(page);
    lastPage=page;
    panel?.setSharedUnread(['GROUP','SYSTEM'].reduce((n,owner)=>n+Number(inbox?.info({owner})?.unread || 0),0));
    const current=adventure&&health&&health.campaign===scope.campaign&&health.user===scope.user&&centralCampaignRole==='gm'?health:null;
    renderHealth(box,current,people);
    host.classList.toggle('has-sync',Boolean(current));
    people.forEach((p,i)=>{
      // Only the account portrait carries its envelope.
      const unread=p.gmCharacter ? 0 : (inbox?.info(p)?.unread || 0);
      if (p.unread!==unread){p.unread=unread;rows[i].refresh()}
      const locations=live?.pages.get(p.owner);
      let colour=null, label='Hämtar närvaro';
      if (!navigator.onLine) label='Anslutning saknas';
      else if (p.owner===scope.user) {colour='GREEN';label='Du är inloggad';}
      else if (locations) {
        colour=locations.includes(page)?'GREEN':locations.length?'YELLOW':'RED';
        label={GREEN:'På samma sida',YELLOW:'På en annan sida',RED:'Ej ansluten'}[colour];
      }
      const report=current?.players.find(r=>r.id===p.owner);
      const offline=Boolean(current&&locations&&!locations.length&&(!report||report.stale));
      const alert=Boolean(report?.problem&&(!report.stale||locations?.includes(page)));
      if(alert){colour='RED';label='Synkproblem · '+(report.stale?'kvittens saknas':report.ms!=null?report.ms+' ms':'kontrollera anslutningen');}
      if (p.colour!==colour || p.statusLabel!==label || p.syncAlert!==alert || p.offline!==offline) {
        p.syncAlert=alert;p.offline=offline;
        p.colour=colour; p.statusLabel=label; rows[i].refresh();
      }
    });
  }
  function rebuild() {
    const known=scope.campaign && centralReady;
    const profiles=known ? campaignPlayerProfiles : [];
    const characters=known ? (window.aleaPartyCharacters?.list() || []) : [];
    const next=buildPartyRoster({
      members:roster,characters,profiles,user:scope.user,displayName:supabaseProfile?.display_name,
      sheet:window.aleaPartyCharacters,storyteller
    });
    if (next.length!==people.length || next.some((p,i)=>['name','portrait','owner','character','gmCharacter'].some(k=>people[i][k]!==p[k]))) {
      people=next; rows=panel.setPeople(people);
    }
    paint();
  }
  async function fetchMembers(current) {
    loading=true;
    try {
      const result=await dbJson('campaign_members?campaign_id=eq.'+encodeURIComponent(current.campaign)+'&select=user_id,role&order=user_id');
      if (scope!==current) return;
      const changed=roster.length!==result.length || result.some((m,i)=>m.user_id!==roster[i].user_id || m.role!==roster[i].role);
      roster=result; loadedAt=Date.now(); retryAfter=0;
      if (changed || !live) {
        live?.close();
        live=roster.length && navigator.onLine ? connectPartyPresence(current.campaign,current.user,roster.map(m=>m.user_id),paint,()=>inbox?.schedule()) : null;
      }
      rebuild();
    } catch {
      if (scope===current) retryAfter=Date.now()+15000;
    } finally { if (scope===current) loading=false; }
  }
  function refresh() {
    const session=typeof supabaseSession==='undefined'?null:supabaseSession;
    const user=session?.user?.id;
    if (suspended || !user || !login.classList.contains('hidden') || main.classList.contains('hidden')) {
      if (scope) reset();
      return;
    }
    const campaign=typeof centralCampaignId==='undefined'?null:centralCampaignId;
    if (!scope || user!==scope.user || campaign!==scope.campaign) {
      if (!scope || scope.user!==user) {
        reset(); mount();
      } else {
        inbox?.close(); inbox=null; live?.close(); live=null; roster=[]; people=[]; rows=[];
        loadedAt=retryAfter=0; loading=false;
        window.aleaPartyCharacters?.closeParty(); detailView?.dispose(); detailView=null;
        if (scope.campaign) panel.setState(0);
        panel.setPeople([]);
        host.shadowRoot.querySelector('.party-details').replaceChildren();
      }
      scope={user,campaign};
      if(campaign){
        const binding=scope;
        inbox=createMessenger(campaign,user,{changed:()=>{if(scope===binding)paint()},
          request:(path,opts)=>{if(scope!==binding || supabaseSession?.user?.id!==user) throw Error('Kontot har växlat.');return dbJson(path,opts)},
          identity:id=>channelPeers[id] || people.find(p=>p.owner===id && !p.gmCharacter)});
        inbox.schedule(0);
      }
    }
    if (lastToken!==session.access_token) { lastToken=session.access_token;live?.refreshToken(); }
    rebuild();
    if (campaign && navigator.onLine && !loading && Date.now()>=retryAfter && Date.now()-loadedAt>60000) void fetchMembers(scope);
  }
  const observer=new MutationObserver(()=>{
    if (!host || login.classList.contains('hidden')===false || main.classList.contains('hidden')) refresh();
    else if (lastPage!==window.aleaRefreshLocation?.activePage()) paint();
  });
  const attrs={attributes:true,attributeFilter:['class']};
  for (const section of main.querySelectorAll(':scope > section[id]')) observer.observe(section,attrs);
  // Authentication changes always re-evaluate the account binding, even if the route is unchanged.
  const authObserver=new MutationObserver(refresh);
  authObserver.observe(login,attrs);authObserver.observe(main,attrs);
  window.aleaPartyRail={refresh,fold:()=>panel?.setState(0)};
  window.addEventListener('pagehide',()=>{suspended=true;reset();});
  window.addEventListener('pageshow',()=>{suspended=false;refresh();});
  window.addEventListener('offline',()=>{live?.close();live=null;loadedAt=0;if(scope)paint();});
  window.addEventListener('online',()=>{refresh();inbox?.schedule()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){refresh();inbox?.schedule()}});
  setInterval(()=>{if(!document.hidden && scope)refresh();},15000);
  refresh();
}
if (['development', 'live'].includes(window.ALEA_SUPABASE_CONFIG?.name) && window.parent === window) start();
