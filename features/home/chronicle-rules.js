// The same authenticated rule rows supply the cover, artwork and article.
export function ruleStories(skills = [], spells = []) {
  const skillStories = (skills || []).filter(row => row?.id && row.name?.trim()).map(row => ({
    id: row.id, category: 'Färdigheter', title: row.name.trim(),
    deck: row.news_ingress?.trim() || '', skillNews: row.id, rule: row,
  }));
  const spellStories = (spells || []).filter(row => row?.spell_key && row.name?.trim()).map(row => ({
    id: row.spell_key, category: 'Besvärjelser', title: row.name.trim(),
    deck: row.news_ingress?.trim() || '', spellNews: true, rule: row,
  }));
  return [...skillStories, ...spellStories];
}

export function ruleFacts(story, schools = []) {
  const row = story.rule;
  if (story.skillNews) return [
    ['Typ', row.type], ['Expertkategori', row.expert_category], ['Grundegenskap', row.base_attribute],
    ['Kostnad', row.cost], ['BC', row.bc],
  ];
  const types = [row.kvick && 'Kvick (K)', row.fysisk && 'Fysisk (F)', row.ritual && 'Ritual (R)'];
  return [
    ['Magiskola', schools.find(s => s.id === row.school_id)?.name ?? row.school_id],
    ['Skolvärde', row.school_value], ['Räckvidd', row.range_text], ['Varaktighet', row.duration_text],
    ['PSY / EG', row.psy_cost_text],
    ['Mål', ({combatant:'Kombattant', hexagon:'Hexagon', other:'Övrig'})[row.target_type]],
    ['Måldetalj', row.target_text], ['Typ', types.filter(Boolean).join(', ')],
  ];
}
