import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.argv[2];
const cycles = [];
const read = async (dir, name) => JSON.parse(await readFile(join(dir, name), 'utf8'));
let expected;
for (const n of [1, 2, 3]) {
  const cycle = {cycle:n, ok:false};
  cycles.push(cycle);
  try {
    const dir = join(root, 'cycle-' + n);
    const database = await read(dir, 'database.json');
    const api = await read(dir, 'api.json');
    const browser = await read(dir, 'result.json');
    assert.equal(database.status, 'pass');
    assert.equal(database.transaction, 'rollback');
    assert.match(database.baseline, /^[0-9a-f]{32}$/);
    assert.equal(database.restored, database.baseline);
    assert.equal(api.ok, true);
    assert.match(api.startHash, /^[0-9a-f]{64}$/);
    assert.deepEqual(Object.keys(api.identities).sort(), ['anka','magiker','sl','tjuv']);
    assert.deepEqual(browser.runs.map(r=>r.role), ['sl','magiker']);
    assert.equal(browser.campaign, api.campaign);
    assert.match(browser.revision, /^[0-9a-f]{40}$/);
    for (const run of browser.runs) {
      assert.equal(run.ok, true, run.failure);
      assert.deepEqual(run.errors, []);
      for (const capture of run.captures) {
        const bytes = await readFile(join(dir, capture));
        assert.equal(bytes.readUInt32BE(0), 0x89504e47);
      }
    }
    const observations = {
      baseline:database.baseline, tables:database.baselineTables, database:database.checks,
      campaign:api.campaign, startHash:api.startHash, api:api.checks, origin:browser.origin, revision:browser.revision,
      browser:browser.browser, roles:browser.runs.map(({role,assertions,captures})=>({role,assertions,captures}))
    };
    if (!expected) expected = observations;
    assert.deepEqual(observations, expected, 'Different scenarios, baseline or build between cycles');
    cycle.captures = browser.runs.reduce((n, run)=>n+run.captures.length, 0);
    cycle.ok = true;
  } catch (e) { cycle.failure = e.message.split('\n')[0]; }
}
const ok = cycles.every(c=>c.ok);
await writeFile(join(root,'summary.json'), JSON.stringify({ok,cycles,observations:expected},null,2));
console.log(cycles.map(c=>'Cycle '+c.cycle+' — '+(c.ok?'PASS ('+c.captures+' PNG)':c.failure)).join('\n'));
if (!ok) process.exitCode=1;
