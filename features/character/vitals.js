import {RealtimeClient} from '@supabase/realtime-js';

const fields={KP:'current_kp',PSY:'current_psy',KPmax:'max_kp',PSYmax:'max_psy'};
const revision=v=>Number(v?.vitalRevision)||0;
const select='id,kp:data->live->KP,psy:data->live->PSY,kpm:data->live->KPmax,pm:data->live->PSYmax,rev:data->live->vitalRevision,inventoryRevision:data->inventoryRevision';
const unpack=row=>({KP:row.kp,PSY:row.psy,KPmax:row.kpm,PSYmax:row.pm,vitalRevision:row.rev});

// Advance only the saved vital fields in the dirty-check baseline. Preserve
// unsaved edits to equipment, skills, supplies and the rest of the sheet.
export function mergeVitals(character,fingerprint,incoming){
 const local=character.live??={};
 if(revision(incoming)<=revision(local))return null;
 const baseline=fingerprint?JSON.parse(fingerprint):null;
 const saved=baseline?(baseline.data.live??={}):{};
 let conflict=false;
 for(const k of Object.keys(fields)){
  const dirty=baseline&&local[k]!==saved[k];
  if(!dirty||incoming[k]!==saved[k]){
   if(dirty&&local[k]!==incoming[k])conflict=true;
   local[k]=incoming[k];
  }
  saved[k]=incoming[k];
 }
 local.vitalRevision=saved.vitalRevision=revision(incoming);
 return {fingerprint:baseline?JSON.stringify(baseline):null,conflict};
}

export function projectVitals(actor,live){
 if(actor.source_type!=='character')return false;
 const before=actor.current_kp;
 let changed=false;
 for(const [k,column] of Object.entries(fields)){
  const next=live[k]==null?null:Number(live[k]);
  if(actor[column]!==next){actor[column]=next;changed=true;}
 }
 if(before!==actor.current_kp&&actor.status!=='removed'){
  if(actor.current_kp===0)actor.status='dead';
  else if(before===0&&actor.current_kp>0&&actor.status==='dead')actor.status='active';
 }
 return changed;
}

