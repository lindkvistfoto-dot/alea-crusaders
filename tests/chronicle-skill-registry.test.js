import { expect, test } from 'vitest';
import { stories } from '../features/home/chronicle-issue.js';
import { newsEdition } from '../features/home/chronicle-selection.js';
import { storiesWithSkillRegistry } from '../features/home/chronicle-skills.js';

test('rotates all 82 registered skills once over consecutive days, including 11 without copy', () => {
  const rows = Array.from({length: 82}, (_, i) => ({
    id: 'skill_' + i,
    name: 'Färdighet ' + i,
    description: i < 11 ? '' : 'Kort beskrivning. Längre beskrivning.',
  }));
  const rotation = (register) => Array.from({length: 83}, (_, i) =>
    newsEdition(storiesWithSkillRegistry(stories, register), [], 'test-campaign', 20787 + i)
      .find(story => story.category === 'Färdigheter'));
  const edition = rotation(rows);
  expect(new Set(edition.slice(0, 82).map(story => story.id))).toEqual(new Set(rows.map(row => row.id)));
  expect(edition[82].id).toBe(edition[0].id);
  expect(edition.filter(story => story.id === 'skill_0')[0].registrySkill.description).toBe('Ingen beskrivning är inlagd.');
  expect(rotation([...rows].reverse())).toEqual(edition);
  expect(edition.find(story => story.id === 'skill_20')).toMatchObject({
    title: 'Färdighet 20',
    deck: 'Kort beskrivning.',
    registrySkill: {description: 'Kort beskrivning. Längre beskrivning.'},
  });
});

test('authoritative registry edits take precedence without duplicating curated entries', () => {
  const art = 'skill/grottorientering/illustration/01234567-89ab-4cde-8f01-234567890abc.webp';
  const rows = [{id:'grottorientering', name:'Grottorientering ny', description:'Ny registertext.', illustration_path:art}];
  const result = storiesWithSkillRegistry(stories, rows);
  expect(result.filter(story => story.category === 'Färdigheter')).toEqual([
    expect.objectContaining({id: 'grottorientering', title:'Grottorientering ny', deck:'Ny registertext.',
      registrySkill: expect.objectContaining({illustration_path:art})}),
  ]);
  expect(result.find(story => story.id === 'grottorientering').body).toEqual(
    stories.find(story => story.id === 'Grottorientering').body);
  expect(storiesWithSkillRegistry(stories, [])).not.toContainEqual(expect.objectContaining({category:'Färdigheter'}));
  expect(storiesWithSkillRegistry(stories, undefined)).toBe(stories);
});
