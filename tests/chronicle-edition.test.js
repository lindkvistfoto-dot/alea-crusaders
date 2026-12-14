import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { newsEdition, activeNewsDesks } from '../features/home/chronicle-selection.js';
import { stories } from './fixtures/chronicle-rules.js';
import { weaponStories } from '../features/home/chronicle-weapons.js';

test('each issue has five illustrated stories from distinct desks', () => {
  for (const day of [20787, 20788, 20789]) {
    const issue = newsEdition(stories, weaponStories, 'test-campaign', day);
    expect(issue).toHaveLength(5);
    expect(new Set(issue.map(s => s.category))).toEqual(new Set(activeNewsDesks));
    for (const story of issue) {
      if (story.category === 'Vapen') {
        expect(story.weapon_image_path).toMatch(/^weapon\/[a-f0-9-]+\/[a-f0-9-]+\.webp$/);
        expect(story.description).toBeTruthy();
      } else if (story.rule) {
        expect(story.title).toBe(story.rule.name);
        expect(story.deck).toBe(story.rule.news_ingress);
      } else if (story.category === 'Personer') {
        expect(story.asset_path).toBeUndefined();
        expect(story.body.length).toBeGreaterThan(0);
      } else {
        expect(story.asset_path).toMatch(/^hermes\/(skill|spell|system-asset)\/[\w.-]+\/[a-f0-9]{64}\.webp$/);
        expect(story.body.length).toBeGreaterThan(0);
      }
    }
  }
});


test('the magazine mounts on the landing page and leaves the adventure map controls available', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const html = read('index.html');
  const landing = html.slice(html.indexOf('<section id="landing"'), html.indexOf('<section id="home"'));
  for (const id of ['chronicleGrid', 'arcaneChronicleDialog', 'chronicleTitle']) {
    expect(landing).toContain('id="' + id + '"');
    expect(html.split('id="' + id + '"')).toHaveLength(2);
  }
  for (const id of ['mapViewport', 'mapLocationImagesPanel', 'mapLocationPanel']) {
    expect(html.split('id="' + id + '"')).toHaveLength(2);
    expect(landing).not.toContain('id="' + id + '"');
  }
  expect(read('features/home/home.css')).toMatch(/@import ["']\.\/chronicle\.css["']/);
  expect(html).not.toContain('features/home/chronicle.css');
});
