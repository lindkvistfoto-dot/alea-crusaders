import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

const script = 'scripts/olympia/candidate-preview.py';
const info = {pr: 45, sha: 'a'.repeat(40), base: 'b'.repeat(40), tree: 'c'.repeat(40), dev: 'd'.repeat(40), item: 'PR-40'};
const manifest = {schema: 'olympia-release-candidate/v1', status: 'READY_FOR_REVIEW', change_id: info.item, publication: 'NOT_PERFORMED',
  release_head_sha: info.sha, live_base_sha: info.base, tested_dev_sha: info.dev, candidate_tree_sha: info.tree, release_pr_number: info.pr};
let dir;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'olympia-preview-')); });
afterEach(() => rmSync(dir, {recursive: true, force: true}));

function stage({report = {}, path = 'asset.txt', html = 'tested entrypoint', styles = {}, digest} = {}) {
  const archive = join(dir, 'candidate.zip'), output = join(dir, 'static');
  const data = join(dir, 'data');
  mkdirSync(data);
  writeFileSync(join(data, 'release-candidate.json'), JSON.stringify({...manifest, ...report}));
  execFileSync('python3', ['-c', [
    'import sys,zipfile', 'with zipfile.ZipFile(sys.argv[1],"w") as z:',
    ' z.write(sys.argv[2],"release-candidate.json")', ' z.writestr("package/index.html",sys.argv[4])',
    ' z.writestr("package/_headers","stale headers")', ' z.writestr("package/deployment-manifest.json","old manifest")',
    ' z.writestr("package/"+sys.argv[3],"tested bytes")',
    ' import json', ' for path, data in json.loads(sys.argv[5]).items(): z.writestr("package/"+path,data)'
  ].join('\n'), archive, join(data, 'release-candidate.json'), path, html, JSON.stringify(styles)]);
  const actual = createHash('sha256').update(readFileSync(archive)).digest('hex');
  execFileSync('python3', [script, 'stage', archive, output], {
    env: {...process.env, INFO: JSON.stringify({...info, digest: 'sha256:' + (digest ?? actual)})}, stdio: 'pipe'});
  return output;
}

describe('staging a tested release artifact for Cloudflare', () => {
  it('preserves the tested web files and supplies exact hosting metadata', () => {
    const out = stage();
    expect(readFileSync(join(out,'index.html'),'utf8')).toBe('tested entrypoint');
    expect(readFileSync(join(out,'asset.txt'),'utf8')).toBe('tested bytes');
    expect(JSON.parse(readFileSync(join(out,'deployment-manifest.json')))).toEqual({
      environment:'preview', branch:'candidate-'+info.sha, source_sha:info.sha, deployment_url:''});
    expect(readFileSync(join(out,'_headers'),'utf8')).toContain("form-action 'self'");
  });
  it('mirrors the LIVE exclusion of the legacy DEV storage shim', () => {
    const out=stage({html:'<script src="./dev-storage-scope.js?v=dev1"></script><script src="./asset.txt"></script>'});
    expect(readFileSync(join(out,'index.html'),'utf8')).toBe('<script src="./asset.txt"></script>');
  });
  it('keeps the relative base of gallery styles when Vite moves the importing stylesheet', () => {
    const imports='@import url("./carousel.css?v=4");';
    const styles={'assets/index-abc.css':imports,'features/material/arcane-gallery.css':imports,
      'features/material/carousel.css':'.button{background:url("./skin.png")}'};
    const out=stage({styles});
    expect(readFileSync(join(out,'assets/carousel.css'),'utf8')).toContain('../features/material/carousel.css');
    expect(readFileSync(join(out,'features/material/carousel.css'),'utf8')).toBe(styles['features/material/carousel.css']);
  });
  it.each([
    ['unattested CSS import', {styles:{'assets/index-abc.css':'@import url("./unknown.css");'}}],
    ['missing script', {html:'<script src="./missing.js"></script>'}],
    ['missing stylesheet', {html:'<link rel="stylesheet" href="./missing.css">'}],
    ['archive digest', {digest:'0'.repeat(64)}],
    ['candidate head', {report:{release_head_sha:info.dev}}],
    ['tested tree', {report:{candidate_tree_sha:info.sha}}],
    ['LIVE baseline', {report:{live_base_sha:info.sha}}],
    ['tested DEV commit', {report:{tested_dev_sha:info.sha}}],
    ['release PR', {report:{release_pr_number:46}}],
    ['a worker directory', {path:'_worker.js/index.js'}],
    ['a redirect', {path:'_redirects'}],
    ['a path leaving the static root', {path:'../outside'}]
  ])('refuses %s mismatch or unsafe content', (_name, change) => {
    expect(() => stage(change)).toThrow();
  });
});

describe('OLYMPIA on a dedicated Cloudflare origin', () => {
  it.each(['development','abc01234'])('preserves the existing storage keys on %s', prefix => {
    class Storage {}
    const original = Storage.prototype.getItem;
    runInNewContext(readFileSync('dev-storage-scope.js','utf8'), {
      location: {hostname: prefix + '.alea-crusaders.pages.dev'}, Storage
    });
    expect(Storage.prototype.getItem).toBe(original);
    expect(Storage.prototype.__aleaDevStorageScopeV1).toBeUndefined();
  });
});
