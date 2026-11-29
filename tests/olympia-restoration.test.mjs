import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readPublication, checkPreview } from '../supabase/functions/olympia-control/publication.ts';
import { verifyInventory, requirementMessage } from '../supabase/functions/olympia-control/requirements.ts';
import { claimDecision, claimed } from '../supabase/functions/olympia-control/journal.ts';
import '../supabase/functions/_shared/olympia-ci.js';

const src = readFileSync(new URL('../supabase/functions/olympia-control/index.ts', import.meta.url), 'utf8');
const section = (from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
const dev = 'd'.repeat(40), base = 'b'.repeat(40), head = 'a'.repeat(40), tree = 'c'.repeat(40);
const url = 'https://abc01234.alea-crusaders.pages.dev';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const ciRuns = ['guard', 'check', 'preview', 'Cloudflare Pages'].map(name => ({
  name, status: 'completed', conclusion: 'success', head_sha: head, app: {id: name==='Cloudflare Pages'?85455:15368}
}));
const checked = () => ({check_runs: structuredClone(ciRuns), total_count: 4});
const statuses = {statuses: [], sha: head, state: 'pending'};
const sql = new TextEncoder().encode('select 1;');
const migration = 'supabase/migrations/20261128000000_trial.sql';
function scenario() {
  const test = { baseline: base, published: base, preview: head, prTree: tree, draft: false, mergeable: true,
    checks: checked(), migrationHash: sha256(sql), assets: [], merges: 0, journals: new Map(), events: [] };
  vi.stubGlobal('Deno', {env: {get: () => 'test-only'}});
  vi.stubGlobal('fetch', vi.fn(async (input) => {
    const u = new URL(input);
    if (u.host==='api.supabase.com') return Response.json([{version:'20261128000000',sha256:test.migrationHash}]);
    if (u.origin===url) return Response.json({environment:'preview', branch:'candidate',source_sha:test.preview,deployment_url:url});
    if (u.host==='development.alea-crusaders.pages.dev') return Response.json({environment:'development',branch:'development',source_sha:dev});
    if (u.pathname==='/alea-crusaders/deployment-manifest.json') return Response.json({environment:'main',source_sha:test.published});
    throw Error('Unexpected test network route');
  }));
  const pr = () => ({number:45,state:'open',draft:test.draft,user:{login:'olympia[bot]'},head:{sha:head},
    base:{ref:'main',sha:base},mergeable:test.mergeable,mergeable_state:'clean',changed_files:1,body:'Zeus decision journal: #42'});
  const item = {id:'PR-40',features:[migration]};
  const decision = {decision:'final_approval',candidateIssue:42,releasePrSha:head,candidateTreeSha:tree,testedDevSha:dev};
  const gh = async (_token, path, init={}) => {
    if (path.endsWith('/issues/42')) return {state:'open', user:{login:'olympia[bot]'},body:'- Ärende-ID: PR-40\n- Beslut: PANDORAS ASK\n- Testad DEV-commit (full SHA): '+dev};
    if (path.includes('/issues/42/comments')) return [{user:{login:'github-actions[bot]'},body:['## OLYMPIA release candidate','- Verified DEV SHA: '+dev,'- Status: READY_FOR_ZEUS_FINAL_APPROVAL','- LIVE rollback baseline: '+base,'- Candidate tree SHA: '+tree,'- Release head SHA: '+head,'- Release PR: #45 · https://github.com/test/pull/45'].join('\n')}];
    if (path.endsWith('/commits/main')) return {sha:test.baseline};
    if (path.endsWith('/git/ref/heads/development')) return {object:{sha:dev}};
    if (path.endsWith('/pulls/45')) return pr();
    if (path.endsWith('/commits/'+head)) return {commit:{tree:{sha:test.prTree}}};
    if (path.includes('/pulls/45/files')) return [{filename:migration,status:'added'}];
    if (path.includes('/check-runs?')) return test.checks;
    if (path.endsWith('/status')) return statuses;
    if (path.includes('/git/trees/')) return {truncated:false,tree:[{type:'blob',mode:'100644',path:migration,sha:'1'.repeat(40)}]};
    if (path.includes('/git/blobs/')) return {encoding:'base64',content:Buffer.from(sql).toString('base64')};
    if (path.includes('/rules/branches/main')) return [{type:'required_status_checks',parameters:{strict_required_status_checks_policy:true,required_status_checks:[{context:'check'}]}}];
    if (path.endsWith('/git/tags')) { test.events.push('decision'); return {sha:'2'.repeat(40)}; }
    if (path.endsWith('/git/refs')) {
      const ref=JSON.parse(init.body).ref;
      if(test.journals.has(ref))throw Error('GITHUB_REQUEST_FAILED_422');
      test.journals.set(ref,true); return {};
    }
    if(path.includes('/git/ref/tags/')){
      if(test.journals.has('refs/tags/'+path.split('/git/ref/tags/')[1]))return {};
      throw Error('GITHUB_REQUEST_FAILED_404');
    }
    if (path.endsWith('/issues') && init.method==='POST') return {number:46};
    if (path.endsWith('/issues/46') && init.method==='PATCH') return {};
    if (path.endsWith('/pulls/45/merge')) {test.merges++; test.events.push('merge'); return {merged:true,sha:'e'.repeat(40)};}
    throw Error('Missing GitHub fixture '+path);
  };
  const deps = { gh, ghReadWithRetry:gh, githubToken:async()=> 'test-only', appBotLogin:async()=> 'olympia[bot]',
    assessCi:globalThis.olympiaCiValidation.assess, verifyInventory, readPublication, claimDecision, claimed, requirementMessage,
    verifiedCandidatePreview:async(_token,sha)=>checkPreview(url,sha), isTransientCandidateReadError:()=>false,
    item, user:{id:'zeus-test',email:'zeus@example.invalid'}, token:'test-only', OWNER:'test',REPO:'test',
    title:()=> 'test', issueBody:()=> 'test', json:x=>x, fail:(message,status)=>({ok:false,message,status}) };
  const code = section('async function verifyPublishedManifest','async function liveMergePublicationStatus')+
    section('async function verifyRequirements','async function verifiedCandidatePreview')+
    section('async function inspectCandidate','function title(');
  const operation = section('if (data.decision === "final_approval") {','if (data.decision === "pandoras_ask" || data.decision === "release_package")');
  const compile = new Function(...Object.keys(deps),'return ('+stripTypeScriptTypes('function suite(){'+code+'\nreturn {status:()=>inspectCandidate(token,item,42,"'+dev+'"),run:async(data)=>{'+operation+'}}}',{mode:'transform'})+')()');
  const engine=compile(...Object.values(deps));
  return Object.assign(test,{status:engine.status,run:()=>engine.run(decision)});
}
afterEach(()=>vi.unstubAllGlobals());
describe('isolated release cycles using the decision bridge',()=>{
  it('approves the exact tested release once and waits for publication',async()=>{
    const t=scenario(); expect((await t.status()).ready).toBe(true);
    expect((await t.run()).ok).toBe(true);expect(t.events).toEqual(['decision','merge']);
    expect((await t.run()).ok).toBe(false);expect(t.merges).toBe(1);
    expect((await readPublication('main')).source_sha).toBe(base);
  });
  it.each([
    ['stale preview',t=>{t.preview=dev}],['wrong tested tree',t=>{t.prTree=dev}],
    ['red CI',t=>{t.checks.check_runs[0].conclusion='failure'}],['missing CI',t=>{t.checks.check_runs=[]}],
    ['skipped required check',t=>{t.checks.check_runs[1].conclusion='skipped'}],
    ['unknown CI publisher',t=>{t.checks.check_runs[1].app={id:123}}],
    ['stale LIVE base',t=>{t.baseline=head}],['unpublished base',t=>{t.published=head}],
    ['merge conflict',t=>{t.mergeable=false}],['draft',t=>{t.draft=true}],
    ['missing migration',t=>{t.migrationHash=null}],['wrong SQL bytes',t=>{t.migrationHash='0'.repeat(64)}]
  ])('blocks %s both on the card and at the mutation',async(_name,change)=>{
    const t=scenario();change(t);expect((await t.status()).ready).toBe(false);expect((await t.run()).ok).toBe(false);expect(t.events).toEqual([]);
  });
  it('rechecks a corrected candidate and issues exactly one merge',async()=>{
    const t=scenario();t.preview=base;expect((await t.status()).ready).toBe(false);
    t.preview=head;expect((await t.status()).readinessVersion).toBe(3);expect((await t.run()).ok).toBe(true);expect(t.merges).toBe(1);
  });
  it('rejects aliases and unexpected preview branches before approval',async()=>{
    scenario();expect(await checkPreview('https://development.alea-crusaders.pages.dev',head)).toBe(null);
    expect(await checkPreview(url,head,'other')).toBe(null);
  });
  it('reports the missing foundation in the Kartakademin fix',async()=>{
    await expect(verifyInventory({id:'PR-940',tree:[],changes:[],images:[]})).rejects.toThrow('polygon-studio.js');
  });
  it('verifies CORE registration, alpha and actual WebP bytes',async()=>{
    const original=new Uint8Array([82,73,70,70]);const sha=sha256(original);
    const asset={asset_key:'trial',webp_sha256:sha,alpha:true};
    const args={id:'PR-1',tree:[],changes:[],images:[],registered:{assets:[asset]}};
    vi.stubGlobal('Deno',{env:{get:()=> 'test-only'}});
    let present=true;
    vi.stubGlobal('fetch',vi.fn(async input=>input.includes('/database/query/read-only')?Response.json(present?[{asset_path:'hermes/system-asset/trial/'+sha+'.webp',app_sha256:sha,alpha_preserved:true}]:[]):new Response(original)));
    await expect(verifyInventory(args)).resolves.toBeUndefined();present=false;
    await expect(verifyInventory(args)).rejects.toThrow('HERMES');
  });
});
