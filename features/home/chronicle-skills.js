const editorialIds = new Map([
  ['spara', 'Spåra'],
  ['grottorientering', 'Grottorientering'],
]);
const missingDescription = 'Ingen beskrivning är inlagd.';

function teaser(description) {
  const text = description.replace(/\s+/gu, ' ');
  const sentence = text.match(/^.+?[.!?](?= |$)/u)?.[0] ?? text;
  if (sentence.length <= 110) return sentence;
  const prefix = sentence.slice(0, 109);
  const space = prefix.lastIndexOf(' ');
  return (space > 70 ? prefix.slice(0, space) : prefix) + '…';
}

export function storiesWithSkillRegistry(stories, skills) {
  // While the registry is unavailable, keep only the reviewed fallback stories.
  if (!Array.isArray(skills)) return stories;
  const editorial = new Map(stories.filter(story => story.category === 'Färdigheter').map(story => [story.id, story]));
  const registered = new Map();
  for (const row of skills) {
    if (typeof row?.id !== 'string' || !row.id || typeof row.name !== 'string' || !row.name.trim()) continue;
    const name = row.name.trim();
    const description = typeof row.description === 'string' ? row.description.trim() : '';
    const special = editorial.get(editorialIds.get(row.id));
    registered.set(row.id, {
      ...special,
      id: row.id,
      category: 'Färdigheter',
      title: name,
      deck: description ? teaser(description) : special?.deck ?? 'Ur färdighetsregistret.',
      body: special?.body ?? [],
      registrySkill: {
        id: row.id,
        description: description || missingDescription,
        icon_path: row.icon_path,
        illustration_path: row.illustration_path,
      },
    });
  }
  return [...stories.filter(story => story.category !== 'Färdigheter'), ...registered.values()];
}
