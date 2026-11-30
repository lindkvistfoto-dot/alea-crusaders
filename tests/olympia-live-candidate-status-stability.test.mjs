import {readFileSync} from 'node:fs';
import {test,expect} from 'vitest';
const html=readFileSync(new URL('../olympia-v2/index.html',import.meta.url),'utf8');
const js=readFileSync(new URL('../olympia-v2/dev-approval.js',import.meta.url),'utf8');
test('preserves in-flight candidate status node across PR refresh',()=>{
 expect(html).toContain('previousCandidates=new Map');
 expect(html).toContain('if(old)node.replaceWith(old)');
 expect(html).toContain("node.dataset.candidateStatus+'|'+node.dataset.mergeSha");
});
test('candidate diagnostics have a bounded longer timeout and visible error',()=>{
 expect(js).toContain("const timeout=['auto_candidate_diagnostics','pull_request_candidate_parents'].includes(action.action)?60000:20000;");
 expect(js).toContain('LIVE-status kunde inte hämtas eller verifieras');
});

test('LIVE candidate checks are independently tracked per PR and SHA',()=>{
 expect(js).toContain('const candidateRequests=new Map()');
 expect(js).toContain("const requestKey=number+'|'+sha");
 expect(js).toContain('candidateRequests.get(requestKey)');
 expect(js).toContain('candidateCacheUntil.get(node)');
 expect(js).toContain('.finally(()=>candidateRequests.delete(requestKey))');
 expect(js).not.toContain('candidateStatusBusy');
});
