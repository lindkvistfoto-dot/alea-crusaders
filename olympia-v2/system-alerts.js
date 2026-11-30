(()=>{'use strict';
const panel=document.getElementById('system-alerts');
if(!panel)return;
const indicator=document.getElementById('system-alert-indicator');
const list=document.getElementById('system-alert-list');
const state=document.getElementById('system-alert-state');
const health=document.getElementById('system-alert-health');
const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const localTime=value=>{if(!value)return'—';const date=new Date(value);return Number.isNaN(date.valueOf())?'—':date.toLocaleString('sv-SE')};
const labelStatus={active:'Aktivt',acknowledged:'Kvitterat · fortfarande aktivt',resolved:'Löst'};
const labelSeverity={critical:'KRITISKT',warning:'VARNING'};
function render(data){
 if(!Array.isArray(data.alerts)||!Array.isArray(data.health))throw Error('Ofullständigt svar från larmregistret.');
 const alerts=data.alerts;
 const open=alerts.filter(a=>a.status==='active'||a.status==='acknowledged');
 const critical=open.some(a=>a.severity==='critical');
 indicator.hidden=open.length===0;
 indicator.classList.toggle('critical-active',critical);
 indicator.textContent=open.length?('⚠ '+open.length+(open.length===1?' aktivt larm':' aktiva larm')+' · Visa'): 'Inga aktiva larm';
 if(!open.length)list.hidden=true;
 state.hidden=open.length>0;
 state.textContent=alerts.length>=100?'Inga aktiva larm bland de senaste 100.':'Inga aktiva larm';
 indicator.setAttribute('aria-expanded',String(!list.hidden));
 panel.hidden=false;
 list.innerHTML=open.map(a=>{
   const affected=a.affected&&typeof a.affected==='object'?JSON.stringify(a.affected):String(a.affected||'');
   const history=Array.isArray(a.history)?a.history:[];
   const ack=a.status==='active'?'<button type="button" data-ack="'+safe(a.id)+'">Kvittera</button>':a.status==='acknowledged'?'<span class="alert-acknowledged">Kvitterat; inväntar återkontroll</span>':'';
   return '<article class="system-alert '+(a.severity==='critical'?'is-critical':'is-warning')+'">'+
     '<div class="system-alert-heading"><strong>'+safe(labelSeverity[a.severity]||a.severity)+' · '+safe(a.environment)+'</strong><span>'+safe(labelStatus[a.status]||a.status)+'</span></div>'+
     '<p><b>'+safe(a.system)+' / '+safe(a.component)+'</b> · <code>'+safe(a.error_code)+'</code></p>'+
     '<p>'+safe(a.description)+'</p>'+
     '<p class="system-alert-meta">Uppstod: '+safe(localTime(a.occurred_at))+' · Senaste kontroll: '+safe(localTime(a.last_checked_at))+'</p>'+
     (affected?'<details><summary>Berörda jobb eller objekt</summary><pre>'+safe(affected)+'</pre></details>':'')+
     (a.recommended_action?'<p><b>Åtgärd:</b> '+safe(a.recommended_action)+'</p>':'')+
     '<details><summary>Larmlogg ('+history.length+')</summary><ul>'+history.map(h=>'<li>'+safe(h.event)+' · '+safe(localTime(h.at))+(h.code?' · '+safe(h.code):'')+'</li>').join('')+'</ul></details>'+
     '<div class="system-alert-actions">'+ack+'</div></article>';
 }).join('')||'<p>Inga aktiva larm.</p>';
 list.querySelectorAll('[data-ack]').forEach(button=>button.addEventListener('click',async()=>{
   button.disabled=true;
   try{await window.olympiaV2Request({action:'system_alert_ack',alert_id:button.dataset.ack});await refresh()}
   catch(error){button.disabled=false;button.textContent='Kunde inte kvittera · försök igen';}
 }));
 const runs=data.health;
 health.innerHTML='<h3>Senaste körningar</h3>'+(runs.map(run=>'<p><b>'+safe(run.environment)+' · '+safe(run.system)+' / '+safe(run.component)+'</b> · '+safe(run.status==='success'?'OK':'FEL')+' · senaste lyckade kontroll '+safe(localTime(run.last_success_at))+(run.error_code?' · '+safe(run.error_code):'')+'</p>').join('')||'<p>Ingen körhistorik rapporterad ännu.</p>');
}
let latestRead=0;
async function refresh(){
 if(!window.olympiaV2Request)return;
 const read=++latestRead;
 if(!window.olympiaV2HasVerifiedSession?.()){
  panel.hidden=false;state.hidden=false;indicator.hidden=true;
  list.hidden=true;list.replaceChildren();health.replaceChildren();
  state.textContent='Larmstatus väntar på Zeus-verifiering.';return;
 }
 try{
  const data=await window.olympiaV2Request({action:'system_alert_list'});
  if(read===latestRead)render(data);
 }catch(error){
  if(read!==latestRead)return;
  panel.hidden=false;state.hidden=false;
  indicator.hidden=true;indicator.setAttribute('aria-expanded','false');
  list.hidden=true;list.replaceChildren();health.replaceChildren();
  state.textContent='Larmstatus kunde inte verifieras. '+(error.message||'Anslutningsfel.');
 }
}
indicator.addEventListener('click',()=>{list.hidden=!list.hidden;indicator.setAttribute('aria-expanded',String(!list.hidden));if(!list.hidden)list.scrollIntoView({block:'nearest'});});
document.addEventListener('olympia-session-state',refresh);
refresh();
setInterval(()=>{if(!document.hidden)refresh()},90000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();