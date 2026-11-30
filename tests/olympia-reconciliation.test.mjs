import { describe, it, expect } from 'vitest';
import { collectPages, candidateReports, deliveredFiles, integratedSource, publicationReceipt, withdrawnJournal, withdrawnCandidate } from '../supabase/functions/olympia-control/reconciliation.ts';

const sha='a'.repeat(40), tree='b'.repeat(40), app='olympia[bot]';
function report(id,status,tested=sha,actor='github-actions[bot]') {
  return {id,created_at:'2026-11-29T10:00:00Z',user:{login:actor},body:[
    '## OLYMPIA release candidate','- Status: '+status,'- Verified DEV SHA: '+tested,
    '- Candidate tree SHA: '+tree,'- Release head SHA: '+sha].join('\n')};
}
describe('avstämning mot beständiga bevis',()=>{
  it('finds old decisions and stops safely on incomplete pagination',async()=>{
    expect(await collectPages(async page=>page===1?Array(100).fill(1):[42])).toContain(42);
    await expect(collectPages(async()=>Array(100).fill(1))).rejects.toThrow('INCOMPLETE');
  });
  it('retains trusted history for the exact tested SHA, most recent first',()=>{
    const reports=candidateReports([report(2,'BLOCKED'),report(1,'READY_FOR_REVIEW'),report(3,'READY_FOR_REVIEW','f'.repeat(40)),report(4,'READY_FOR_REVIEW',sha,'other')],sha);
    expect(reports.map(x=>x.id)).toEqual([2,1]);
    const pr={merged:true,merge_commit_sha:sha,head:{sha},base:{ref:'main'},user:{login:app},body:[
      '- Zeus decision journal: #998','- Source DEV PRs: #972','- Approved DEV test version: '+sha].join('\n')};
    expect(publicationReceipt(reports[1].body,972,998,sha,pr,app,tree)).toBe(true);
    for(const [n,j,h] of [[97,998,tree],[972,99,tree],[972,998,sha]])expect(publicationReceipt(reports[1].body,n,j,sha,pr,app,h)).toBe(false);
    expect(publicationReceipt(reports[0].body,972,998,sha,pr,app,tree)).toBe(false);
  });
  it('requires all paths and modes, including both sides of rename and deletion',()=>{
    const files=[{filename:'b',previous_filename:'a',status:'renamed'},{filename:'c',status:'removed'}];
    const source=new Map([['b','100644:'+sha]]);
    expect(deliveredFiles(files,source,source)).toBe(true);
    for(const stale of [new Map(),new Map([...source,['a',sha]]),new Map([...source,['c',sha]]),new Map([['b','100755:'+sha]])])expect(deliveredFiles(files,source,stale)).toBe(false);
    expect(deliveredFiles([],source,source)).toBe(false);
  });
});

import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

it('reuses a recovery after a lost response and concurrent requests',async()=>{
  const s=readFileSync(new URL('../supabase/functions/olympia-control/index.ts',import.meta.url),'utf8');
  const code=stripTypeScriptTypes(s.slice(s.indexOf('async function startCandidateRequest('),s.indexOf('function issueBody(')),{mode:'transform'});
  let seq=0, tip='old', writes=0;
  const dev='d'.repeat(40), run='https://github.com/lindkvistfoto-dot/alea-crusaders/actions/runs/10';
  const item={id:'PR-972',pr_number:972},data={decision:'pandoras_ask',testedDevSha:sha};
  const manifest={issueNumber:998,itemId:item.id,...data,attempt:1};
  const objects=new Map([['old',{request:manifest}]]), branch='olympia/release-requests/decision-998';
  const gh=async(_token,path,init={})=>{
    if(path.endsWith('heads/development'))return {object:{sha:dev}};
    if(path.includes('/git/ref/heads/'))return {object:{sha:tip}};
    if(path.includes('/contents/olympia/')) {
      const ref=decodeURIComponent(path.split('?ref=')[1]);
      return {content:btoa(JSON.stringify(objects.get(ref===branch?tip:ref).request))};
    }
    if(path.includes('/contents/.github/')) return {sha:tree};
    if(path.endsWith('/git/commits/'+dev))return {tree:{sha:tree}};
    const body=JSON.parse(init.body||'{}');
    if(path.endsWith('/git/trees')){const id='tree'+(++seq);objects.set(id,{request:JSON.parse(body.tree[0].content)});return {sha:id}}
    if(path.endsWith('/git/commits')){const id='commit'+(++seq);objects.set(id,{...objects.get(body.tree),parent:body.parents[0]});return {sha:id}}
    if(path.includes('/git/refs/heads/')){
      expect(body.force).toBe(false);
      if(objects.get(body.sha).parent===tip){tip=body.sha;writes++}
      throw Error('ambiguous write');
    }
    throw Error(path);
  };
  const fn=new Function('gh','workflowEvidence','OWNER','REPO',code+';return startCandidateRequest;')(
    gh,async()=>({head_sha:'old',head_branch:branch,path:'.github/workflows/olympia-release-candidate.yml',status:'completed'}),'owner','repo');
  await Promise.all([fn('token',998,item,data,run),fn('token',998,item,data,run)]);
  await fn('token',998,item,data,run);
  expect(writes).toBe(1);expect(objects.get(tip).request.attempt).toBe(2);
});

it('expires a no-delta receipt when either commit, PR or deployed tree changes',()=>{
  const receipt={published:sha,tree,sources:[{pr:731,source:tree}]};
  expect(integratedSource(receipt,sha,tree,731,tree)).toBe(true);
  for(const args of [[tree,tree,731,tree],[sha,sha,731,tree],[sha,tree,732,tree],[sha,tree,731,sha]])
    expect(integratedSource(receipt,...args)).toBe(false);
});

it('keeps the withdrawn #874 order terminal even when an older build report is blocked',async()=>{
  const edge=readFileSync(new URL('../supabase/functions/olympia-control/index.ts',import.meta.url),'utf8');
  const start=edge.indexOf('async function inspectCandidate(');
  const until=edge.indexOf('  const comments = await candidateComments(token, issueNumber);',start);
  const js=stripTypeScriptTypes(edge.slice(start,until)+'throw Error("continued");}',{mode:'transform'});
  const issue={state:'closed',state_reason:'not_planned',user:{login:app},
    body:['- Ärende-ID: PR-871','- Beslut: PANDORAS ASK','- Testad DEV-commit (full SHA): '+sha].join('\n')};
  const inspect=new Function('gh','appBotLogin','OWNER','REPO','withdrawnJournal','withdrawnCandidate',js+';return inspectCandidate;')(
    async()=>issue,async()=>app,'owner','repo',withdrawnJournal,withdrawnCandidate);
  const run=()=>inspect('token',{id:'PR-871'},874,sha);
  expect(await run()).toMatchObject({ready:false,blocked:false,stage:'withdrawn'});
  issue.state='open';
  await expect(run()).rejects.toThrow('continued');
  issue.state='closed';issue.state_reason='completed';
  await expect(run()).rejects.toThrow('continued');
});
