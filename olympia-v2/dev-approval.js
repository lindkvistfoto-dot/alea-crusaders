(()=>{'use strict';
const endpoint='https://wkiuyklzzroavclnsxna.supabase.co/functions/v1/olympia-control';
const key='sb_publishable_LEWEgrZpK5hktEw6UPCAog_zB2R83et';
const status=document.getElementById('zeus-session');
const previewReadOnly=/^[0-9a-f]{8}\.alea-crusaders\.pages\.dev$/.test(location.hostname);
window.olympiaV2ReadOnly=previewReadOnly;
if(previewReadOnly){const notice=document.createElement('p');notice.className='notice';notice.textContent='Förhandsvisning med läsbehörighet. Beslut fattas i publicerad DEV.';status.before(notice)}
let verified=false,busy=false;
let githubReadBlockedUntil=0;
const githubReadActions=new Set(['pull_request_list','pull_request_candidate_parents','pull_request_status','auto_candidate_diagnostics']);
const previewReadActions=new Set([
 'session_check','system_alert_list','idea_list','current_refs','deployment_check','publication_status',
 'pull_request_history','candidate_check',...githubReadActions
]);
async function session(){if(!window.aleaOlympiaSessionClient?.getSession)throw Error('OLYMPIA_SESSION_CLIENT_UNAVAILABLE');return await window.aleaOlympiaSessionClient.getSession()}
function requestId(){try{return crypto.randomUUID()}catch(_){return Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}}
async function call(action,session,timeout=20000){
 if(previewReadOnly&&!previewReadActions.has(action.action))throw Error('Förhandsvisningen har läsbehörighet. Öppna OLYMPIA i publicerad DEV för att fatta beslut.');
 if(!session?.access_token)throw Error('ALEA_SESSION_REFRESH_REQUIRED');
 const id=requestId(),started=performance.now(),controller=new AbortController();
 let timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;controller.abort()},timeout);
 console.info('[OLYMPIA request]',JSON.stringify({id,action:action.action,phase:'start',at:new Date().toISOString()}));
 try{
  const response=await fetch(endpoint,{
   method:'POST',headers:{Authorization:'Bearer '+session.access_token,apikey:key,'Content-Type':'application/json'},
   body:JSON.stringify({...action,diagnostics:{requestId:id,clientStartedAt:new Date().toISOString()}}),signal:controller.signal
  });
  const result=await response.json().catch(error=>{if(timedOut)throw Error('OLYMPIA_REQUEST_TIMEOUT');return {}});
  if(timedOut)throw Error('OLYMPIA_REQUEST_TIMEOUT');
  console.info('[OLYMPIA request]',JSON.stringify({id,action:action.action,phase:'finish',status:response.status,elapsedMs:Math.round(performance.now()-started)}));
  if(verified&&response.status===503&&/Supabase Auth/i.test(result?.message||''))unavailable(Error(result.message));
  return {response,result};
 }catch(error){
  console.warn('[OLYMPIA request]',JSON.stringify({id,action:action.action,phase:'error',elapsedMs:Math.round(performance.now()-started),name:error?.name||'Error',message:String(error?.message||error)}));
  if(timedOut)throw Error('OLYMPIA_REQUEST_TIMEOUT');
  throw error;
 }finally{clearTimeout(timer)}
}
const connectionStages={session:'pending',zeus:'pending',github:'pending'};
function renderConnection(message,good){let el=document.getElementById('connection-health');if(!el){el=document.createElement('section');el.id='connection-health';el.className='panel';el.setAttribute('role','status');el.setAttribute('aria-live','polite');status.insertAdjacentElement('afterend',el)}el.replaceChildren();const heading=document.createElement('strong');heading.textContent='Anslutningskontroll · ALEA DEV';el.append(heading);for(const [key,label] of [['session','DEV-inloggning'],['zeus','Zeus-behörighet'],['github','GitHub PR-lista']]){const p=document.createElement('p');const state=connectionStages[key];p.style.margin='8px 0';p.style.color=state==='ok'?'#7fdfaa':state==='error'?'#fa9790':'#bdb3a4';p.textContent=(state==='ok'?'✓ ':state==='error'?'✕ ':'○ ')+label+(state==='pending'?' · inte verifierad':state==='ok'?' · fungerar':' · problem');el.append(p)}const detail=document.createElement('p');detail.style.borderLeft='3px solid '+(good?'#3ea776':'#e5b95d');detail.style.paddingLeft='10px';detail.textContent=message;el.append(detail)}
function showConnection(message,good){renderConnection(message,good)}
function explainConnection(error){const msg=String(error?.message||error||'');if(/Supabase Auth.*503/i.test(msg))return 'Supabase Auth svarar inte just nu.';if(/GITHUB_RATE_LIMITED/i.test(msg))return 'GitHubs API-läsgräns är nådd. DEV-sessionen och Zeus-behörigheten verifieras separat.';if(/GITHUB_APP_TOKEN_FAILED_422/i.test(msg))return 'GitHub avvisade skapandet av en installations-token. CI kunde inte verifieras; inloggningen är kontrollerad separat.';if(/GITHUB_APP_TOKEN_FAILED_/i.test(msg)||/GITHUB_(?:PR_LIST|READ_UNAVAILABLE|REQUEST_FAILED)/i.test(msg))return 'GitHub kunde inte leverera PR-status. ALEA-sessionen och Zeus-behörigheten verifieras separat.';if(/ALEA_SESSION_REFRESH_REQUIRED/i.test(msg))return 'ALEA-sessionen kunde inte förnyas i den här fliken. Öppna ALEA DEV; om ALEA visar inloggningssidan, logga in där och starta OLYMPIA från Admin.';if(/ALEA_SESSION_BRIDGE_TIMEOUT|OLYMPIA_PARENT/i.test(msg))return 'ALEA DEV svarade inte på sessionsförfrågan. Öppna OLYMPIA från Admin i ALEA DEV.';if(/OLYMPIA_SESSION_CLIENT_UNAVAILABLE/i.test(msg))return 'OLYMPIA:s sessionkoppling kunde inte laddas. Ladda om sidan en gång.';if(/session|invalid.jwt|expired.jwt/i.test(msg))return 'ALEA DEV-sessionen saknas eller har gått ut. Öppna OLYMPIA från Admin efter att ALEA-sessionen återställts.';if(/403|auktoriser|behörighet/i.test(msg))return 'OLYMPIA nekade Zeus-behörigheten (403). Kontrollera att rätt ALEA-konto är inloggat.';if(/401/i.test(msg))return 'Supabase Auth avvisade sessionen (401). Öppna OLYMPIA från Admin så ALEA kan förnya den.';if(/429/i.test(msg))return 'Tjänsten begränsar anropen (429). Försök senare.';if(/OLYMPIA_REQUEST_TIMEOUT|502|503|504|fetch|timeout|abort/i.test(msg))return 'Anslutningen avbröts eller tog för lång tid. Statusen är overifierad; besluten förblir låsta.';return msg||'Okänt anslutningsfel.'}
window.olympiaV2ReadError=explainConnection;
function isTransportFailure(error){return /OLYMPIA_REQUEST_TIMEOUT|AbortError|aborted|signal is aborted|failed to fetch|networkerror|network request failed|timeout|502|503|504/i.test(String(error?.name||'')+' '+String(error?.message||error||''))}
const retryDelays=[3000,10000,30000,60000];
let retryIndex=0,retryTimer=null,recovering=false,verificationPending=null;
window.olympiaV2HasVerifiedSession=()=>verified;

