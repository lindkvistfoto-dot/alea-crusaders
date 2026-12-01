/* A card describes the last verified milestone. Only an actionable state has a decision. */
(() => {
  const sha = value => /^[a-f0-9]{40}$/.test(value || '');
  const labels = {
    preparing:'Förbereds', building:'Byggs', verifying:'Verifieras', group_review:'Samlad granskning',
    group_pending:'Inväntar publicering', publishing:'Publiceras', approved:'Beslut registrerat',
    awaiting_publication:'Inväntar publicering', failed:'Misslyckad', blocked:'Blockerad',
    dev_only:'Klart i DEV', empty_merge:'Ingen ny DEV-ändring', withdrawn:'Avslutad',
    stale:'Inaktuell', superseded:'Ersatt kandidat', cancelled:'Avbruten kandidat',
    content_present:'Ingen ny koddifferens'
  };
  function candidateState(result = {}, readOnly = false) {
    const c = result.candidate || {};
    const stage = c.stage;
    const state = {label:labels[stage] || 'LIVE-status ej verifierad', tone:'wait',
      test:'current', live:'', history:false, action:null, detail:c.message || result.message || '',
      grouped:result.state === 'grouped' || String(stage || '').startsWith('group_')};
    if (state.grouped && Number.isSafeInteger(c.releasePr) && c.releasePr > 0) {
      // Older bridges attest package publication with group_published before reporting source receipts.
      state.releasePackage = {number:c.releasePr, stage, published:stage === 'group_published' ||
        (['published','publication_incomplete'].includes(stage) && sha(c.publishedSha) && sha(c.liveMergeSha))};
    }
    if (c.published === true && sha(c.publishedSha) && sha(c.liveMergeSha) && !c.blocked &&
        Array.isArray(c.remaining) && c.remaining.length === 0 && Number.isSafeInteger(c.releasePr) && c.releasePr > 0) {
      return {...state, label:'Publicerad i LIVE', tone:'good', test:'done', live:'done', history:true,
        detail:'Publicerad via #' + c.releasePr + ' · ' + c.publishedSha.slice(0,12)};
    }
    if (stage === 'group_published' || stage === 'publication_incomplete' || c.published === true) {
      return {...state, label:'Publicerat paket · verifiering återstår', pendingRequirements:true, test:'current', live:sha(c.publishedSha)?'current':'',
        detail:c.remaining?.join(' · ') || 'Verifiera källändringen och uppdragets individuella releasekrav.'};
    }
    if (['dev_only','empty_merge','withdrawn'].includes(stage))
      return {...state, tone:'muted', test:'', history:true};
    if (['stale','superseded','cancelled'].includes(stage) || c.historicalFailure)
      return {...state, label:labels[stage] || 'Tidigare kandidat', detail:c.nextAction || c.message};
    if (c.blocked === true) return {...state, detail:[c.message,c.nextAction].filter(Boolean).join(' '), tone:'bad', label:labels[stage] || 'Blockerad',
      test:c.liveMergeSha ? 'done' : 'blocked', live:c.liveMergeSha ? 'blocked' : ''};
    if (c.ready === true && c.readinessVersion === 3 && Number.isSafeInteger(c.releasePr) && c.releasePr > 0 &&
        c.releaseUrl && sha(c.releasePrSha) && sha(c.candidateTreeSha) && sha(result.testedDevSha) &&
        Number.isSafeInteger(result.issue?.number) && result.issue.number > 0 &&
        /^https:\/\/[a-f0-9]{8}\.alea-crusaders\.pages\.dev\/?$/.test(c.previewUrl))
      return {...state, label:'Väntar på LIVE-godkännande', review:true, test:'done', live:'current', action:readOnly ? null : 'approve'};
    if (['group_pending','approved','publishing','awaiting_publication'].includes(stage))
      return {...state, test:'done', live:'current'};
    if (result.state === 'not_started' && !result.issue && !result.locked)
      return {...state, label:'Mergad i DEV', test:'', action:readOnly ? null : 'prepare'};
    if (result.state === 'inconsistent')
      return {...state,label:'Kandidatlåset avviker',tone:'bad',test:'blocked'};
    return state;
  }
  function mergedState(result,readOnly){
    const model=candidateState(result,readOnly);
    const evidence=result.devEvidence;
    const devTest=evidence?.ci==='success'?'done':'current';
    const dev=evidence?.deployed===true?'done':'current';
    if(model.history && model.live==='done' && (devTest!=='done'||dev!=='done')){
      return {...model,history:false,devTest,dev,label:'Publicerad i LIVE · DEV-kvitto återstår',tone:'wait',
        detail:[model.detail,devTest!=='done'?'Verifiera DEV-testet.':'',dev!=='done'?'Verifiera DEV-publiceringen.':''].filter(Boolean).join(' ')};
    }
    return {...model,devTest,dev};
  }
  function livePrState(pr,details,ci){
    const same=details?.pullRequest?.baseRef==='main' && details.pullRequest.headSha===pr.head.sha;
    const conflict=same && (details.pullRequest.mergeable===false || details.pullRequest.mergeableState==='dirty');
    const label=conflict?'Mergekonflikt i LIVE':pr.draft?'Utkast till LIVE-kandidat':
      ci==='failed'?'LIVE-test misslyckades':'LIVE-kandidat · verifiering återstår';
    return {label,tone:conflict||ci==='failed'?'bad':'wait',ready:pr.draft?'current':'done',
      test:ci==='failed'?'blocked':ci==='success'?'done':pr.draft?'':'current',live:conflict?'blocked':''};
  }
  function developmentState({pr, details, state, label, url, fresh, mergeable, eligible, baseVerified, ready, conflict}) {
    let stage=label;
    if(pr.draft)stage='Draft · förhandsgranskning';
    else if(ready)stage='För granskning';
    else if(conflict)stage=state==='success'?'Godkänd CI · mergekonflikt i DEV':'Mergekonflikt i DEV · '+label;
    else if(state==='success'){
     if(!eligible)stage='PR-versionen eller målgrenen har ändrats';
     else if(!fresh)stage='CI-status behöver verifieras igen';
     else if(!mergeable){
      const reason={blocked:'GitHub blockerar merge',behind:'PR-grenen ligger efter development',unstable:'GitHub rapporterar instabil mergestatus'}[details.pullRequest?.mergeableState];
      stage='Godkänd CI · '+(reason||'mergebarhet ej verifierad');
     }
     else if(url&&!baseVerified)stage='DEV-basen behöver verifieras igen';
     else stage='Godkänd CI · preview eller behörighet ej verifierad';
    }
    const notice=pr.draft?'Draft: CI läses först när PR:en är Ready for review.':ready?'Väntar på Zeus DEV-beslut.':conflict?'Lös konflikten mot development och verifiera den nya PR-versionen.':stage;
    const testStep=pr.draft?'':state==='success'?'done':state==='failed'?'blocked':'current';
    return {stage,notice,testStep,devStep:conflict?'blocked':ready?'current':'',
      tone:conflict||state==='failed'?'bad':'wait'};
  }
  // Older DEV bridges attest the group and deployed group manifest but omit source
  // evidence. Only a CI-rehearsed documentation receipt can complete that response.
  function recordedPublication(result, number, source, receipt, main) {
    const c=result.candidate;
    if (result.state!=='grouped' || c?.stage!=='group_published' || !main?.verified ||
        c.remaining?.length || main.sha!==main.publishedSha || main.publishedSha!==receipt?.published ||
        !sha(receipt.merge) || c.releasePr!==receipt.releasePr ||
        !receipt.sources.some(s=>s.pr===number && s.source===source && s.tested===result.testedDevSha &&
          s.journal===result.issue?.number && s.scope==='documentation')) return result;
    return {...result, devEvidence:result.devEvidence || {ci:'success',deployed:true}, candidate:{...c, stage:'published', published:true, publishedSha:main.publishedSha,
      liveMergeSha:receipt.merge, remaining:[]}};
  }
  window.olympiaCardState = {candidateState,mergedState,developmentState,livePrState,recordedPublication};
})();
