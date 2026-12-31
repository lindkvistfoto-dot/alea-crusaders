import {eligible,mapId,openScene} from './scene.js';
import './place.css';

const detail=document.getElementById('adminSiteDetail');
const table=document.getElementById('adminMapTable');
const login=document.getElementById('loginScreen');
if(detail&&table&&login&&window.ALEA_SUPABASE_CONFIG?.name==='development'){
  const launch=document.createElement('button');
  launch.className='smallbtn place-model-launch';
  launch.type='button';
  launch.textContent='Öppna i 3D';
  launch.title='Katakomberna · Hela modellen för SL';
  const owner=()=>{
    if(detail.closest('.hidden,[hidden]')||!login.classList.contains('hidden'))return null;
    const user=activeUser()?.id,campaign=centralCampaignId;
    if(!eligible({dev:true,user,campaign,manager:canManageCampaignMaps(),site:adminSelectedSiteId,
      preview:typeof adventurePlayerPreview!=='undefined'&&adventurePlayerPreview,maps:campaignMaps}))return null;
    return {user,campaign};
  };
  let close=null;
  function refresh(){
    if(!owner()){launch.remove();close?.();return;}
    if(!launch.isConnected)detail.querySelector('.admin-site-detail-head')?.append(launch);
  }
  const changes=new MutationObserver(refresh);
  changes.observe(table,{childList:true});
  for(let n=detail;n&&n!==document.body;n=n.parentElement)
    changes.observe(n,{attributes:true,attributeFilter:['class','hidden']});
  changes.observe(login,{attributes:true,attributeFilter:['class','hidden']});
  refresh();
  launch.addEventListener('click',async()=>{
    const initial=owner();
    if(!initial||close)return;
    const dialog=document.createElement('dialog');
    dialog.className='place-model-dialog';
    dialog.setAttribute('aria-label','Katakomberna i 3D');
    dialog.innerHTML='<header><strong>SL-vy</strong><small>Hela kartan · MAX 232</small><button type="button" class="smallbtn">Tillbaka till Platser</button></header><p role="status">Hämtar kartan…</p>';
    const status=dialog.querySelector('p');
    const controller=new AbortController(),{signal}=controller;
    let url;
    function stillHere(){
      const now=owner();
      return now?.user===initial.user&&now.campaign===initial.campaign;
    }
    const timer=setInterval(()=>{if(!stillHere())finish();},500);
    function finish(){
      if(signal.aborted)return;
      clearInterval(timer);controller.abort();dialog.close();dialog.remove();
      if(url)URL.revokeObjectURL(url);
      close=null;
    }
    close=finish;
    dialog.querySelector('button').onclick=finish;
    dialog.addEventListener('close',finish,{once:true});
    window.addEventListener('pagehide',finish,{once:true,signal});
    document.body.append(dialog);
    dialog.showModal();
    const request=(p_block,Accept)=>{
      if(!stillHere())throw Error('Kampanjen ändrades.');
      return authFetch('/rest/v1/rpc/read_campaign_map_3d',{
        method:'POST',headers:dbHeaders({Accept}),cache:'no-store',signal,
        body:JSON.stringify({p_campaign:initial.campaign,p_map:mapId,p_version:232,p_block})
      });
    };
    try{
      const data=await openScene(request,signal,value=>{status.textContent='Hämtar Katakomberna · '+value+' %';});
      if(signal.aborted||!stillHere())return finish();
      const scene=document.createElement('iframe');
      scene.title='Katakomberna · MAX 232';
      scene.referrerPolicy='no-referrer';
      scene.setAttribute('sandbox','allow-scripts');
      url=URL.createObjectURL(data);
      scene.src=url+'#karta';
      status.replaceWith(scene);
    }catch(error){
      if(signal.aborted)return;
      status.textContent='3D-vyn kunde inte öppnas. Stäng och försök igen. Den vanliga kartan finns kvar.';
    }
  });
}
