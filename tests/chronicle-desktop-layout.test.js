import { expect, test, vi } from 'vitest';
import { newsEdition, stockholmNewsDay, leadBackground, squareKeys } from '../features/home/chronicle-selection.js';
import { stories } from '../features/home/chronicle-issue.js';
import { weaponStories } from '../features/home/chronicle-weapons.js';

test('square art is stable, generic, and all three masters are used', () => {
  const keys = stories.map(story => leadBackground(story.id));
  expect(keys).toEqual(stories.map(story => leadBackground(story.id)));
  expect(new Set(keys)).toEqual(new Set(squareKeys));
});

test('desktop lead reuses the article and only requests square art at desktop widths', async () => {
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
  const dialogNodes = { img: {}, small: {}, h2: {}, '.chronicle-text': { replaceChildren() {} } };
  const dialog = { classList: { toggle: vi.fn() }, querySelector: key => dialogNodes[key], addEventListener() {}, showModal: vi.fn() };
  const nodes = { chronicleGrid: grid, arcaneChronicleDialog: dialog, loginScreen: { classList: { contains: () => true } } };
  const viewport = { matches: false, addEventListener(_, listener) { this.change = listener; } };
  const dates = Array.from({length:5}, (_, i) => new Date(Date.UTC(2026, 11, 3 + i, 12)));
  const date = dates.find(d => newsEdition(stories, weaponStories, null, stockholmNewsDay(d))[0].category === 'Utmärkelser');
  vi.setSystemTime(date);
  const leadStory = newsEdition(stories, weaponStories, null, stockholmNewsDay(date))[0];
  const key = 'arcane-news-square-' + leadBackground(leadStory.id);
  const dbJson = vi.fn(async query => query.includes('arcane-news-square-') ?
    [{ asset_key: key, asset_path: 'hermes/system-asset/' + key + '/' + 'a'.repeat(64) + '.webp' }] : []);
  vi.stubGlobal('ALEA_SUPABASE_CONFIG', { url: 'https://dev.example' });
  vi.stubGlobal('window', { dbJson, matchMedia: () => viewport });
  vi.stubGlobal('document', { getElementById: id => nodes[id], createElement: makeNode, addEventListener() {} });
  vi.stubGlobal('MutationObserver', class { observe() {} });
  vi.stubGlobal('Image', class { set src(_) { this.onload?.(); } });
  try {
    await import('../features/home/chronicle.js');
    expect(grid.cards).toHaveLength(5);
    expect(dbJson.mock.calls.flat().join(' ')).not.toContain('arcane-news-square-');
    const lead = grid.firstElementChild;
    expect(lead.classList.contains('chronicle-news-square')).toBe(false);
    viewport.matches = true;
    viewport.change({ matches: true });
    await vi.waitFor(() => expect(lead.classList.contains('chronicle-news-square')).toBe(true));
    expect(grid.firstElementChild).toBe(lead);
    expect(lead.style.setProperty.mock.calls[0][1]).toContain(key);
    lead.click();
    expect(dialog.showModal).toHaveBeenCalledOnce();
    expect(dialogNodes.h2.textContent).toBe(leadStory.title);
  } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
});
