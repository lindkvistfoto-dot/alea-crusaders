/*
 * Replay the reviewed #1077 reconciliation only for the existing #1074
 * decision. The ordinary candidate tests, import check, receipts and final
 * approval still run. Absence and mode of every input path are also locked.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const manifest = JSON.parse(readFileSync(new URL(
  '../../supabase/functions/olympia-control/arcane-news-port.json', import.meta.url), 'utf8'));
const sha = /^[0-9a-f]{40}$/;
const pathPattern = /^(?:features\/home|tests)\/chronicle[\w.-]*\.(?:js|css|webp)$/;
const git = (cwd, ...args) => execFileSync('git', args, {cwd, encoding:'utf8'}).trim();
const same = (left, right) => left.length === right.length && [...left].sort().join('\n') === [...right].sort().join('\n');
function requirePort(condition, message) {
  if (!condition) throw new Error('ARCANE NEWS: ' + message);
}
export function expectedFiles({sourceMerge, tested, liveEntry, devEntry, currentEntry, portEntry, portPaths}) {
  requirePort(sourceMerge === manifest.devSha && tested === manifest.devSha, 'expected the exact accepted #1074 DEV version');
  const files = manifest.files;
  const paths = files.map(file => file.path);
  requirePort(paths.length === new Set(paths).size && same(paths,portPaths), 'reconciliation path inventory changed');
  for (const {path,base,dev,result} of files) {
    requirePort(pathPattern.test(path) && !path.includes('..') && (base === null || sha.test(base)) && sha.test(dev) && sha.test(result), 'invalid audited path ' + path);
    requirePort(liveEntry(path) === (base ? '100644 ' + base : null), 'LIVE input changed: ' + path);
    requirePort(devEntry(path) === '100644 ' + dev && currentEntry(path) === '100644 ' + dev, 'DEV input changed: ' + path);
    requirePort(portEntry(path) === '100644 ' + result, 'reconciled file changed: ' + path);
  }
  return paths;
}
const entry = (cwd, rev, path) => {
  const value = git(cwd,'ls-tree',rev,'--',path);
  const match = /^(\d+) blob ([0-9a-f]{40})\t([^\n]+)$/.exec(value);
  return match && match[3] === path ? match[1] + ' ' + match[2] : value ? 'unexpected entry' : null;
};
function apply(devDir, sourceDir, tested, current, sourceMerge, live, output) {
  requirePort([tested,current,sourceMerge,live].every(rev => sha.test(rev || '')), 'invalid source commit');
  requirePort(git(sourceDir,'rev-parse','HEAD') === live &&
    git(sourceDir,'status','--porcelain','--untracked-files=all') === '', 'candidate workspace is not an untouched LIVE baseline');
  requirePort(git(devDir,'show','-s','--format=%P',manifest.portHead) === manifest.portParent, 'reconciliation commit is not the reviewed single patch');
  const paths = expectedFiles({sourceMerge,tested,
    liveEntry: path => entry(sourceDir,live,path),
    devEntry: path => entry(devDir,tested,path),
    currentEntry: path => entry(devDir,current,path),
    portEntry: path => entry(devDir,manifest.portHead,path),
    portPaths: git(devDir,'diff','--name-only',manifest.portParent,manifest.portHead).split('\n')});
  git(sourceDir,'checkout',manifest.portHead,'--',...paths);
  requirePort(same(git(sourceDir,'diff','--cached','--name-only',live).split('\n'),paths), 'candidate changed outside the reviewed inventory');
  writeFileSync(output,paths.join('\n')+'\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { apply(...process.argv.slice(2)); }
  catch (error) { console.error(error.message);process.exitCode = 1; }
}
