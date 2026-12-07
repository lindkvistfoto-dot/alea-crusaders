// Score against a campaign/desk seed to obtain a stable shuffled order.
function score(seed, id) {
  let hash = 2166136261;
  for (const char of seed + '/' + id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash ^= hash >>> 16;
  return Math.imul(hash, 2246822507) >>> 0;
}
const seededOrder = (items, seed, id) => [...items].sort((a, b) =>
  score(seed, id(a)) - score(seed, id(b)) || id(a).localeCompare(id(b), 'sv'));
const dayMs = 86_400_000;
const stockholm = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function stockholmNewsDay(now = new Date()) {
  const { year, month, day } = Object.fromEntries(
    stockholm.formatToParts(now).map(({ type, value }) => [type, value])
  );
  return Date.UTC(Number(year), Number(month) - 1, Number(day)) / dayMs;
}

export const squareKeys = Object.freeze(['demoner', 'drakar', 'skatt']);
export function leadBackground(storyId) {
  return squareKeys[score('arcane-news-square', storyId) % squareKeys.length];
}

// Paused desks remain in the catalogue. Runtime expansion requires reviewed,
// player-facing articles; rules rows and raw artwork are not articles.
export const activeNewsDesks = Object.freeze(['Personer', 'Vapen', 'Besvärjelser', 'Färdigheter', 'Utmärkelser']);
const cycleIndex = (day, length) => ((day % length) + length) % length;

export function newsEdition(stories, weapons, campaign, day = stockholmNewsDay(), reviewedCharacterIds = new Set()) {
  const seed = ['arcane-news-daily-v1', campaign ?? 'hall'].join('/');
  const pools = new Map(activeNewsDesks.map(desk => [desk, []]));
  for (const story of stories) {
    if(story.requiresCharacterNews&&!reviewedCharacterIds.has(story.id))continue;
    const category = story.category === 'Rollpersoner' ? 'Personer' : story.category;
    if (category !== 'Vapen' && pools.has(category)) {
      pools.get(category).push(category === story.category ? story : { ...story, category });
    }
  }
  pools.set('Vapen', weapons.filter(story => story.category === 'Vapen'));
  const published = activeNewsDesks.filter(desk => pools.get(desk).length);
  if (!published.length) return [];
  const leadOrder = seededOrder(published, seed + '/lead', desk => desk);
  const lead = leadOrder[cycleIndex(day, leadOrder.length)];
  // Move through each campaign-shuffled roster one item per calendar day.
  // This reaches every article before repeating and avoids adjacent repeats,
  // even when we wrap to the start, as long as the desk has two articles.
  return [lead, ...published.filter(desk => desk !== lead)].map(desk => {
    const bag = seededOrder(pools.get(desk), seed + '/desk/' + desk, story => story.id);
    return bag[cycleIndex(day, bag.length)];
  });
}
