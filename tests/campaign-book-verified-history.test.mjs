import assert from 'node:assert/strict';
import { it } from 'vitest';
import { readBook, sessionTimeRange } from '../features/campaign-suite/data.js';

const skelettbyn = '846e8089-24da-4825-af34-32903117152a';
const other = '846e8089-24da-4825-af34-32903117152b';
const rehearsal = '84eb9808-8f90-4209-9064-f26b7895bb38';
const actualFight = '84eb9808-8f90-4209-9064-f26b7895bb39';
async function stats(campaignId, environment) {
  const calls = [];
  const book = await readBook({
    campaignId, environment,
    get: async path => path.startsWith('campaigns?') ? [{id:campaignId}] : [],
    count: async path => {
      const [table, filters] = path.split('?');
      const p = new URLSearchParams(filters);
      assert.equal(p.get('campaign_id'), 'eq.'+campaignId);
      calls.push([table,p]);
      if (table !== 'combat_instances') return null;
      const exclude = p.get('id')?.slice(8,-1).split(',') ?? [];
      return [rehearsal,actualFight].filter(id=>!exclude.includes(id)).length;
    },
  });
  return {book,calls};
}
it('excludes only the four confirmed rehearsals in the LIVE Skelettbyn book', async () => {
  const {book,calls}=await stats(skelettbyn,'LIVE');
  assert.equal(book.stats.battles,1);
  const filter=calls.find(([t])=>t==='combat_instances')[1].get('id');
  assert.equal(filter.match(/[0-9a-f-]{36}/g).length,4);
  assert.equal((await stats(skelettbyn,'DEV')).book.stats.battles,2);
  assert.equal((await stats(other,'LIVE')).book.stats.battles,2);
});
it('shows Stockholm clock times only for valid completed meetings',()=>{
  const completed={status:'closed',started_at:'2026-10-08T18:30:00Z',ended_at:'2026-10-08T20:30:00Z'};
  assert.equal(sessionTimeRange(completed),'20:30–22:30');
  assert.equal(sessionTimeRange({...completed,status:'active'}),'');
  assert.equal(sessionTimeRange({...completed,ended_at:'invalid'}),'');
});
