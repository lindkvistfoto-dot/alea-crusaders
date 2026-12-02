import { stories } from './chronicle-issue.js';
import { edition, leadBackground, squareKeys } from './chronicle-selection.js';
import { verifiedHonorImageUrl } from '../honors/honors-image-resolver.js';

const grid = document.getElementById('chronicleGrid');
const dialog = document.getElementById('arcaneChronicleDialog');
const login = document.getElementById('loginScreen');
let issueKey, request = 0;
const newsKeys = {
  'Rollpersoner':'personer', 'Ereb Altor':'spelvarlden', 'Platser':'spelvarlden',
  'Besvärjelser':'besvarjelser', 'Färdigheter':'fardigheter',
  'Utmärkelser':'utmarkelser', 'Vapen':'vapen'
};
const desktop = window.matchMedia?.('(min-width: 901px)');
const newsAssets = new Map();
function loadNewsAssets(square) {
  if (!newsAssets.has(square)) {
    const keys = square ? squareKeys.map(key => 'arcane-news-square-' + key) :
      [...new Set(Object.values(newsKeys))].map(key => 'arcane-news-' + key);
    const pending = Promise.resolve().then(() => window.dbJson(
      'arcane_system_assets?select=asset_key,asset_path&asset_key=in.(' + keys.join(',') + ')'
    )).then(rows => new Map((Array.isArray(rows) ? rows : []).filter(row =>
      keys.includes(row.asset_key) && typeof row.asset_path === 'string' &&
      row.asset_path.startsWith('hermes/system-asset/' + row.asset_key + '/') &&
      /\/[a-f0-9]{64}\.webp$/.test(row.asset_path)
    ).map(row => [row.asset_key, verifiedHonorImageUrl(row)]))).catch(error => {
      newsAssets.delete(square);
      console.warn('ARCANE NEWS backgrounds unavailable', error);
      return new Map();
    });
    newsAssets.set(square, pending);
  }
  return newsAssets.get(square);
}
function applyNewsBackground(button, key, square = false) {
  if (!key) return;
  void loadNewsAssets(square).then(assets => {
    const url = assets.get('arcane-news-' + (square ? 'square-' : '') + key);
    if (!url || !button.isConnected) return;
    const image = new Image();
    image.onload = () => {
      if (!button.isConnected) return;
      button.style.setProperty('--chronicle-news-background', 'url("' + url + '")');
      if (square) {
        button.dataset.newsSquare = key;
        button.classList.add('chronicle-news-square');
      } else {
        button.classList.add('chronicle-news-themed');
      }
    };
    image.src = url;
  });
}
function node(tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}
function read(story, src) {
  dialog.querySelector('img').src = src;
  dialog.querySelector('small').textContent = story.category;
  dialog.querySelector('h2').textContent = story.title;
  dialog.querySelector('.chronicle-text').replaceChildren(node('strong', story.deck), ...story.body.map(p => node('p', p)));
  dialog.showModal();
}
function render(session) {
  if (session === issueKey) return;
  issueKey = session;
  const cards = edition(stories, session).map((story, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chronicle-card';
    if (['arcane-banner-skymning', 'arcane-trophy-room-v2.2'].includes(story.id)) button.dataset.landscape = '';
    button.setAttribute('aria-haspopup', 'dialog');
    const src = verifiedHonorImageUrl(story);
    const image = document.createElement('img');
    image.src = src;
    image.alt = '';
    const copy = document.createElement('span');
    copy.className = 'chronicle-copy';
    copy.append(node('small', story.category), node('strong', story.title), node('span', story.deck));
    button.append(image, copy);
    if (index > 0) applyNewsBackground(button, newsKeys[story.category]);
    else {
      button.dataset.newsLead = story.id;
      if (desktop?.matches) applyNewsBackground(button, leadBackground(story.id), true);
    }
    button.addEventListener('click', () => read(story, src));
    return button;
  });
  grid.replaceChildren(...cards);
}
desktop?.addEventListener('change', event => {
  const button = grid.firstElementChild;
  if (event.matches && button?.dataset.newsLead && !button.dataset.newsSquare) {
    applyNewsBackground(button, leadBackground(button.dataset.newsLead), true);
  }
});
dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

async function refresh() {
  const token = ++request;
  if (!login.classList.contains('hidden')) {
    if (dialog.open) dialog.close();
    issueKey = undefined;
    grid.replaceChildren();
    return;
  }
  if (issueKey === undefined) render(null);
  if (typeof centralCampaignId === 'undefined' || !centralCampaignId) return;
  const campaign = centralCampaignId;
  try {
    const rows = await window.dbJson('game_sessions?campaign_id=eq.' + encodeURIComponent(campaign) +
      '&status=in.(active,paused)&select=id&order=started_at.desc,id.asc&limit=1');
    if (token === request && campaign === centralCampaignId) render(rows[0]?.id || null);
  } catch (error) { console.warn('Spelmötet för Arcane Chronicle kunde inte läsas.', error); }
}
window.aleaRefreshChronicleEdition = refresh;
new MutationObserver(refresh).observe(login, { attributes: true, attributeFilter: ['class'] });
new MutationObserver(() => {
  if (!document.getElementById('landing').classList.contains('hidden')) void refresh();
}).observe(document.getElementById('landing'), { attributes: true, attributeFilter: ['class'] });
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
void refresh();
