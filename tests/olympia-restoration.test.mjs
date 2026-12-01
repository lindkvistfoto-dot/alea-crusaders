import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readPublication, checkPreview, readPreviewReceipt } from '../supabase/functions/olympia-control/publication.ts';
import { baseDependencyBlocker, verifyInventory, requirementMessage } from '../supabase/functions/olympia-control/requirements.ts';
import { claimDecision, claimed, replacementLabel } from '../supabase/functions/olympia-control/journal.ts';
import '../supabase/functions/_shared/olympia-ci.js';

import { candidateReports, deliveredFiles, publicationReceipt, withdrawnJournal, withdrawnCandidate } from '../supabase/functions/olympia-control/reconciliation.ts';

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
    if (u.origin===url && u.pathname==='/') return new Response(null,{headers:{'Content-Security-Policy':"connect-src 'self'; form-action 'self'"}});
    if (u.origin===url) return Response.json({environment:'preview', branch:'candidate',source_sha:test.preview,deployment_url:url});
    if (u.host==='development.alea-crusaders.pages.dev') return Response.json({environment:'development',branch:'development',source_sha:dev});
    if (u.pathname==='/alea-crusaders/deployment-manifest.json') return Response.json({environment:'main',source_sha:test.published});
    throw Error('Unexpected test network route');
  }));
  const pr = () => ({number:45,state:'open',labels:test.labels||[],draft:test.draft,user:{login:'olympia[bot]'},head:{sha:head},
    base:{ref:'main',sha:base},mergeable:test.mergeable,mergeable_state:'clean',changed_files:1,body:'Zeus decision journal: #42'});
  const item = {id:'PR-40',features:[migration]};
  const decision = {decision:'final_approval',candidateIssue:42,releasePrSha:head,candidateTreeSha:tree,testedDevSha:dev};
  const gh = async (_token, path, init={}) => {
    if (path.endsWith('/issues/42')) return {state:'open', user:{login:'olympia[bot]'},body:'- Ärende-ID: PR-40\n- Beslut: PANDORAS ASK\n- Testad DEV-commit (full SHA): '+dev};
    if (path.endsWith('/pulls/48')) return {number:48, state:'open',base:{ref:test.replacementBase || 'main'}};
    if (path.endsWith('/actions/runs/1001')) return {path:'.github/workflows/olympia-release-candidate.yml',head_branch:'olympia/release-requests/decision-42',...test.build};
    if (path.includes('/issues/42/comments') && test.build) return [{user:{login:'github-actions[bot]'},body:['## OLYMPIA release candidate','- Verified DEV SHA: '+dev,'- Status: BUILDING','- Workflow run ID: 1001'].join('\n')}];
    if (path.includes('/issues/42/comments')) return [...(test.receipts || []), {user:{login:'github-actions[bot]'},body:['## OLYMPIA release candidate','- Verified DEV SHA: '+dev,'- Status: READY_FOR_ZEUS_FINAL_APPROVAL','- LIVE rollback baseline: '+base,'- Candidate tree SHA: '+tree,'- Release head SHA: '+head,'- Release PR: #45 · https://github.com/test/pull/45'].join('\n')}];
    if (path.endsWith('/commits/main')) return {sha:test.baseline};
    if (path.endsWith('/git/ref/heads/development')) return {object:{sha:dev}};
    if (path.endsWith('/pulls/45')) return pr();
    if (path.endsWith('/commits/'+head)) return {commit:{tree:{sha:test.prTree}}};
    if (path.includes('/pulls/45/files')) return [{filename:migration,status:'added'}];
    if (path.includes('/check-runs?')) return test.checks;
    if (path.endsWith('/status')) return statuses;
    if (path.includes('/git/trees/')) return {truncated:false,tree:[{type:'blob',mode:'100644',path:migration,sha:'1'.repeat(40)}]};
    if (path.includes('/git/blobs/')) return {encoding:'base64',content:Buffer.from(sql).toString('base64')};
    if (path.includes('/rules/branches/main')) return test.noStrict ? [] : [{type:'required_status_checks',parameters:{strict_required_status_checks_policy:true,required_status_checks:[{context:'check'}]}}];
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
  const deps = { currentIntegrated: {sources: []}, integrated: {sources: []}, decisionJournal: async()=>[], withdrawnJournal, withdrawnCandidate, candidateReports, deliveredFiles, publicationReceipt, baseDependencyBlocker, gh, replacementLabel, ghReadWithRetry:gh, githubToken:async()=> 'test-only', appBotLogin:async()=> 'olympia[bot]',
    readPreviewReceipt, assessCi:globalThis.olympiaCiValidation.assess, verifyInventory, readPublication, claimDecision, claimed, requirementMessage,
    verifiedCandidatePreview:async(_token,sha)=>checkPreview(url,sha), isTransientCandidateReadError:()=>false,
    item, user:{id:'zeus-test',email:'zeus@example.invalid'}, token:'test-only', OWNER:'test',REPO:'test',
    title:()=> 'test', issueBody:()=> 'test', json:x=>x, fail:(message,status)=>({ok:false,message,status}) };
  const code = section('async function pullFiles','async function workItem')+section('async function verifyPublishedManifest','async function liveMergePublicationStatus')+
    section('function checkLiveBaseDependencies','async function verifiedCandidatePreview')+
    section('const treeCache =','function title(');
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
  it('allows exact-SHA preview review while a missing main rule blocks release',async()=>{
    const t=scenario();t.noStrict=true;
    const receipt={user:{login:'github-actions[bot]'},body:['## OLYMPIA verified preview','- Release PR: #45','- Release head SHA: '+head,'- Preview: '+url].join('\n')};
    t.receipts=[receipt];
    expect(await t.status()).toMatchObject({ready:false,reasonCode:'LIVE_BASE_PROTECTION_UNVERIFIED',previewUrl:url+'/'});
    expect((await t.run()).ok).toBe(false);expect(t.events).toEqual([]);
    t.preview=dev;expect((await t.status()).previewUrl).toBeNull();
    t.preview=head;receipt.user.login='someone';expect((await t.status()).previewUrl).toBeNull();
    receipt.user.login='github-actions[bot]';receipt.body=receipt.body.replace('#45','#46');
    expect((await t.status()).previewUrl).toBeNull();
  });
  it('rechecks a corrected candidate and issues exactly one merge',async()=>{
    const t=scenario();t.preview=base;expect((await t.status()).ready).toBe(false);
    t.preview=head;expect((await t.status()).readinessVersion).toBe(3);expect((await t.run()).ok).toBe(true);expect(t.merges).toBe(1);
  });
  it('preserves the journal and locks a superseded or inconsistent release',async()=>{
    const t=scenario();t.labels=[{name:'olympia:replaced-by-48'}];
    expect(await t.status()).toMatchObject({stage:'superseded',replacementPr:48,ready:false});
    expect((await t.run()).ok).toBe(false);
    t.replacementBase='development';
    expect(await t.status()).toMatchObject({stage:'blocked',ready:false});expect(t.merges).toBe(0);
  });
  it('reads the status of the actual build and recognises an interrupted build',async()=>{
    const t=scenario();t.build={status:'in_progress'};
    expect(await t.status()).toMatchObject({stage:'building',ready:false});
    t.build={status:'completed',conclusion:'cancelled'};
    expect(await t.status()).toMatchObject({stage:'cancelled',ready:false});
    t.build.conclusion='failure';
    expect(await t.status()).toMatchObject({stage:'failed',ready:false});
    expect((await t.run()).ok).toBe(false);
  });
  it('allows review while CI runs, then permits approval when CI succeeds',async()=>{
    const t=scenario();t.checks.check_runs[0].status='in_progress';
    expect(await t.status()).toMatchObject({stage:'ready_for_review',ready:false});
    expect((await t.run()).ok).toBe(false);
    t.checks.check_runs[0].status='completed';
    expect(await t.status()).toMatchObject({stage:'ready_for_approval',ready:true});
  });
  it('rejects aliases and unexpected preview branches before approval',async()=>{
    scenario();expect(await checkPreview('https://development.alea-crusaders.pages.dev',head)).toBe(null);
    expect(await checkPreview(url,head,'other')).toBe(null);
  });
  it('reports all missing object-library code and migrations before building #972',async()=>{
    const item={id:'PR-972',features:['features/map/object-categories.js']};
    const readBase=vi.fn(async()=>({truncated:false,tree:[]}));
    const blocked=await baseDependencyBlocker(item,readBase);
    expect(blocked).toMatchObject({ready:false,blocked:true,reasonCode:'LIVE_BASE_DEPENDENCIES_MISSING'});
    expect(blocked.message).toContain('object-library.js');
    expect(blocked.message).toContain('object_library_collections.sql');
    const files=['features/map/object-library.js','supabase/migrations/20261117070000_arcane_object_library.sql',
      'supabase/migrations/20261123233629_object_library_collections.sql'];
    const complete={truncated:false,tree:files.map(path=>({path,type:'blob',mode:'100644'}))};
    expect(await baseDependencyBlocker(item,async()=>complete)).toBeNull();
    await expect(baseDependencyBlocker(item,async()=>({...complete,truncated:true}))).rejects.toThrow('UNVERIFIED');
    expect(await baseDependencyBlocker({...item,features:files},readBase)).toBeNull();
    expect(await baseDependencyBlocker({...item,id:'PR-799'},readBase)).toBeNull();
    expect(readBase).toHaveBeenCalledTimes(1);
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

describe('DEV decision, publication and candidate preparation',()=>{
  const body=section('if (data.action === "approve_and_merge_dev")','if (data.action === "prepare_merged_dev_candidate")');
  const payload = {action:'approve_and_merge_dev',pullRequestNumber:40,pullRequestHeadSha:head};
  function setup({published=true, auth=true, preview=true, grant=true, timeout=false, expectedBase=undefined, observedBases=[base]}={}) {
    const events=[];
    const data={...payload,expectedDevelopmentSha:expectedBase};
    let baseReads=0;
    const sha='f'.repeat(40);
    const pr={number:40,head:{sha:head,ref:'test'},base:{sha:base,ref:'development'},state:'open',draft:false,mergeable:true,mergeable_state:'clean'};
    const gh=async (_token,path,init={})=>{
      if(path.includes('/check-runs?'))return checked();
      if(path.endsWith('/status'))return statuses;
      if(path.endsWith('/pulls/40/merge')){
        expect(JSON.parse(init.body).sha).toBe(head);events.push('merge');
        if(timeout) throw Error('GITHUB_REQUEST_FAILED_NETWORK');
        return {merged:true,sha};
      }
      if(path.endsWith('/pulls/40'))return {...pr,merged:timeout,merge_commit_sha:sha};
      throw Error('Unexpected DEV route');
    };
    const deps={
      data, OWNER:'test',REPO:'test',user:{id:'test',email:'zeus@example.invalid'},
      gh,ghReadWithRetry:gh,githubToken:async()=>{if(!auth||!grant)throw Error('GITHUB_APP_TOKEN_FAILED_422');return 'test';},
      developmentHead:async()=>observedBases[Math.min(baseReads++,observedBases.length-1)],
      currentDevPullRequest:()=>pr,cloudflareCheckUrl:()=>url,checkPreview:async()=>preview?url:null,
      assessCi:globalThis.olympiaCiValidation.assess,claimDecision:async()=>{events.push('decision')},
      recordDevAcceptance:async(_token,_pr,_user,tested,original)=>{expect(tested).toBe(sha);expect(original).toBe(head);events.push('accepted');return{testedDevSha:tested}},
      verifyPublishedManifest:async(_environment,merged)=>{expect(merged).toBe(sha);if(!published)throw Error('DEPLOYMENT_MANIFEST_UNVERIFIED');events.push('published')},
      autoPrepareLiveCandidate:async()=>{events.push('request');return {state:'requested'}},
      fail:(message,status)=>({ok:false,message,status}),json:value=>value,
    };
    const run = new Function(...Object.keys(deps),'return ('+stripTypeScriptTypes('async function invoke(){'+body+'}',{mode:'transform'})+')()');
    return {events,run:()=>run(...Object.values(deps))};
  }
  it('ties the PR preview, DEV merge, acceptance and next request to the observed commits',async()=>{
    const h=setup();expect((await h.run()).ok).toBe(true);expect(h.events).toEqual(['decision','merge','accepted','published','request']);
  });
  it.each([
    {expectedBase:'c'.repeat(40)},
    {expectedBase:'invalid'},
    {observedBases:[base,'c'.repeat(40)]},
  ])('blocks a changed or invalid DEV base before journaling or merging',async(options)=>{
    const h=setup(options);expect((await h.run()).ok).toBe(false);expect(h.events).toEqual([]);
  });
  it('accepts a confirmed unchanged base from the review',async()=>{
    const h=setup({expectedBase:base});expect((await h.run()).ok).toBe(true);expect(h.events[0]).toBe('decision');
  });
  it('recovers a confirmed merge after a timeout without a second merge',async()=>{
    const h=setup({timeout:true});expect((await h.run()).ok).toBe(true);expect(h.events.filter(s=>s==='merge')).toHaveLength(1);
  });
  it('keeps a recorded merge pending when DEV publication has not finished',async()=>{
    const h=setup({published:false});expect((await h.run()).liveCandidate.state).toBe('awaiting_publication');expect(h.events).not.toContain('request');
  });
  it.each([{grant:false},{preview:false}])('refuses an incomplete DEV approval without a write',async(options)=>{
    const h=setup(options);expect((await h.run()).ok).toBe(false);expect(h.events).toEqual([]);
  });
});

describe('isolated DEV session boundary',()=>{
  const prefix=section('async function handleRequest','    if (data.action === "system_alert_list"');
  const js=stripTypeScriptTypes(prefix+' return fail("unexpected action",400); } catch {return fail("error",500)} }',{mode:'transform'});
  const authenticate=new Function('Deno','createClient','isAllowedOrigin','json','fail','PR_PREVIEW_ORIGIN',js+';return handleRequest');
  const origin='https://development.alea-crusaders.pages.dev';
  async function session({project='wkiuyklzzroavclnsxna',email='zeus@example.invalid',confirmed=true,bearer='fixture',host=origin,authStatus=null}={}) {
    const env={SUPABASE_URL:'https://'+project+'.supabase.co',SUPABASE_ANON_KEY:'fixture',OLYMPIA_ZEUS_EMAIL:'zeus@example.invalid'};
    const body=(payload,status=200)=>({payload,status});
    const runner=authenticate({env:{get:k=>env[k]}},()=>({auth:{getUser:async()=>{if(authStatus==='timeout')throw Error('timeout');return {data:{user:{email,email_confirmed_at:confirmed?'today':null}},error:authStatus?(typeof authStatus==='object'?authStatus:{status:authStatus}):null}}}}),value=>value===origin,body,(message,status)=>body({message},status),/^https:\/\/[0-9a-f]{8}\./);
    return runner(new Request(origin,{method:'POST',headers:{Origin:host,Authorization:bearer?'Bearer '+bearer:''},body:JSON.stringify({action:'session_check'})}));
  }
  it.each([[504,503],[429,503],['timeout',503],[{status:400,code:'bad_jwt'},401],[401,401],[403,401]])('classifies Auth failure %s before checking the account',async(authStatus,expected)=>{
    expect((await session({authStatus})).status).toBe(expected);
  });
  it('accepts only a confirmed allowed account in the DEV project',async()=>{
    expect((await session()).status).toBe(200);
    for(const invalid of [{confirmed:false},{email:'other@example.invalid'},{project:'wbmosmkirsitkonejzpg'},{bearer:''},{host:'https://example.invalid'}])
      expect((await session(invalid)).status).toBeGreaterThanOrEqual(400);
  });
});
