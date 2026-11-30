import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect, it} from 'vitest';

const window={};
const file=path=>readFileSync(new URL('../olympia-v2/'+path,import.meta.url),'utf8');
runInNewContext(file('card-state.js'),{window});
const {candidateState,mergedState,developmentState,recordedPublication}=window.olympiaCardState;
const receipt=JSON.parse(file('release-receipts.json'));
const sha='a'.repeat(40);
const decision={issue:{number:42},testedDevSha:sha};
const publish={remaining:[],ready:false,published:true,releasePr:43,liveMergeSha:sha,publishedSha:sha};
const ready={ready:true,readinessVersion:3,releasePr:43,releaseUrl:'https://github.com/o/r/pull/43',
  previewUrl:'https://1234abcd.alea-crusaders.pages.dev/',candidateTreeSha:sha,releasePrSha:sha};
it.each([
  ['new draft',{pr:{draft:true},state:'unknown'},'', ''],
  ['waiting for DEV CI',{pr:{},state:'pending'},'current',''],
  ['waiting for DEV approval',{pr:{},state:'success',ready:true},'done','current'],
])('%s',(_,e,test,dev)=>expect(developmentState(e)).toMatchObject({testStep:test,devStep:dev}));
it.each([
  ['approved DEV',{state:'not_started'},'','',false,'prepare'],
  ['LIVE verification',{candidate:{stage:'verifying'}},'current','',false,null],
  ['LIVE approval',{...decision,candidate:ready},'done','current',false,'approve'],
  ['failed LIVE',{candidate:{stage:'failed',blocked:true}},'blocked','',false,null],
  ['recovered LIVE',{...decision,candidate:{...ready,priorFailure:'old failure'}},'done','current',false,'approve'],
  ['individual publication',{candidate:publish},'done','done',true,null],
  ['old baseline',{candidate:{stage:'stale',blocked:true,historicalFailure:true}},'current','',false,null],
  ['replacement',{candidate:{stage:'superseded',blocked:true}},'current','',false,null],
  ['unavailable provider',{},'current','',false,null],
  ['incomplete publication receipt',{candidate:{...publish,publishedSha:null}},'current','',false,null],
])('%s',(_,result,test,live,history,action)=>{
  expect(candidateState(result)).toMatchObject({test,live,history,action});
  expect(candidateState(result,true).action).toBe(null);
});
it.each(['Verifiera migration 20261129105521','Verifiera HERMES-bildens SHA-256','Verifiera funktionellt prov'])(
  'shows the outstanding requirement %s',requirement=>{
    const model=candidateState({state:'grouped',candidate:{stage:'publication_incomplete',remaining:[requirement]}});
    expect(model).toMatchObject({grouped:true,history:false,detail:requirement,action:null,pendingRequirements:true});
    expect(model.live).not.toBe('done');
  });
const source=receipt.sources[0];
const grouped={state:'grouped',issue:{number:source.journal},testedDevSha:source.tested,
  candidate:{stage:'group_published',releasePr:receipt.releasePr}};
const main={sha:receipt.published,publishedSha:receipt.published,verified:true};
it('puts #926 in history with a deployed #1027 receipt and no new decision',()=>{
  const result=recordedPublication(grouped,926,source.source,receipt,main);
  expect(candidateState(result)).toMatchObject({label:'Publicerad i LIVE',history:true,grouped:true,test:'done',live:'done',action:null});
  expect(candidateState(result).detail).toContain('#1027');
});
it('rejects unknown publication, source, release, journal or tested version',()=>{
  const run=(r=grouped,n=926,s=source.source,m=main)=>candidateState(recordedPublication(r,n,s,receipt,m));
  for(const model of [run(grouped,925),run(grouped,926,sha),run({...grouped,issue:{number:99}}),
    run({...grouped,testedDevSha:sha}),run({...grouped,candidate:{...grouped.candidate,releasePr:999}}),
    run(grouped,926,source.source,{...main,verified:false})])expect(model.history).toBe(false);
});
it.each(['previewUrl','releasePrSha','candidateTreeSha','releaseUrl','releasePr'])('locks approval without %s',key=>{
  expect(candidateState({...decision,candidate:{...ready,[key]:null}}).action).toBe(null);
});

it('parses the complete inline card renderer',()=>{
  const scripts=[...file('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)];
  expect(scripts.length).toBeGreaterThan(0);
  for(const [,script] of scripts)expect(()=>new Function(script)).not.toThrow();
});

it('requires both original DEV CI and actual DEV publication to finish all five milestones',()=>{
  const terminal={candidate:publish,devEvidence:{ci:'success',deployed:true}};
  expect(mergedState(terminal,false)).toMatchObject({devTest:'done',dev:'done',test:'done',live:'done',history:true});
  for(const devEvidence of [undefined,{ci:'unknown',deployed:true},{ci:'success',deployed:false}]){
    expect(mergedState({...terminal,devEvidence},false)).toMatchObject({history:false,live:'done',action:null});
  }
});
