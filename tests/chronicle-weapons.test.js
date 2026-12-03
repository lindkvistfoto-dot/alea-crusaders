import {expect, test} from 'vitest';
import {stories} from '../features/home/chronicle-issue.js';
import {weaponEdition, weaponSeed} from '../features/home/chronicle-selection.js';
import {weaponStories, weaponImageUrl, weaponRuleId, weaponStats} from '../features/home/chronicle-weapons.js';

test('contains one unique illustrated and sourced story per published catalogue weapon', () => {
  expect(weaponStories).toHaveLength(60);
  expect(new Set(weaponStories.map(s => s.id)).size).toBe(60);
  expect(new Set(weaponStories.map(s => s.legend)).size).toBe(60);
  expect(new Set(weaponStories.map(s => s.weapon_image_path)).size).toBe(60);
  for (const story of weaponStories) {
    expect(story.category).toBe('Vapen');
    expect(story.title).not.toMatch(/HERMES|TEST|PILOT/);
    expect(story.description?.length).toBeGreaterThan(30);
    expect(story.history?.length).toBeGreaterThan(30);
    expect(story.legend?.length).toBeGreaterThan(30);
    expect(story.source[1]).toMatch(/^https:\/\//);
    expect(weaponImageUrl(story, 'https://dev.example')).toBe('https://dev.example/storage/v1/object/public/alea-equipment-art/' + story.weapon_image_path);
  }
  expect(weaponImageUrl({weapon_image_path:'../image.webp'},'https://dev.example')).toBeNull();
  expect(weaponImageUrl(weaponStories[0],'https://dev.example/a')).toBeNull();
});

test('one slot rotates between sessions while the issue keeps five distinct desks', () => {
  const session = 'session-27';
  const seed = weaponSeed('kandra', session);
  const a = weaponEdition(stories, weaponStories, session, seed);
  expect(weaponEdition(stories, [...weaponStories].reverse(), session, seed)).toEqual(a);
  const chosen = Array.from({length:400}, (_, i) => {
    const s = 'session-' + i;
    const issue = weaponEdition(stories, weaponStories, s, weaponSeed('kandra', s));
    expect(new Set(issue.map(s => s.category)).size).toBe(5);
    expect(issue.filter(s => s.category === 'Vapen')).toHaveLength(1);
    return issue.find(s => s.category === 'Vapen').id;
  });
  expect(new Set(chosen).size).toBeGreaterThan(52);
});

test('no active session uses a daily per-campaign seed without reshuffling on refresh', () => {
  const d = '2026-12-02';
  const seed = weaponSeed('kandra', null, d);
  expect(weaponSeed('kandra', null, d)).toBe(seed);
  expect(weaponSeed('kandra', null, '2026-12-03')).not.toBe(seed);
  expect(weaponSeed('other', null, d)).not.toBe(seed);
  expect(weaponSeed('kandra','active',d)).toBe(weaponSeed('kandra','active','2026-12-03'));
  expect(weaponEdition(stories,weaponStories,null,seed)).toHaveLength(5);
  expect(weaponEdition(stories,weaponStories,null,seed).some(x => x.category === 'Vapen')).toBe(true);
});

test('all Ereb Altor vignettes have their own headline and a registry identity', () => {
  expect(new Set(weaponStories.map(s => s.legendTitle)).size).toBe(60);
  expect(weaponStories.every(s => s.legendTitle && weaponRuleId(s))).toBe(true);
  expect(weaponStories.find(s => s.title === 'Kastyxa')).toMatchObject({
    legendTitle: 'Marvels fågelyxa', legend: expect.stringContaining('Marvel Kådstänk bar'),
  });
});

test('facts keep numeric zero and include ranged values only when present', () => {
  expect(weaponStats({damage:'1T6', handling:'1H', strength_group:1, weapon_length:0,
    bep:'1.00', bv:7, range_text:'', reload_rounds:null})).toEqual([
    ['Skada','1T6'], ['Grepp','Enhand'], ['STY-grupp',1], ['Vapenlängd',0], ['BEP','1'], ['BV',7],
  ]);
  expect(weaponStats({handling:'1-2H',bep:'1.50',range_text:'7 rutor',reload_rounds:0})).toEqual([
    ['Grepp','En- eller tvåhand'], ['BEP','1,50'], ['Räckvidd','7 rutor'], ['Omladdning','Ingen'],
  ]);
  expect(weaponStats(null)).toEqual([]);
});

test('Handyxa keeps the full article deck and has a shorter banner teaser', () => {
  expect(weaponStories.find(s => s.title === 'Handyxa')).toMatchObject({
    deck: 'En yxa i gränslandet mellan verkstad och resa.',
    bannerDeck: 'Från vedbacken till äventyret.',
  });
});

test('editorial prose keeps the rule register out of the story', () => {
  for (const article of weaponStories) {
    const prose = [article.deck, article.bannerDeck, article.description, article.history, article.legend].join(' ');
    expect(prose).not.toMatch(/spelregl|vapenreg|regelreg|spelkategori|spelklass|spelterm|spelvapen/i);
  }
  expect(weaponStories.find(s => s.title === 'Huggare')?.description).toContain('Ness Järnjacka');
});
