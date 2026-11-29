import {execFileSync} from 'node:child_process';
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as pause} from 'node:timers/promises';
import {checkPreview, immutablePreview} from '../../supabase/functions/olympia-control/publication.ts';

export function pagesCheck(checks, sha) {
  const matches = checks.check_runs.filter(run => run.name === 'Cloudflare Pages' &&
    run.app?.id === 85455 && run.app.slug === 'cloudflare-workers-and-pages' && run.head_sha === sha);
  if (matches.length !== 1) return {};
  const run = matches[0];
  const address = String(run.output?.summary || '').match(/https:\/\/[0-9a-f]{8}\.alea-crusaders\.pages\.dev\b/)?.[0];
  return {failed:run.status === 'completed' && run.conclusion !== 'success',
    url:run.conclusion === 'success' && run.status === 'completed' ? immutablePreview(address) : null};
}

async function entries(dir, prefix='') {
  const result = [];
  for (const entry of await readdir(join(dir,prefix), {withFileTypes:true})) {
    const path = prefix + entry.name;
    if (entry.isDirectory()) result.push(...await entries(dir,path+'/'));
    else if (entry.isFile() && !['_headers','deployment-manifest.json'].includes(path)) result.push(path);
  }
  return result;
}

export async function verifyPackage(url, info, hosting, directory) {
  if (!await checkPreview(url,info.sha)) throw Error('Preview manifest or browser isolation did not verify');
  const opts = () => ({cache:'no-store', redirect:'error', signal:AbortSignal.timeout(20000)});
  const manifest = await (await fetch(url+'/deployment-manifest.json',opts())).json();
  if (hosting) {
    if (manifest.hosting_sha !== hosting.sha || manifest.branch !== hosting.branch ||
        manifest.source_sha !== info.sha || manifest.candidate_tree_sha !== info.tree ||
        manifest.live_base_sha !== info.base || manifest.release_pr !== info.pr ||
        'sha256:'+manifest.artifact_sha256 !== info.digest || immutablePreview(manifest.deployment_url) !== url)
      throw Error('Hosting commit, candidate or package digest mismatch');
  } else if (manifest.branch !== 'olympia/'+info.item.toLowerCase()+'/issue-'+info.issue+'-live-'+info.base ||
             immutablePreview(manifest.deployment_url) !== url) {
    throw Error('The native release branch or immutable URL differs');
  }
  const files = await entries(directory);
  if (!files.includes('index.html')) throw Error('Missing expected entry point');
  let next = 0;
  async function worker() {
    while (next < files.length) {
      const file = files[next++];
      const expected = await readFile(join(directory,file));
      // Pages serves HTML from its canonical extensionless path.
      const relative = file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '');
      const path = relative.split('/').map(encodeURIComponent).join('/');
      let ok = false;
      for (let attempt=0; attempt<3; attempt++) {
        try {
          const response = await fetch(url+'/'+path, opts());
          ok = response.ok && Buffer.from(await response.arrayBuffer()).equals(expected);
        } catch { /* Retry bounded, read-only requests. */ }
        if (ok) break;
        if (attempt < 2) await pause(1000);
      }
      if (!ok) throw Error('Served static file differs from the tested package: '+file);
    }
  }
  await Promise.all(Array.from({length:8},worker));
  return files.length;
}

async function main() {
  const info=JSON.parse(process.env.INFO), hosting=process.env.HOSTING ? JSON.parse(process.env.HOSTING) : null;
  const sha=hosting?.sha || info.sha;
  if (!/^[0-9a-f]{40}$/.test(sha)) throw Error('Invalid commit');
  for (let attempt=0; attempt<(hosting?60:1); attempt++) {
    const result=JSON.parse(execFileSync('gh',['api','repos/lindkvistfoto-dot/alea-crusaders/commits/'+sha+'/check-runs?check_name=Cloudflare%20Pages&per_page=100'],{encoding:'utf8'}));
    const {url,failed}=pagesCheck(result,sha);
    if (url) {
      try {
        const count=await verifyPackage(url,info,hosting,process.argv[2]);
        console.error('Verified '+count+' served package files and the preview isolation policy.');
        console.log(url);return;
      } catch (error) {
        if (hosting) throw error;
        console.error('The original git preview needs the verified static package: '+error.message);
        return;
      }
    }
    if (!hosting) return;
    if (failed) throw Error('Cloudflare Pages failed for the delivery commit');
    await pause(8000);
  }
  throw Error('Timed out waiting for the Cloudflare Git integration. Retry this verification job.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
