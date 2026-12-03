// Sort by a session-specific score, then take distinct subjects before repeats.
function score(seed, id) {
  let hash = 2166136261;
  for (const char of seed + '/' + id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash ^= hash >>> 16;
  return Math.imul(hash, 2246822507) >>> 0;
}

export function edition(stories, session) {
  const ranked = session ? [...stories].sort((a, b) =>
    score(session, a.id) - score(session, b.id) || a.id.localeCompare(b.id, 'sv')) : stories;
  const seen = new Set();
  const first = [], rest = [];
  for (const story of ranked) {
    (seen.has(story.category) ? rest : first).push(story);
    seen.add(story.category);
  }
  return first.concat(rest).slice(0, 5);
}

export const squareKeys = Object.freeze(['demoner', 'drakar', 'skatt']);

export function leadBackground(storyId) {
  // Stable across reloads and independent of the story's desk/category.
  return squareKeys[score('arcane-news-square', storyId) % squareKeys.length];
}

// One weapon slot in each issue. Its selection is separate so 60 weapon
// articles cannot crowd the four other desks out of the issue.
export function weaponSeed(campaign, session, day = new Date().toISOString().slice(0, 10)) {
  return (campaign || 'hall') + '/' + (session ? 'session-' + session : 'day-' + day);
}

export function weaponEdition(stories, weapons, session, seed) {
  const rankedWeapons = [...weapons].sort((a, b) =>
    score(seed, a.id) - score(seed, b.id) || a.id.localeCompare(b.id, 'sv'));
  const weapon = rankedWeapons[0];
  const otherStories = stories.filter(s => s.category !== 'Vapen');
  if (!weapon) return edition(otherStories, session);
  const marker = { id: 'arcane-weapon-desk', category: 'Vapen' };
  const ranked = edition([...otherStories, marker], session);
  const slot = ranked.findIndex(s => s === marker);
  if (slot >= 0) ranked[slot] = weapon;
  else if (ranked.length === 5) ranked[4] = weapon;
  else ranked.push(weapon);
  return ranked;
}


// Keep paused desks in the story catalogue. Each active desk gets at most one
// card; headline position and stories still follow the existing edition seed.
export const activeNewsDesks = Object.freeze(['Personer', 'Vapen', 'Besvärjelser', 'Färdigheter', 'Utmärkelser']);

export function newsEdition(stories, weapons, session, seed) {
  const available = stories.flatMap(story => {
    const category = story.category === 'Rollpersoner' ? 'Personer' : story.category;
    if (!activeNewsDesks.includes(category) || category === 'Vapen') return [];
    return [category === story.category ? story : { ...story, category }];
  });
  const selected = weaponEdition(available, weapons, session, seed);
  const seen = new Set();
  return selected.filter(story => {
    if (seen.has(story.category)) return false;
    seen.add(story.category);
    return true;
  });
}
