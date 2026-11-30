const renderer = window.ArcaneAwardRenderer;
const registry = await fetch('./assets.json').then(response => response.json());
const base = 'https://wkiuyklzzroavclnsxna.supabase.co/storage/v1/object/public/alea-hermes-public/';
const urlFor = key => registry[key] && base + registry[key];
const motif = Object.keys(registry).find(key => key.startsWith('arcane-honor-definition-'));
const accent = await renderer.accentFor(null, urlFor(motif));
function tile(section, label) {
  const box = document.createElement('figure');
  const art = document.createElement('div');
  art.className = 'art';
  const caption = document.createElement('figcaption');
  caption.textContent = label;
  box.append(art, caption);
  document.getElementById(section).append(box);
  return art;
}
for (const tier of renderer.AWARD_TIERS) {
  const art = tile('awards', renderer.TIER_LABELS[tier]);
  renderer.mountAward(art, renderer.awardRenderLayers(motif, tier, accent), urlFor, 'Förödande slag');
}
for (const level of [1, 2, 3]) {
  const art = tile('badges', 'Nivå ' + level);
  art.parentNode.className = 'badge';
  const stars = document.createElement('span');
  renderer.mountStars(stars, level, urlFor(renderer.STAR_KEY));
  const image = document.createElement('img');
  image.className = 'motif';
  image.src = urlFor('arcane-map-crossed-swords');
  image.alt = 'Kurirens öga';
  art.append(stars, image);
}
try {
  await Promise.all([...document.images].map(image => image.decode()));
} catch {
  const error = document.querySelector('[role=alert]');
  error.hidden = false;
  error.textContent = 'En eller flera HERMES-bilder kunde inte hämtas.';
}
