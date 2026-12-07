import { expect, test } from 'vitest';
import { personArt } from '../features/home/chronicle-person-art.js';
const art = 'data:image/webp;base64,AAAA';
const story = 'arcane-hero-class-evalin';
const evalin = { _dbId:'known', identity:{namn:'Evalin Hugger'}, figureImages:{base:art, armored:'wrong'}, combatIconPath:'wrong' };

test('person art is the roster-approved current equipment base, never a battle portrait', () => {
  expect(personArt(story, [evalin])).toBe(art);
  expect(personArt(story, [{...evalin, figureImages:{armored:art}}])).toBeNull();
  expect(personArt(story, [{...evalin, figureImages:{base:'https://example.test/portrait.webp'}}])).toBeNull();
  expect(personArt(story, [{...evalin, _dbId:undefined}])).toBeNull();
  expect(personArt(story, [evalin, {...evalin, _dbId:'different sheet'}])).toBeNull();
  expect(personArt(story, [])).toBeNull();
});