function setVerified(value){
 verified=value;
 window.olympiaV2ZeusVerified=value&&!previewReadOnly;
 window.olympiaV2SetZeusVerified?.(window.olympiaV2ZeusVerified);
 if(!value){
  window.olympiaV2InvalidateCandidateStatuses?.();
  document.querySelectorAll('[data-live-verified-at]').forEach(button=>{button.disabled=true});
 }
 document.dispatchEvent(new Event('olympia-session-state'));
}
function clearRetry(){
 clearTimeout(retryTimer);
 retryTimer=null;
}
function scheduleVerification(){
 if(!recovering||verified||document.hidden||retryTimer!==null)return;
 const delay=retryDelays[retryIndex];
 retryIndex=Math.min(retryIndex+1,retryDelays.length-1);
 retryTimer=setTimeout(()=>{retryTimer=null;if(!document.hidden)verify()},delay);
}
function unavailable(error){
 recovering=true;
 connectionStages.zeus='pending';
 connectionStages.github='pending';
 setVerified(false);
 const message=explainConnection(error)+' OLYMPIA verifierar Zeus igen automatiskt.';
 status.textContent=message;
 showConnection(message,false);
 if(!verificationPending)scheduleVerification();
}
window.olympiaV2Request=async (action,providedSession=null)=>{
 if(recovering&&action.action!=='session_check')throw Error('Zeus-verifieringen pågår.');
 let current=providedSession;
 try{if(!current)current=await session()}catch(error){
  connectionStages.session='error';connectionStages.zeus='pending';connectionStages.github='pending';
  showConnection(explainConnection(error),false);throw error;
 }
 if(!current){
  connectionStages.session='error';connectionStages.zeus='pending';connectionStages.github='pending';
  showConnection('ALEA DEV-session saknas. Öppna OLYMPIA från Admin i ALEA DEV.',false);
  throw Error('Giltig ALEA DEV-session saknas');
 }
 connectionStages.session='ok';
 const readAction=githubReadActions.has(action.action);
 if(readAction&&Date.now()<githubReadBlockedUntil)throw Error('GITHUB_RATE_LIMITED_'+Math.floor(githubReadBlockedUntil/1000));
 try{
  const timeout=['auto_candidate_diagnostics','pull_request_candidate_parents'].includes(action.action)?60000:20000;
  const {response,result}=await call(action,current,timeout);
  if(!response.ok||result.ok!==true){
   const error=Error(result.message||'Supabase HTTP '+response.status);
   throw error;
  }
  if(action.action==='pull_request_list'){
   connectionStages.github='ok';showConnection('GitHub svarade: '+(result.pullRequests||[]).length+' PR mottagna.',true);
  }
  return result;
 }catch(error){
  const match=String(error?.message||error).match(/GITHUB_RATE_LIMITED(?:_([0-9]+))?/i);
  if(readAction&&match)githubReadBlockedUntil=Math.max(Date.now()+60000,Number(match[1]||0)*1000);
  if(action.action==='pull_request_list')connectionStages.github=isTransportFailure(error)?'pending':'error';
  if(!recovering)showConnection(explainConnection(error),false);
  throw error;
 }
};
function verify(){
 clearRetry();
 if(!verificationPending)verificationPending=verifyConnection().finally(()=>{
  verificationPending=null;
  scheduleVerification();
 });
 return verificationPending;
}
window.olympiaV2RefreshConnection=()=>verified?window.olympiaV2Refresh?.():verify();
async function verifyConnection(){
 let current;
 try{
  current=await session();
  if(!current)throw Error('ALEA DEV-session saknas. Öppna OLYMPIA från Admin i ALEA DEV.');
 }catch(error){
  recovering=false;retryIndex=0;
  connectionStages.session='error';connectionStages.zeus='pending';connectionStages.github='pending';
  setVerified(false);
  status.textContent=String(error?.message||'').startsWith('ALEA DEV-session saknas')?error.message:explainConnection(error);
  showConnection(status.textContent,false);return;
 }
 connectionStages.session='ok';
 try{
  await window.olympiaV2Request({action:'session_check'},current);
 }catch(error){
  if(isTransportFailure(error)&&!/inte konfigurerad/i.test(error.message)){
   unavailable(error);return;
  }
  recovering=false;retryIndex=0;
  connectionStages.zeus='error';connectionStages.github='pending';
  setVerified(false);
  status.textContent='Zeus-behörighet kunde inte verifieras: '+explainConnection(error);
  showConnection(explainConnection(error),false);return;
 }
 recovering=false;retryIndex=0;
 connectionStages.zeus='ok';setVerified(true);
 status.textContent='Zeus-behörighet verifierad · hämtar GitHub PR separat';
 showConnection('ALEA DEV-session och Zeus-behörighet verifierades. GitHub PR-listan kontrolleras separat.',true);
 const prListPromise=window.olympiaV2Request({action:'pull_request_list',includeCandidateParents:false},current);
 prListPromise.catch(()=>{});
 const listDisplay=window.olympiaV2Refresh?.(prListPromise);
 await listDisplay;
}
function feedback(button,message){const card=button.closest('[data-pr]');let target=card.querySelector('[data-dev-result]');if(!target){target=document.createElement('p');target.className='notice';target.setAttribute('data-dev-result','');target.setAttribute('role','status');button.closest('.lane').append(target)}target.textContent=message;try{sessionStorage.setItem('olympia-v2-approval-'+card.dataset.pr,JSON.stringify({sha:button.dataset.headSha,message,at:Date.now()}))}catch(_){}}
document.addEventListener('click',async event=>{const button=event.target.closest('[data-dev-approve]');if(!button||busy)return;const number=Number(button.dataset.devApprove),sha=button.dataset.headSha;const decisionStatus=document.getElementById('dev-decision-status');if(decisionStatus)decisionStatus.hidden=true;feedback(button,'Hämtar aktuell GitHub-status för DEV-godkännande…');if(!verified){feedback(button,'Stopp: Zeus-session inte verifierad.');return}if(!Number.isSafeInteger(number)||number<1||!/^[a-f0-9]{40}$/i.test(sha)){feedback(button,'Stopp: ogiltigt PR-nummer eller SHA.');return}busy=true;button.disabled=true;try{const latest=await (window.olympiaV2RefreshPrStatus?.(number,sha)??window.olympiaV2Request({action:'pull_request_status',pullRequestNumber:number,pullRequestHeadSha:sha}));const checks={check_runs:latest.checkRuns||[],total_count:latest.checkRunsTotalCount,sha:latest.checkRunSha},status={statuses:latest.statuses||[],state:latest.combinedStatusState||'unknown',sha:latest.statusSha};const assessment=window.olympiaCiValidation?.assess?.(checks,status,sha);if(latest.pullRequest?.mergeable!==true||latest.pullRequest?.mergeableState!=='clean'){throw Error('GitHub bekräftar inte att PR:en är mergebar. Kontrollera kontroller och mergekonflikter.')}button.dataset.ciVerifiedAt=String(latest.verifiedAt||Date.now());if(latest.pullRequest?.state!=='open'||latest.pullRequest?.draft||latest.pullRequest?.baseRef!=='development'||latest.pullRequest?.headSha!==sha){throw Error('PR-versionen eller PR-statusen har ändrats. Uppdatera OLYMPIA innan beslut.')}if(!assessment||assessment.state!=='success'){throw Error((assessment?.label||'Aktuell CI-status kunde inte verifieras')+'. Ingen merge genomfördes.')}if(!/^[0-9a-f]{40}$/.test(button.dataset.developmentSha||'')||latest.developmentSha!==button.dataset.developmentSha)throw Error('Development har ändrats eller kunde inte verifieras. Uppdatera status före beslut.');if(!latest.previewUrl)throw Error("Cloudflare saknar verifierad preview för aktuell PR-commit.");if(!confirm('Godkänn PR #'+number+' och squash-merga till development?')){feedback(button,'DEV-godkännande avbrutet.');button.disabled=false;return}feedback(button,'Aktuell CI är godkänd · skickar Zeus-beslut till OLYMPIA…');const {response,result}=await call({action:'approve_and_merge_dev',pullRequestNumber:number,pullRequestHeadSha:sha,expectedDevelopmentSha:latest.developmentSha},await session());if(!response.ok||result.ok!==true||result.merged!==true||!/^[a-f0-9]{40}$/i.test(result.sha||'')){const stage=result.stage||'server';const message=result.message||'GitHub bekräftade ingen merge. Kontrollera PR-status innan du försöker igen.';throw Error('HTTP '+response.status+' · '+stage+' · '+message)}feedback(button,'DEV-merge bekräftad av GitHub · '+result.sha);button.textContent='DEV godkänd ✓';await window.olympiaV2Refresh?.()}catch(error){const reason=error.name==='AbortError'?'Timeout. Uppdatera PR-status innan ett nytt försök.':error.message;feedback(button,'Ingen bekräftad merge: '+reason);if(decisionStatus){decisionStatus.textContent='DEV-beslut för PR #'+number+' saknar bekräftad merge. '+reason;decisionStatus.hidden=false}await window.olympiaV2Refresh?.()}finally{busy=false}},false);

