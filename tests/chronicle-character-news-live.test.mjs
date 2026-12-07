import assert from 'node:assert/strict';
import { test } from 'vitest';
import { newsEdition } from '../features/home/chronicle-selection.js';
import { personNews, skeletonVillageNewsCampaign } from '../features/home/chronicle-person-art.js';
import { stories } from '../features/home/chronicle-issue.js';

const astrid = 'arcane-hero-class-astrid';
const rp = {_dbId:'e8b28cfa-98ac-4e70-b610-1062685e7b94', isNpc:false, newsText:'Rubrik\n\nEn godkänd text.'};
test('Skelettbyn news uses explicitly authored text and the exact visible character',()=>{
  const read=(...rows)=>personNews(astrid,skeletonVillageNewsCampaign,rows);
  assert.deepEqual(read(rp),{headline:'Rubrik',paragraphs:['En godkänd text.']});
  assert.equal(read(),null);
  assert.equal(read({...rp,isNpc:true}),null);
  assert.equal(read({...rp,_dbId:'other',identity:{namn:'Astrid Eldhjärta'}}),null);
  assert.equal(read({...rp,newsText:'',background:'private',lifeGoal:'private'}),null);
  assert.equal(read(rp,rp),null);
  assert.equal(personNews(astrid,'other-campaign',[rp]),null);
});
test('Astrid does not enter the daily edition until a visible authorized news record exists',()=>{
  const editions=(reviewed)=>Array.from({length:75},(_,n)=>newsEdition(stories,[],skeletonVillageNewsCampaign,20000+n,reviewed)).flat();
  assert.ok(!editions(new Set()).some(story=>story.id===astrid));
  assert.ok(editions(new Set([astrid])).some(story=>story.id===astrid));
});
