// Read module requests from the staged candidate without executing its code.
import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';
import { SourceTextModule } from 'node:vm';

const [directory, base] = process.argv.slice(2);
const git = (...args) => execFileSync('git', ['-C', directory, ...args], {encoding:'utf8', maxBuffer:32*1024*1024});
const indexed = new Set(git('ls-files','-z').split('\0').filter(Boolean));
const pending = git('diff','--cached','--diff-filter=AMR','--name-only','-z',base,'--','features','legacy').split('\0');
const seen = new Set();
while (pending.length) {
  const path = pending.pop();
  if (!path || seen.has(path) || !/\.m?js$/.test(path)) continue;
  seen.add(path);
  const module = new SourceTextModule(git('show', ':'+path), {identifier:path});
  for (const request of module.dependencySpecifiers) {
    if (!request.startsWith('.')) continue;
    const target = posix.normalize(posix.join(posix.dirname(path),request.split(/[?#]/)[0]));
    if (!indexed.has(target)) throw new Error(path+' requires missing candidate file '+target);
    pending.push(target);
  }
}
console.log('Verified static relative imports in '+seen.size+' runtime modules.');