// LIVE candidate workflow reuses the existing server-side Zeus decision bridge.
// The canonical DEV interface submits decisions to the server-side approval checks.
const candidateRequests=new Map();
const candidateCacheUntil=new WeakMap();
window.olympiaV2InvalidateCandidateStatuses=()=>{
 document.querySelectorAll('#cards [data-candidate-status]').forEach(node=>candidateCacheUntil.delete(node));
};
const renderingCandidates=new WeakSet();
const lifecycleLabels={group_review:"Samlad granskning",group_pending:"Inväntar publicering",group_published:"Kodpaket publicerat",dev_only:'Klart i DEV',empty_merge:'Ingen ny DEV-ändring',content_present:'Ingen ny koddifferens',preparing:'Förbereds',building:'Byggs',verifying:'Verifieras',ready_for_review:'Klar för granskning',blocked:'Blockerad',approved:'Beslut registrerat',publishing:'Publiceras',awaiting_publication:'Inväntar publicering',failed:'Misslyckad',stale:'Inaktuell',superseded:'Ersatt',cancelled:'Avbruten'};
function candidatePreviewLink(candidate){
 try{
  const url=new URL(candidate.previewUrl);
  if(!/^https:\/\/[0-9a-f]{8}\.alea-crusaders\.pages\.dev\/$/.test(url.href)||!Number.isSafeInteger(candidate.releasePr))return null;
  const link=document.createElement('a');link.className='action';link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
  link.textContent='Förhandsvisa LIVE-kandidat #'+candidate.releasePr;return link;
 }catch(_){return null}
}
// The status node survives list refreshes. Restore the summary of its current card from the same result.
const candidateSummaries=new WeakMap();
function renderCandidateSummary(node){
 const summary=candidateSummaries.get(node),card=node.closest('[data-pr]');
 if(!summary||!card)return;
 const badge=card.querySelector('.pr-summary .pill');
 if(badge){badge.textContent=summary.label;badge.className='pill '+summary.state}
 const reason=card.querySelector('[data-live-reason]');
 if(reason){reason.textContent=summary.reason;reason.hidden=!summary.reason}
 const note=card.querySelector('.pr-safety-note');
 if(note)note.hidden=summary.published||summary.closed;
 for(const step of card.querySelectorAll('[data-live-stage]')){
  const activeTest=!summary.closed&&step.dataset.liveStage==='test'&&!summary.published;
  step.classList.toggle('done',summary.published);
  step.classList.toggle('current',activeTest&&summary.state!=='bad');
  step.classList.toggle('blocked',activeTest&&summary.state==='bad');
 }
}
function candidateBadge(node,label,state,published=false,reason='',closed=false){
 candidateSummaries.set(node,{label,state,published,reason,closed});
 renderCandidateSummary(node);
}
window.olympiaV2CheckCandidateStatuses=async(selected=null)=>{
 const targets=selected?[selected]:[...document.querySelectorAll('[data-candidate-status]')];
 if(!targets.length)return;
 if(!verified){if(selected)throw Error('Zeus-behörigheten är ännu inte verifierad.');targets.forEach(node=>{candidateBadge(node,'Ej verifierad','wait');node.textContent='LIVE-status väntar på Zeus-verifiering.'});return}
 let cursor=0;
 const runOne=async node=>{
    const number=Number(node.dataset.candidateStatus),sha=node.dataset.mergeSha||'';
    const requestKey=number+'|'+sha;
    renderCandidateSummary(node);
    if(renderingCandidates.has(node)||(!selected&&(candidateCacheUntil.get(node)||0)>Date.now()))return;
    renderingCandidates.add(node);
    try{
     if(!Number.isSafeInteger(number)||number<1||!/^[a-f0-9]{40}$/i.test(sha)){
      candidateBadge(node,'Ej verifierad','bad');node.textContent='Kandidatens DEV-mergeversion saknas. Teknisk granskning krävs.';return;
     }
     let request=candidateRequests.get(requestKey);
     if(!request){
      request=window.olympiaV2Request({action:'auto_candidate_diagnostics',pullRequestNumber:number,testedDevSha:sha})
       .finally(()=>candidateRequests.delete(requestKey));
      candidateRequests.set(requestKey,request);
     }
     const result=await request;
     candidateCacheUntil.set(node,Date.now()+180000);
     if(!node.isConnected)return;
     node.replaceChildren();
     const line=document.createElement('p');node.append(line);
     const candidate=result.candidate;
     candidateBadge(node,'Verifieras','wait');
     // Link only a candidate returned by the verified server diagnostic.
     // Do not infer parentage from PR titles, branch names, or numbers.
     const grouped=['group_review','group_pending','group_published'].includes(candidate?.stage);
     if(!grouped&&Number.isSafeInteger(candidate?.releasePr)&&candidate.releasePr>0){
      const parentCard=node.closest('[data-pr]');
      if(parentCard){
       let relation=parentCard.querySelector('[data-live-child]');
       if(!relation){relation=document.createElement('p');relation.className='muted';relation.dataset.liveChild='true';parentCard.querySelector('.pr-body')?.prepend(relation)}
       relation.textContent='Parent DEV #'+number+' · Child LIVE #'+candidate.releasePr;
       const childCard=[...document.querySelectorAll('#cards > [data-pr]')].find(card=>Number(card.dataset.pr)===candidate.releasePr);
       if(childCard&&!parentCard.closest('#old-releases')){
        childCard.classList.add('pr-child');
        childCard.dataset.parentPr=String(number);
        const heading=childCard.querySelector('.pr-summary small');
        if(heading)heading.textContent='Child LIVE #'+candidate.releasePr+' · Parent DEV #'+number;
        parentCard.insertAdjacentElement('afterend',childCard);
       }
      }
     }
     if(candidate?.stage==='withdrawn'){
      candidateBadge(node,'Avslutad','muted',false,candidate.message,true);
      line.className='muted';line.textContent=candidate.message;
     }else if(candidate?.published===true){
      candidateBadge(node,'Publicerad','good',true);line.className='good';line.textContent='Publicerad i LIVE · verifierad'+(candidate.liveMergeSha?' · '+candidate.liveMergeSha.slice(0,10):'');
     }else if(candidate?.ready===true&&candidate.readinessVersion===3&&candidate.releasePr&&candidate.releaseUrl){
      candidateBadge(node,'Klar för godkännande','good');line.className='good';line.textContent='LIVE-kandidat #'+candidate.releasePr+' · verifierad och redo för granskning.';
      const checks=document.createElement('p');checks.className='good';checks.textContent='✓ Kontroller verifierade för aktuell SHA '+candidate.releasePrSha;node.append(checks);
      const link=document.createElement('a');link.className='action';link.href=candidate.releaseUrl;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Visa verifierad LIVE-kandidat #'+candidate.releasePr;node.append(link);
      // A release PR is not a deploy preview. Never guess a Cloudflare URL.
      const review=document.createElement('div');review.className='live-review';
      const heading=document.createElement('strong');heading.textContent='LIVE · Förhandsgranskning';review.append(heading);
      const preview=document.createElement('button');preview.type='button';preview.disabled=true;
      preview.textContent='Förhandsvisa LIVE · inväntar säker preview';review.append(preview);
      if(candidate.previewUrl){
       const link=candidatePreviewLink(candidate);
       if(link)preview.replaceWith(link);
      }
      const note=document.createElement('p');note.className='muted';note.textContent=candidate.previewUrl?'Förhandsvisning och kandidatkontroller är verifierade. LIVE-godkännande kräver separat bekräftelse.':'Kandidatens tester är godkända. En versionsbunden förhandsvisning saknas ännu. LIVE-beslut är låsta.';review.append(note);
      const decisions=document.createElement('div');decisions.className='actions';
      const candidateReady=!previewReadOnly&&candidate.readinessVersion===3&&Number.isInteger(number)&&number>0&&Number.isInteger(candidate.releasePr)&&candidate.releasePr>0&&result.issue?.number>0&&/^[a-f0-9]{40}$/i.test(result.testedDevSha||'')&&/^[a-f0-9]{40}$/i.test(candidate.candidateTreeSha||'')&&/^[a-f0-9]{40}$/i.test(candidate.releasePrSha||'')&&Boolean(candidate.previewUrl);
      const approve=document.createElement('button');approve.type='button';approve.dataset.liveVerifiedAt=String(Date.now());approve.textContent='Godkänn LIVE';approve.disabled=!candidateReady;decisions.append(approve);
      if(candidateReady)approve.addEventListener('click',async()=>{
       if(busy||!verified||Date.now()-Number(approve.dataset.liveVerifiedAt)>=180000){approve.disabled=true;return}
       const confirmed=confirm('Godkänn LIVE-kandidat #'+candidate.releasePr+' för PR #'+number+'? Detta squash-mergar releaseförslaget till main och startar verklig LIVE-publicering. Åtgärden kan inte ångras automatiskt.');
       if(!confirmed)return;
       busy=true;approve.disabled=true;feedback(approve,'Verifierar LIVE-kandidat och publiceringsvillkor…');
       try{
        const {response:reply,result:outcome}=await call({action:'decision',decision:'final_approval',itemId:'PR-'+number,testedDevSha:result.testedDevSha,candidateIssue:result.issue.number,candidateTreeSha:candidate.candidateTreeSha,releasePrSha:candidate.releasePrSha},await session(),60000);
        if(!reply.ok||outcome.ok!==true)throw Error(outcome.message||'LIVE-godkännandet kunde inte verifieras');
        feedback(approve,'GitHub bekräftade LIVE-merge · '+(outcome.mergeSha||'')+'. Publicering verifieras separat.');
        approve.textContent='LIVE-merge genomförd ✓';
        await window.olympiaV2Refresh?.();
       }catch(error){
        feedback(approve,'Ingen bekräftad LIVE-merge: '+(error.name==='AbortError'?'Timeout – kontrollera status innan nytt försök':error.message));
        // Do not enable retries without refreshing candidate and baseline status.
       }finally{busy=false}
      });
      for(const label of ['Lägg i releasepaket','Omarbeta','Kasta']){
       const control=document.createElement('button');control.type='button';control.disabled=true;control.textContent=label;decisions.append(control);
      }
      review.append(decisions);node.append(review);
     }else if(candidate?.blocked){
      const tone=candidate.historicalFailure?'wait':'bad';
      line.className=tone;
      line.textContent=[candidate.historicalFailure?'Tidigare kandidatbygge.':'',candidate.failedStep?'Felande steg: '+candidate.failedStep+'.':'',candidate.message,candidate.nextAction].filter(Boolean).join(' ')||'LIVE-kandidaten är blockerad.';
      candidateBadge(node,lifecycleLabels[candidate.stage]||'Blockerad',tone,false,line.textContent);
      if(candidate.reasonCode==='LIVE_BASE_PROTECTION_UNVERIFIED'&&candidate.previewUrl){
       const link=candidatePreviewLink(candidate);
       if(link)node.append(link);
      }
      if(candidate.priorFailure){const prior=document.createElement('p');prior.className='muted';prior.textContent='Tidigare körning: '+candidate.priorFailure;node.append(prior)}
      const workflowRunUrl=candidate.candidateRunUrl||candidate.workflowRunUrl;
      if(workflowRunUrl&&/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/actions\/runs\/\d+$/.test(workflowRunUrl)){
       const run=document.createElement('a');run.className='action';run.href=workflowRunUrl;run.target='_blank';run.rel='noopener noreferrer';run.textContent='Visa misslyckad körning';node.append(run);
      }
      const staleBaseline=candidate.reasonCode==='LIVE_BASELINE_CHANGED'||candidate.reasonCode==='CANDIDATE_HEAD_UNATTESTED';
      const incomplete=candidate.reasonCode==='CANDIDATE_REQUEST_INCOMPLETE';
      const blockedRun=candidate.reasonCode==='CANDIDATE_WORKFLOW_BLOCKED';
      if((incomplete||staleBaseline||(blockedRun&&(candidate.releasePr||candidate.releasePrNotCreated===true)))&&candidate.blocked&&Number.isSafeInteger(result.issue?.number)&&result.issue.number>0){
       const rebuild=document.createElement('button');rebuild.type='button';rebuild.disabled=previewReadOnly;rebuild.className='action';rebuild.textContent=incomplete?'Återställ byggbeställningen':blockedRun?'Återuppta blockerad LIVE-kandidat':'Skapa ny LIVE-kandidat från aktuell LIVE';node.append(rebuild);
       rebuild.addEventListener('click',async()=>{
        if(busy||!verified)return;
        const order=incomplete?'Återställ byggbeställningen på samma journal':blockedRun?'Återuppta den blockerade kandidaten':'Skapa en ny verifierad LIVE-kandidat';
        if(!confirm(order+' för PR #'+number+' från aktuell main? Ingen ändring publiceras till LIVE.'))return;
        busy=true;rebuild.disabled=true;line.textContent='Bygger om kandidaten mot aktuell LIVE-bas…';
        try{
         const outcome=await window.olympiaV2Request({action:'resume_stale_candidate',pullRequestNumber:number,testedDevSha:result.testedDevSha,candidateIssue:result.issue.number});
         line.textContent=outcome.message||'Ny kandidat begärd. LIVE är oförändrat.';
         candidateCacheUntil.delete(node);
         await window.olympiaV2Refresh?.();
         window.olympiaV2CheckCandidateStatuses?.();
        }catch(error){
         line.textContent='Ny kandidat kunde inte skapas: '+String(error.message||error);
         rebuild.disabled=false;
        }finally{busy=false}
       });
      }
     }
     else if(candidate?.ready&&candidate.readinessVersion!==3){line.textContent='DEV-servern behöver publicera OLYMPIA V3 för att verifiera releasevillkoren.'}
     else if(candidate){candidateBadge(node,lifecycleLabels[candidate.stage]||'Verifieras','wait');line.textContent=candidate.message||'LIVE-kandidat förbereds.';}
     else {const labels={not_started:'Ingen automatisk LIVE-kandidat hittad för denna DEV-merge.',requested:'LIVE-kandidat begärd – verifiering pågår.',needs_review:'LIVE-förberedelsen behöver granskas.',unlocked_issue:'Releaseärende behöver granskas.',unknown:'LIVE-status kunde inte verifieras.',inconsistent:'LIVE-kandidatlåset behöver teknisk granskning.'};line.textContent=labels[result.state]||'LIVE-status okänd.';}
     if(grouped&&Number.isSafeInteger(candidate.releasePr)&&candidate.releasePr>0){
      const group=document.createElement('a');group.className='action';group.href='https://github.com/lindkvistfoto-dot/alea-crusaders/pull/'+candidate.releasePr;
      group.target='_blank';group.rel='noopener noreferrer';group.textContent='Öppna releasepaket #'+candidate.releasePr;node.append(group);
     }
     // Keep the LIVE lane concise; diagnostic text and actions remain available on demand.
     if(node.isConnected && node.children.length>1){
      const summaryText=line.textContent||'LIVE-status';
      const details=document.createElement('details');details.className='candidate-details';
      const summary=document.createElement('summary');summary.textContent='Visa LIVE-detaljer och åtgärder';
      details.append(summary);
      while(node.firstChild)details.append(node.firstChild);
      const compact=document.createElement('p');compact.className=line.className||'muted';compact.textContent=summaryText;
      node.append(compact,details);
     }
    }catch(error){candidateCacheUntil.delete(node);if(node.isConnected){node.textContent='LIVE-status kunde inte hämtas eller verifieras. '+explainConnection(error);candidateBadge(node,'Ej verifierad','wait',false,node.textContent)}if(selected)throw error}
    finally{renderingCandidates.delete(node)}
 };
 await Promise.all(Array.from({length:Math.min(2,targets.length)},async()=>{while(cursor<targets.length){const node=targets[cursor++];await runOne(node)}}));
};
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearRetry();return}if(!verified)verify();else window.olympiaV2CheckCandidateStatuses?.()});
setInterval(()=>{if(!document.hidden&&verified)window.olympiaV2CheckCandidateStatuses?.()},180000);
verify();
})();
