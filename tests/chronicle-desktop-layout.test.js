import { expect, test, vi } from 'vitest';
import { newsEdition, stockholmNewsDay, leadBackground, squareKeys } from '../features/home/chronicle-selection.js';
import { stories, skills, spells } from './fixtures/chronicle-rules.js';
import { stories as productionStories } from '../features/home/chronicle-issue.js';
import { ruleStories } from '../features/home/chronicle-rules.js';
import { weaponStories } from '../features/home/chronicle-weapons.js';

test('square art is stable, generic, and all three masters are used', () => {
  const keys = stories.map(story => leadBackground(story.id));
  expect(keys).toEqual(stories.map(story => leadBackground(story.id)));
  expect(new Set(keys)).toEqual(new Set(squareKeys));
});

test.each(['Utmärkelser','Färdigheter'])('mobile and desktop reuse the %s lead and its square master', async desk => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['Date'] });
  const makeNode = tag => {
    const classes = new Set();
    return {
      tag, dataset: {}, isConnected: true,
      classList: { add: value => classes.add(value), contains: value => classes.has(value) },
      style: { setProperty: vi.fn() },
      append(...children) { this.children = children; },
      setAttribute() {},
      removeAttribute() {},
      addEventListener(event, callback) { this[event] = callback; },
    };
  };
  const grid = {
    replaceChildren(...cards) { this.cards = cards; this.firstElementChild = cards[0]; },
  };
  const dialogNodes = {
    img: { parentElement:{classList:{contains:()=>true}}, removeAttribute() {} },
    small: {}, h2: {}, '.chronicle-text': { replaceChildren() {}, append() {} }
  };
  const dialog = { classList: { toggle: vi.fn() }, querySelector: key => dialogNodes[key], addEventListener() {}, showModal: vi.fn() };
  const nodes = { chronicleGrid: grid, arcaneChronicleDialog: dialog, loginScreen: { classList: { contains: () => true } } };
  const dates = Array.from({length:5}, (_, i) => new Date(Date.UTC(2026, 11, 3 + i, 12)));
  const dailyStories = [...productionStories, ...ruleStories(skills, spells)];
  const date = dates.find(d => newsEdition(dailyStories, weaponStories, null, stockholmNewsDay(d))[0].category === desk);
  vi.setSystemTime(date);
  const leadStory = newsEdition(dailyStories, weaponStories, null, stockholmNewsDay(date))[0];
  const key = 'arcane-news-square-' + leadBackground(leadStory.id);
  const dbJson = vi.fn(async query => query.includes('arcane-news-square-') ?
    [{ asset_key: key, asset_path: 'hermes/system-asset/' + key + '/' + 'a'.repeat(64) + '.webp' }] : []);
  vi.stubGlobal('ALEA_SUPABASE_CONFIG', { url: 'https://dev.example' });
  const matchMedia = vi.fn(() => ({ matches: false }));
  vi.stubGlobal('activeUser', () => ({id:'reader'}));
  vi.stubGlobal('ruleSkillsLoaded', true);
  vi.stubGlobal('ruleSkills', skills);
  vi.stubGlobal('ruleSpellsLoaded', true);
  vi.stubGlobal('ruleSpells', spells);
  vi.stubGlobal('window', { dbJson, matchMedia, aleaSpellArt:{artFor:()=>({}),resolveUrl:async()=>null} });
  vi.stubGlobal('document', { getElementById: id => nodes[id], createElement: makeNode, addEventListener() {} });
  vi.stubGlobal('MutationObserver', class { observe() {} });
  vi.stubGlobal('Image', class { set src(_) { this.onload?.(); } });
  try {
    await import('../features/home/chronicle.js');
    expect(grid.cards).toHaveLength(5);
    expect(dbJson.mock.calls.filter(([query]) => query.includes('arcane-news-square-'))).toHaveLength(1);
    const lead = grid.firstElementChild;
    await vi.waitFor(() => expect(lead.classList.contains('chronicle-news-square')).toBe(true));
    expect(grid.firstElementChild).toBe(lead);
    expect(matchMedia).not.toHaveBeenCalled();
    expect(grid.cards.slice(1).every(card => !card.classList.contains('chronicle-news-square'))).toBe(true);
    expect(lead.style.setProperty.mock.calls[0][1]).toContain(key);
    if (desk === 'Färdigheter') {
      expect(lead.children[0].className).toBe('chronicle-skill-lead-art');
      expect(lead.children[0].children[0].tag).toBe('img');
    }
    const spellBanner = grid.cards.slice(1).find(card => card.dataset.spellNews);
    expect(spellBanner.children[0].className).toBe('chronicle-spell-art');
    expect(spellBanner.children[0].children[0].tag).toBe('img');
    lead.click();
    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(dialogNodes.h2.textContent).toBe(leadStory.title);
  } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
});
