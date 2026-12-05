import {expect, test} from 'vitest';
import {stories} from '../features/home/chronicle-issue.js';
import {newsEdition} from '../features/home/chronicle-selection.js';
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

test('one slot rotates daily through the entire weapon catalogue before repeating', () => {
  const date = 20787;
  const a = newsEdition(stories, weaponStories, 'kandra', date);
  expect(newsEdition(stories, weaponStories.toReversed(), 'kandra', date)).toEqual(a);
  expect(newsEdition(stories, weaponStories, 'other', date)).not.toEqual(a);
  const chosen = Array.from({length:61}, (_, i) => {
    const issue = newsEdition(stories, weaponStories, 'kandra', date + i);
    expect(new Set(issue.map(s => s.category)).size).toBe(5);
    expect(issue.filter(s => s.category === 'Vapen')).toHaveLength(1);
    return issue.find(s => s.category === 'Vapen').id;
  });
  expect(new Set(chosen.slice(0, 60)).size).toBe(60);
  expect(chosen[60]).toBe(chosen[0]);
  for (let i = 1; i < chosen.length; i++) expect(chosen[i]).not.toBe(chosen[i - 1]);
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
