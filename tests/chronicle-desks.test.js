import { describe, expect, it } from 'vitest';
import { activeNewsDesks, newsEdition, weaponSeed } from '../features/home/chronicle-selection.js';
import { stories } from '../features/home/chronicle-issue.js';

const weapons = [{ id: 'weapon-1', category: 'Vapen' }, { id: 'weapon-2', category: 'Vapen' }];

describe('current ARCANE NEWS desks', () => {
  it('covers exactly five separate desks, including on the no-session edition', () => {
    const sessions = [null, ...Array.from({ length: 64 }, (_, i) => 'fixture-' + i)];
    const leaders = new Set();
    for (const session of sessions) {
      const seed = weaponSeed('fixture-campaign', session, '2026-12-03');
      const issue = newsEdition(stories, weapons, session, seed);
      expect(issue).toHaveLength(5);
      expect(new Set(issue.map(s => s.category))).toEqual(new Set(activeNewsDesks));
      expect(newsEdition(stories, weapons, session, seed)).toEqual(issue);
      leaders.add(issue[0].category);
    }
    expect(leaders.size).toBeGreaterThan(1);
  });

  it('retains the paused material in the library and does not replace a missing desk with it', () => {
    expect(stories.some(s => s.category === 'Ereb Altor')).toBe(true);
    expect(stories.some(s => s.category === 'Platser')).toBe(true);
    const limited = stories.filter(s => s.category !== 'Utmärkelser');
    const cards = newsEdition(limited, weapons, 'session', 'fixture');
    expect(cards).toHaveLength(4);
    expect(cards.map(s => s.category).sort()).toEqual(['Besvärjelser', 'Färdigheter', 'Personer', 'Vapen']);
  });

  it('uses the corrected Antimagi copy in ordinary editions', () => {
    const story = newsEdition(stories, weapons, null, 'fixture').find(card => card.id === 'antimagi');
    expect(story.deck).toBe('Antimagi upphäver annan magi.');
    expect(story.body.join(' ')).toContain('skickas inte tillbaka');
  });
});
