import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
const js=readFileSync(new URL('../olympia-v2/dev-approval.js',import.meta.url),'utf8');
describe('OLYMPIA LIVE review stage fail-closed',()=>{
 it('shows review only after server-verified candidate',()=>{
  expect(js.indexOf('if(model.review)')).toBeLessThan(js.indexOf("heading.textContent='LIVE · Förhandsgranskning'"));
 });
 it('does not fabricate preview URL or allow premature publishing',()=>{
  expect(js).toContain("preview.disabled=true");
  expect(js).not.toContain('decisions.append(control)');
  expect(js).toContain('versionsbunden förhandsvisning saknas ännu');
  expect(js).toContain("model.action==='approve'");
  expect(js).toContain('approve.disabled=!candidateReady');
  expect(js).toContain("decision:'final_approval',itemId:'PR-'+number");
  expect(js).not.toContain("decision:'final_approval',itemId:'PR-524'");
 });
 it('enables LIVE approval and leaves other decisions disabled',()=>{
  expect(js).toContain('Godkänn LIVE');
  for(const name of ['Lägg i releasepaket','Omarbeta','Kasta'])expect(js).not.toContain(name);
 });
});
