import { describe, expect, it } from 'vitest';
import { activeNewsDesks, newsEdition, stockholmNewsDay } from '../features/home/chronicle-selection.js';
import { stories } from '../features/home/chronicle-issue.js';

const weapons = [{ id: 'weapon-1', category: 'Vapen' }, { id: 'weapon-2', category: 'Vapen' }];

describe('current ARCANE NEWS desks', () => {
  it('covers exactly five separate desks, stable for each campaign and day, with every desk able to lead', () => {
    const leaders = new Set();
    let previous = new Map();
    for (let day = 20787; day < 20822; day++) {
      const issue = newsEdition(stories, weapons, 'fixture-campaign', day);
      expect(issue).toHaveLength(5);
      expect(new Set(issue.map(s => s.category))).toEqual(new Set(activeNewsDesks));
      expect(newsEdition(stories.toReversed(), weapons.toReversed(), 'fixture-campaign', day)).toEqual(issue);
      for (const card of issue) {
        if (previous.has(card.category) && card.category !== 'Utmärkelser') {
          expect(card.id).not.toBe(previous.get(card.category));
        }
      }
      previous = new Map(issue.map(card => [card.category, card.id]));
      leaders.add(issue[0].category);
    }
    expect(leaders).toEqual(new Set(activeNewsDesks));
  });

  it('changes at Sweden midnight including summer time, not UTC midnight', () => {
    for (const [before, after] of [
      ['2026-12-03T22:59:59Z', '2026-12-03T23:00:00Z'],
      ['2026-06-03T21:59:59Z', '2026-06-03T22:00:00Z'],
    ]) {
      const d = stockholmNewsDay(new Date(before));
      expect(stockholmNewsDay(new Date(after))).toBe(d + 1);
      expect(stockholmNewsDay(new Date(Date.parse(after) + 3600000))).toBe(d + 1);
    }
  });

  it('retains the paused material in the library and does not replace a missing desk with it', () => {
    expect(stories.some(s => s.category === 'Ereb Altor')).toBe(true);
    expect(stories.some(s => s.category === 'Platser')).toBe(true);
    const limited = stories.filter(s => s.category !== 'Utmärkelser');
    const cards = newsEdition(limited, weapons, 'campaign', 20787);
    expect(cards).toHaveLength(4);
    expect(cards.map(s => s.category).sort()).toEqual(['Besvärjelser', 'Färdigheter', 'Personer', 'Vapen']);
  });

  it('uses the corrected Antimagi copy in ordinary editions', () => {
    const story = [20787, 20788].flatMap(day => newsEdition(stories, weapons, null, day)).find(card => card.id === 'antimagi');
    expect(story.deck).toBe('Antimagi upphäver annan magi.');
    expect(story.body.join(' ')).toContain('skickas inte tillbaka');
  });
});
