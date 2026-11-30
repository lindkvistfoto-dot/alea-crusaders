import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {mkdtempSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pagesCheck,verifyPackage} from '../scripts/olympia/verify-cloudflare-package.mjs';
import {readPreviewReceipt} from '../supabase/functions/olympia-control/publication.ts';

const sha='a'.repeat(40), host='b'.repeat(40), base='c'.repeat(40), tree='d'.repeat(40), digest='e'.repeat(64);
const url='https://0123abcd.alea-crusaders.pages.dev', branch='olympia/preview/pr-993-'+tree.slice(0,16);
const hosting={branch,sha:host}, info={pr:993,tree,sha,base,digest:'sha256:'+digest};
const manifest={source_sha:sha,hosting_sha:host,environment:'preview',branch,release_pr:993,live_base_sha:base,candidate_tree_sha:tree,artifact_sha256:digest,deployment_url:url};
const check={name:'Cloudflare Pages',app:{id:85455,slug:'cloudflare-workers-and-pages'},head_sha:host,status:'completed',conclusion:'success',output:{summary:url}};
let dir;
function serve(overrides={}, {badCss=false,badPolicy=false}={}) {
  vi.stubGlobal('fetch',vi.fn(async(location,options)=>{
    const path=new URL(location).pathname;
    if(path==='/deployment-manifest.json')return Response.json({...manifest,...overrides});
    if(options.method==='HEAD')return new Response(null,{headers:{'Content-Security-Policy':badPolicy?'':"connect-src 'self'; form-action 'self'"}});
    if(path==='/')return new Response('tested');
    if(path==='/detail')return new Response('detail');
    if(path==='/styles/app.css')return new Response(badCss?'wrong':'style');
    throw Error('unexpected path '+path);
  }));
}
beforeEach(()=>{dir=mkdtempSync(join(tmpdir(),'olympia-pages-'));mkdirSync(join(dir,'styles'));for(const [file,bytes] of [['index.html','tested'],['detail.html','detail'],['styles/app.css','style']])writeFileSync(join(dir,file),bytes)});
afterEach(()=>{rmSync(dir,{force:true,recursive:true});vi.unstubAllGlobals()});
describe('Cloudflare Git preview of a tested package',()=>{
  it('requires a successful provider check on the hosting commit',()=>{
    expect(pagesCheck({check_runs:[check]},host).url).toBe(url);
    for(const entry of [{...check,head_sha:sha},{...check,app:{id:1,slug:'other'}},{...check,conclusion:'failure'}])
      expect(pagesCheck({check_runs:[entry]},host).url).toBeFalsy();
  });
  it('compares the entire served package with canonical HTML paths',async()=>{
    serve();expect(await verifyPackage(url,info,hosting,dir)).toBe(3);
  });
  it.each([{source_sha:host},{hosting_sha:sha},{artifact_sha256:'f'.repeat(64)},{release_pr:994},{live_base_sha:sha},{candidate_tree_sha:base}])('rejects changed provenance %s',async(change)=>{
    serve(change);await expect(verifyPackage(url,info,hosting,dir)).rejects.toThrow();
  });
  it('blocks an altered asset even with a valid provider manifest',async()=>{
    serve({},{badCss:true});await expect(verifyPackage(url,info,hosting,dir)).rejects.toThrow('styles/app.css');
  });
  it('locks review without enforced isolation',async()=>{
    serve({},{badPolicy:true});await expect(verifyPackage(url,info,hosting,dir)).rejects.toThrow();
  });
  it('binds the provider commit named in the journal separately from the release commit',async()=>{
    const receipt={user:{login:'github-actions[bot]'},body:['## OLYMPIA verified preview','- Release PR: #993','- Release head SHA: '+sha,'- Preview: '+url,'- Pages hosting SHA: '+host].join('\n')};
    serve();expect(await readPreviewReceipt([receipt],sha,993)).toBe(url+'/');
    serve({hosting_sha:sha});expect(await readPreviewReceipt([receipt],sha,993)).toBeNull();
  });
});
