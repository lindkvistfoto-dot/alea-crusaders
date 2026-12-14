import { stories as editorialStories } from '../../features/home/chronicle-issue.js';
import { ruleStories } from '../../features/home/chronicle-rules.js';

export const skills = ['Spåra', 'Grottorientering'].map(name => ({
  id: name.toLowerCase(), name, news_ingress: 'Kort färdighetsingress.', description: 'Hela färdighetstexten.',
}));
export const spells = ['antimagi', 'morkervag'].map(spell_key => ({
  spell_key, name: spell_key.toUpperCase(), news_ingress: 'Kort magiingress.', description: 'Hela besvärjelsetexten.',
}));
export const stories = [...editorialStories, ...ruleStories(skills, spells)];
