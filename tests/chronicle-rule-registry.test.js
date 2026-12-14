import { expect, test } from 'vitest';
import { ruleStories, ruleFacts } from '../features/home/chronicle-rules.js';
import { newsEdition } from '../features/home/chronicle-selection.js';
import { stories } from '../features/home/chronicle-issue.js';

test.each([['Färdigheter',82], ['Besvärjelser',91]])('%s rotates the entire available registry before repeating', (desk,count) => {
  const rows = Array.from({length:count}, (_,i) => ({
    id: 'r' + i, spell_key: 'r' + i, name: 'Namn ' + i,
    news_ingress: i ? 'Ingress ' + i : '', description: 'Kortets fulla text.',
  }));
  const items = desk === 'Färdigheter' ? ruleStories(rows) : ruleStories([],rows);
  const daily = day => newsEdition([...stories,...items], [], 'kandra', day).find(s => s.category === desk);
  expect(new Set(rows.map((_,i) => daily(i).id))).toEqual(new Set(rows.map(r => r.id)));
  expect(daily(count)).toEqual(daily(0));
  expect(items[0].deck).toBe('');
  expect(items[1]).toMatchObject({title:'Namn 1', deck:'Ingress 1', rule:rows[1]});
  expect(stories.some(s => s.category === desk)).toBe(false);
});

test('article facts use current registry values, including zero and the magic school name', () => {
  const [skill, spell] = ruleStories([{id:'ny',name:'Ny',cost:0}], [{spell_key:'ny',name:'Ny',school_id:'skola',ritual:true}]);
  expect(ruleFacts(skill)).toContainEqual(['Kostnad',0]);
  expect(ruleFacts(spell,[{id:'skola',name:'Mentalism'}])).toEqual(expect.arrayContaining([
    ['Magiskola','Mentalism'], ['Typ','Ritual (R)'],
  ]));
});
