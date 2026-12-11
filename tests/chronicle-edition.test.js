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
  for (const id of ['mapViewport', 'explorerGallery', 'adventureRoundPanel']) {
    expect(html.split('id="' + id + '"')).toHaveLength(2);
    expect(landing).not.toContain('id="' + id + '"');
  }
  expect(read('features/home/home.css')).toMatch(/@import ["']\.\/chronicle\.css["']/);
  expect(html).not.toContain('features/home/chronicle.css');
});

test('Astrid enters the Personer rotation only for an authorized populated story',()=>{
 const id='arcane-hero-class-astrid';
 const editions=(eligible)=>[20787,20788,20789].map(day=>newsEdition(stories,weaponStories,'skelettbyn',day,eligible)
   .find(story=>story.category==='Personer').id);
 expect(editions()).not.toContain(id);
 expect(new Set(editions(new Set([id])))).toEqual(new Set([id,'arcane-hero-class-evalin','arcane-hero-class-lyra']));
});
test('news text has its own field between background and life goal and is rendered as text',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const legacy=readFileSync(new URL('../legacy/app.js',import.meta.url),'utf8');
 const news=html.indexOf('id="characterNewsContent"');
 expect(news).toBeGreaterThan(html.indexOf('id="backgroundContent"'));
 expect(news).toBeLessThan(html.indexOf('id="lifeGoalContent"'));
 expect(legacy).toContain('character.newsText=input.value');
 expect(legacy).toContain("copy.textContent=value||'Ingen nyhetstext inlagd.'");
});
