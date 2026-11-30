import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { expect, it } from 'vitest';

const edge = readFileSync(new URL('../supabase/functions/olympia-control/index.ts', import.meta.url), 'utf8');
function extract(name, end, deps, suffix = '') {
  const source = edge.slice(edge.indexOf('async function ' + name + '('), edge.indexOf(end, edge.indexOf('async function ' + name + '(')));
  return new Function(...Object.keys(deps), stripTypeScriptTypes(source + suffix, {mode: 'transform'}) + ';return ' + name)(...Object.values(deps));
}
const dev = 'a'.repeat(40), parent = 'b'.repeat(40), tree = 'c'.repeat(40), other = 'd'.repeat(40);
const missing = () => { throw Error('GITHUB_REQUEST_FAILED_404'); };

it('derives the automatic lane from the complete file scope and the first-parent tree', async () => {
  const gh = async (_, path) => path.endsWith(dev) ? {sha: dev, tree: {sha: tree}, parents: [{sha: parent}]} : {sha: parent, tree: {sha: other}};
  const scope = (api = gh) => extract('automaticReleaseScope', '// SAFE EVOLUTION', {gh: api, OWNER: 'o', REPO: 'r'});
  const check = paths => scope()('', {dev_sha: dev, scopePaths: paths});
  expect((await check(['ops/kandra/reset.sql', 'tests/kandra-reset.test.mjs'])).state).toBe('dev_only');
  expect(await check(['olympia-v2/dev-approval.js', 'features/map/editor.js'])).toBe(null);
  expect(await check(['tests/olympia-live.test.mjs'])).toBe(null);
  expect(await check(['supabase/migrations/20261130000000_runtime.sql'])).toBe(null);
  const same = async (...args) => ({...await gh(...args), tree: {sha: tree}});
  expect((await scope(same)('', {dev_sha: dev, scopePaths: ['features/map/editor.js']})).state).toBe('empty_merge');
  await expect(scope(missing)('', {dev_sha: dev, scopePaths: ['features/map/editor.js']})).rejects.toThrow('404');
});

it('creates the first visible branch at the commit containing the order and survives a lost acknowledgement', async () => {
  let visible, rendered, published = 0;
  const gh = async (_, path, init) => {
    if (path.endsWith('heads/development')) return {object: {sha: dev}};
    if (path.includes('/git/ref/heads/')) return visible ? {object: {sha: visible}} : missing();
    if (path.includes('/contents/.github/')) return {sha: tree};
    if (path.includes('/contents/olympia/')) {
      if (!visible) return missing();
      return {content: btoa(rendered)};
    }
    if (path.endsWith('/git/commits/' + dev)) return {tree: {sha: tree}};
    const body = JSON.parse(init.body);
    if (path.endsWith('/git/trees')) { rendered = body.tree[0].content; return {sha: other}; }
    if (path.endsWith('/git/commits')) { expect(body.parents).toEqual([dev]); return {sha: parent}; }
    if (path.endsWith('/git/refs')) {
      expect(JSON.parse(rendered).issueNumber).toBe(1012);
      expect(body.sha).toBe(parent);
      visible = parent; published++; throw Error('lost response');
    }
    throw Error(path);
  };
  const start = extract('startCandidateRequest', 'function issueBody(', {gh, OWNER: 'o', REPO: 'r'});
  const args = ['', 1012, {id: 'PR-971', pr_number: 971}, {decision: 'pandoras_ask', testedDevSha: dev}];
  expect(await start(...args)).toBe('olympia/release-requests/decision-1012');
  await start(...args);
  expect(published).toBe(1);
});

it('only treats a confirmed missing order on a verified journal as recoverable', async () => {
  const issue = {state: 'open', user: {login: 'bridge'}, body: [
    '- Ärende-ID: PR-971', '- Beslut: PANDORAS ASK', '- Testad DEV-commit (full SHA): ' + dev,
  ].join('\n')};
  const item = {id: 'PR-971', pr_number: 971};
  const manifest = {schema: 'olympia-release-request/v1', issueNumber: 1012, itemId: item.id, prNumber: 971, testedDevSha: dev, decision: 'pandoras_ask'};
  const run = async read => {
    const gh = (_, path) => path.endsWith('/issues/1012') ? issue :
      path.includes('/git/ref/heads/') ? {object: {sha: parent}} : read(path);
    const inspect = extract('inspectCandidate', '  const body = String(report.body', {
      gh, OWNER: 'o', REPO: 'r', appBotLogin: () => 'bridge', withdrawnJournal: () => false,
      candidateComments: () => [], candidateReports: () => [],
    }, '}');
    return inspect('', item, 1012, dev);
  };
  expect((await run(missing)).reasonCode).toBe('CANDIDATE_REQUEST_INCOMPLETE');
  await expect(run(() => { throw Error('GITHUB_REQUEST_FAILED_403'); })).rejects.toThrow('403');
  const file = value => ({encoding: 'base64', content: btoa(JSON.stringify(value))});
  await expect(run(() => file({...manifest, testedDevSha: parent}))).rejects.toThrow('MISMATCH');
  expect((await run(path => {expect(path.endsWith('?ref=' + parent)).toBe(true);return file(manifest);})).stage).toBe('preparing');
});

it('only links a release group for an exact committed journal, and verifies the deployed receipt after a merge', async () => {
  const issue = {number: 1012, labels:[{name:'olympia:replaced-by-1027'}]};
  const pr = {state:'open',base:{repo:{full_name:'o/r'},ref:'main'},head:{repo:{full_name:'o/r'},ref:'convergence/group',sha:dev},merged:false,merge_commit_sha:parent};
  const entry = {issue:1012,sourcePr:971,testedDevSha:dev};
  let deployed = false, receiptSha = other;
  const gh = (_, path) => {
    if (path.endsWith('/pulls/1027')) return pr;
    expect(path).toContain('/contents/olympia/release-groups/pr-1027.json?ref=');
    return {encoding:'base64',sha: path.endsWith(tree) ? receiptSha : other,size:200,
      content:btoa(JSON.stringify({schema:'olympia-release-group/v1',releasePr:1027,journals:[entry]}))};
  };
  const group = extract('groupedRelease','async function replacementStatus(', {gh, OWNER:'o', REPO:'r',
    liveMergePublicationStatus:()=>({published:deployed,publishedSha:tree})});
  expect(await group('',issue,971,parent)).toBe(null);
  expect((await group('',issue,971,dev)).stage).toBe('group_review');
  expect(await group('',{...issue,labels:[]},971,dev)).toBe(null);
  pr.head.repo.full_name='foreign/r';
  expect(await group('',issue,971,dev)).toBe(null);
  pr.head.repo.full_name='o/r';pr.state='closed';pr.merged=true;
  expect((await group('',issue,971,dev)).stage).toBe('group_pending');
  deployed=true;
  expect((await group('',issue,971,dev)).stage).toBe('group_published');
  receiptSha=dev;
  expect(await group('',issue,971,dev)).toBe(null);
});
