import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
const source=readFileSync(new URL('../supabase/functions/olympia-control/index.ts',import.meta.url),'utf8');
const html=readFileSync(new URL('../olympia-v2/index.html',import.meta.url),'utf8');
const ui=readFileSync(new URL('../olympia-v2/dev-approval.js',import.meta.url),'utf8');
const start=source.indexOf('if (data.action === "auto_candidate_diagnostics")');
const end=source.indexOf('if (data.action === "pull_request_list")',start);
const edge=source;
const diagnostic=source.slice(start,end);
describe('OLYMPIA candidate status survives preview verification failure',()=>{
 it('keeps the candidate requested and approval locked on verifier errors',()=>{
  expect(diagnostic).toContain('candidate = { ready: false, blocked: false');
  expect(diagnostic).toContain('LIVE-beslut förblir låsta');
  expect(diagnostic).toContain('state: "requested", locked: true, requestPresent: candidate?.reasonCode !== "CANDIDATE_REQUEST_INCOMPLETE"');
 });
 it('keeps a failed Pandoras Ask visible with its reason and workflow run',()=>{
  expect(edge).toContain('await reconcileFailure(token, item, body, issueNumber)');
  expect(diagnostic).not.toContain('const latest = comments.filter');
  expect(edge).toContain('liveCandidateActive: true');
 });
 it('marks a merged candidate published only when its merge is in deployed main',()=>{
  expect(edge).toContain('const publication = await liveMergePublicationStatus(token, String(candidatePr.merge_commit_sha))');
  expect(edge).toContain('const manifest = await readPublication("main")');
  expect(edge).toContain('["ahead", "identical"].includes(String(comparison.status || ""))');
  expect(edge).toContain('liveCandidateActive: true');
  const list = edge.slice(edge.indexOf('if (data.action === "pull_request_list")'), edge.indexOf('if (data.action === "pull_request_candidate_parents")'));
  expect(list).not.toContain('liveMergePublicationStatus');
  expect(list).not.toContain('livePublished');
  expect(diagnostic).toContain('await sourcePublication(token, item, candidate');
  expect(ui).toContain("applyCandidate(node,result)");
 });
 it('does not turn a failed journal or lock check into success',()=>{
  expect(diagnostic).toContain('return fail("Kandidatens lås eller journal kunde inte verifieras. Ingen ändring gjordes.", 502)');
 });
});
