import {expect, test} from 'vitest';
import {stories} from '../features/home/chronicle-issue.js';
import {weaponEdition, weaponSeed} from '../features/home/chronicle-selection.js';
import {weaponStories, weaponImageUrl} from '../features/home/chronicle-weapons.js';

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