export function installVitals(){
 const pending=new Map();
 let scope='',socket,channel,token,reading=false,again=false,nextRead=0,stopped=false;
 const identity=()=>typeof centralReady!=='undefined'&&centralReady&&centralCampaignId&&supabaseSession?.user?.id
  ?centralCampaignId+'/'+supabaseSession.user.id:'';
 function disconnect(){
  const old=socket,sub=channel;
  socket=channel=null;scope=token='';nextRead=0;
  if(old)void old.removeChannel(sub).catch(()=>{}).finally(()=>old.disconnect());
 }
 function apply(c,v){
  const result=mergeVitals(c,centralCharacterSnapshots.get(c._dbId),v);
  if(!result)return false;
  if(result.fingerprint)centralCharacterSnapshots.set(c._dbId,result.fingerprint);
  if(result.conflict)showBackupToast('KP eller PSY ändrades samtidigt. Kontrollera de sparade värdena.');
  if(typeof current!=='undefined'&&current===c&&document.getElementById('quick'))renderQuickOnly();
  return true;
 }
 function receive(key,rows,force=false){
  if(!key||key!==identity())return;
  let changed=false,redraw=false;
  const open=typeof activeCombat!=='undefined'&&activeCombat?.campaign_id===centralCampaignId&&
   ['setup','active','paused'].includes(activeCombat.status);
  for(const {id,live} of rows){
   const c=chars.find(item=>item._dbId===id);
   if(!c||(!force&&pending.has(id))||revision(live)<revision(c.live))continue;
   const updated=apply(c,live);
   changed=updated||changed;
   if(open&&(updated||force)){
    for(const a of combatants)if(a.source_id===id)redraw=projectVitals(a,live)||redraw;
   }
  }
  if(changed)window.aleaCharacterDrawerRefresh?.();
  if(redraw&&document.getElementById('combatBody'))renderCombat();
  if(window.parent===window){
   for(const frame of document.querySelectorAll('iframe.adventure-encounter-frame')){
    frame.contentWindow?.aleaVitals?.receive(key,rows,force);
   }
  }
 }
 async function refresh(){
  if(window.parent!==window){window.parent.aleaVitals?.refresh();return;}
  const key=identity();
  if(!key||stopped||document.hidden)return;
  if(reading){again=true;return;}
  reading=true;
  const roster=chars;
  try{
   const rows=await dbJson('characters?campaign_id=eq.'+encodeURIComponent(centralCampaignId)+'&select='+select,
    {signal:AbortSignal.timeout(8000)});
   if(roster===chars&&key===identity()){
    receive(key,rows.map(r=>({id:r.id,live:unpack(r)})));
    window.aleaGifts?.check(rows.filter(r=>!pending.has(r.id)));
   }
   nextRead=Date.now()+20000;
  }catch{nextRead=Date.now()+3000;}
  finally{reading=false;if(again){again=false;void refresh();}}
 }
 function tick(){
  if(stopped||window.parent!==window)return;
  const key=identity();
  if(key!==scope)disconnect();
  if(!key||document.hidden)return;
  if(!socket&&supabaseSession.access_token){
   scope=key;token=supabaseSession.access_token;
   socket=new RealtimeClient(SUPABASE_URL.replace(/^https:/,'wss:')+'/realtime/v1',{
    params:{apikey:SUPABASE_KEY},accessToken:async()=>supabaseSession?.access_token||null
   });
   channel=socket.channel('vitals:'+centralCampaignId)
    .on('postgres_changes',{event:'*',schema:'public',table:'character_vital_signals',
      filter:'campaign_id=eq.'+centralCampaignId},()=>void refresh())
    .subscribe(status=>{if(status==='SUBSCRIBED')void refresh();});
  }else if(socket&&token!==supabaseSession.access_token){
   token=supabaseSession.access_token;void socket.setAuth(token).catch(disconnect);
  }
  if(Date.now()>=nextRead)void refresh();
 }
 async function save(c,write){
  const id=c._dbId||c,key=identity(),roster=chars;
  if(!pending.has(id)&&c._dbId&&centralCharacterSnapshots.get(id)===characterSyncFingerprint(c))return;
  const task=(pending.get(id)||Promise.resolve()).catch(()=>{}).then(async()=>{
   if(!key||key!==identity()||roster!==chars)return;
   try{return await write();}
   catch(error){
    if(String(error?.message).includes('ALEA_INVENTORY_CONFLICT')&&window.aleaGifts&&c._dbId){
     await window.aleaGifts.refresh([c]);
     if(key===identity()&&roster===chars&&chars.includes(c))return write();
     throw error;
    }
    if(!String(error?.message).includes('ALEA_VITAL_CONFLICT')||!c._dbId)throw error;
    const row=(await dbJson('characters?campaign_id=eq.'+encodeURIComponent(centralCampaignId)+
     '&id=eq.'+encodeURIComponent(c._dbId)+'&select='+select))[0];
    if(!row||key!==identity()||roster!==chars)throw error;
    receive(key,[{id:c._dbId,live:unpack(row)}],true);
    if(!chars.includes(c))apply(c,unpack(row));
    return write();
   }
  });
  pending.set(id,task);
  try{return await task;}
  finally{if(pending.get(id)===task){pending.delete(id);void refresh();}}
 }
 function saved(c,sent,row){
  const v=row?.data?.live;
  if(!v||!revision(v))return JSON.stringify(sent);
  const changed=revision(v)!==revision(c.live);
  (c.live??={}).vitalRevision=revision(v);
  (sent.data.live??={}).vitalRevision=revision(v);
  if(changed)receive(identity(),[{id:c._dbId,live:v}],true);
  return JSON.stringify(sent);
 }
 if(window.parent===window){
  setInterval(tick,1000);
  document.addEventListener('visibilitychange',()=>{nextRead=0;tick();});
  window.addEventListener('online',()=>{nextRead=0;tick();});
  window.addEventListener('pagehide',()=>{stopped=true;disconnect();});
  window.addEventListener('pageshow',()=>{stopped=false;tick();});
 }
 return {receive,refresh,save,saved};
}
