import { stories } from './chronicle-issue.js';
import { newsEdition, weaponSeed, leadBackground, squareKeys } from './chronicle-selection.js';
import { weaponStories, weaponImageUrl, weaponRuleId, weaponStatColumns, weaponStats } from './chronicle-weapons.js';
import { verifiedHonorImageUrl } from '../honors/honors-image-resolver.js';

const grid = document.getElementById('chronicleGrid');
const dialog = document.getElementById('arcaneChronicleDialog');
const login = document.getElementById('loginScreen');
let issueKey, request = 0;
const newsKeys = {
  'Personer':'personer', 'Rollpersoner':'personer', 'Ereb Altor':'spelvarlden', 'Platser':'spelvarlden',
  'Besvärjelser':'besvarjelser', 'Färdigheter':'fardigheter',
  'Utmärkelser':'utmarkelser', 'Vapen':'vapen'
};
const desktop = window.matchMedia?.('(min-width: 901px)');
const newsAssets = new Map();
// Design review only. The normal edition selector and spell cards stay unchanged.
const previewMode = new URLSearchParams(location.search).get('spell-news-preview');
const pilots = {
  antimagi: {
    title: 'När magin slocknar', leadTitle: 'Antimagi', bannerTitle: 'Antimagi', bannerDeck: 'Förbannelsen bröts.',
    deck: 'Antimagi upphäver annan magi.',
    body: ['När Antimagi upphäver en besvärjelse upphör dess verkan. Magin skickas inte tillbaka till den som kastade den.'],
    legend: 'Lyktan vid södra porten',
    tale: 'När budbäraren nådde södra porten i Kandra väntade Serenya Eldslöja vid bron. Hon upphävde förbannelsen. Lyktan fladdrade till, men budbäraren kom över bron.'
  },
  morkervag: {
    title: 'I utkanten av ljuskäglan', leadTitle: 'Mörkerväg', bannerTitle: 'Mörkerväg', bannerDeck: 'I skuggan gick de fria.',
    legend: 'Vakten som såg åt fel håll',
    tale: 'På natten då valven under Kandra spärrades av lade Odran Stjärnfall Mörkerväg över sin följeslagare. Han väntade i en nisch tills vaktens lykta gled förbi. Först när muren åter låg i mörker tog han de sista stegen mot trappan.'
  }
};
const previewSpell = previewMode === 'lead' || previewMode === 'banner' ? 'antimagi' :
  previewMode === 'morkervag' ? 'morkervag' : '';
const skillPreview = new URLSearchParams(location.search).get('skill-news-preview') === 'spara';
const skillPilot = {
  title: 'Spåra',
  deck: 'Det sista spåret berättade en annan historia.',
  bannerDeck: 'Avtrycket gav svaret.',
  description: 'Spåra hjälper dig att upptäcka och följa spår efter människor och djur. Underlag, väder och spårens ålder avgör hur lätta de är att läsa.',
  legend: 'Fotspåret vid färjeläget',
  tale: 'Sällskapet trodde att kuriren hade tagit färjan från Kandra. Men under bryggan hittade Caelion Dimmspår ett avtryck av den lagade stöveln, med tån vänd uppströms. Han följde strandkanten i stället. Kuriren satt ännu under alarna med brevet innanför rocken.'
};
let skillSquare;
function skillIllustration() {
  if (!skillSquare) {
    const pending = Promise.resolve().then(() => window.dbJson(
      'rule_skills?select=id,illustration_path&id=eq.spara&limit=1'
    )).then(async rows => {
      const row = rows?.[0];
      const path = row?.illustration_path;
      if (row?.id !== 'spara' || !window.aleaSkillArt?.validPath(path, row.id, 'illustration')) {
        throw Error('Spåras kvadratiska illustration saknas');
      }
      const response = await mapStorageFetch('object/alea-skill-art/' + path.split('/').map(encodeURIComponent).join('/'), {method:'GET'});
      if (!response.ok) throw Error('Spåras illustration kunde inte hämtas');
      const blob = await response.blob();
      if (!blob.size || !blob.type.startsWith('image/')) throw Error('Ogiltig illustration');
      return URL.createObjectURL(blob);
    });
    skillSquare = pending;
    pending.catch(() => { if (skillSquare === pending) skillSquare = undefined; });
  }
  return skillSquare;
}
function readSkillPilot(image, text, serial) {
  const technique = node('section', '');
  technique.append(node('h3', 'Att läsa ett spår'), node('p', skillPilot.description));
  const lore = node('section', '');
  lore.className = 'chronicle-ereb-story';
  lore.append(node('small', 'Berättelse från Ereb Altor'), node('h3', skillPilot.legend), node('p', skillPilot.tale));
  text.replaceChildren(node('strong', skillPilot.deck), technique, lore);
  void skillIllustration().then(async url => {
    const ready = new Image();
    ready.src = url;
    await ready.decode();
    if (openedArticle !== serial || !dialog.open) return;
    image.src = url;
    image.hidden = false;
  }).catch(error => {
    if (openedArticle === serial) console.warn('Skill news preview art could not load.', error);
  });
}
const spellRows = new Map();
function pilotRow(key) {
  if (!spellRows.has(key)) {
    const pending = Promise.resolve().then(() => window.dbJson(
      'rule_spells?select=spell_key,illustration_path,illustration_wide_path,cutout_path,range_text,duration_text,psy_cost_text&spell_key=eq.' + encodeURIComponent(key) + '&limit=1'
    )).then(rows => {
      if (rows?.[0]?.spell_key !== key) throw Error('Besvärjelsen saknas');
      return rows[0];
    });
    spellRows.set(key, pending);
    pending.catch(() => spellRows.delete(key));
  }
  return spellRows.get(key);
}
async function pilotImage(image, key, kind, isCurrent) {
  try {
    const row = await pilotRow(key);
    const art = window.aleaSpellArt;
    const {path} = art.artFor(row, kind);
    const url = await art.resolveUrl(path);
    if (!url || !isCurrent()) return;
    const ready = new Image();
    ready.src = url;
    await ready.decode();
    if (!isCurrent()) return;
    image.src = url;
    image.hidden = false;
    image.closest('.chronicle-spell-card')?.classList.add('chronicle-spell-art-ready');
  } catch (error) {
    if (isCurrent()) console.warn('Spell news preview art could not load.', error);
  }
}
let openedArticle = 0;
function readPilot(story, image, text, serial) {
  const pilot = pilots[story.id];
  const facts = node('section', '');
  facts.className = 'chronicle-weapon-facts';
  const values = node('div', 'Hämtar grundvärden …');
  values.setAttribute('aria-live', 'polite');
  facts.append(node('h3', 'Grundvärden i spelet'), values);
  const lore = node('section', '');
  lore.className = 'chronicle-ereb-story';
  lore.append(node('small', 'Berättelse från Ereb Altor'), node('h3', pilot.legend), node('p', pilot.tale));
  text.replaceChildren(node('strong', story.deck), node('p', story.body[0]), facts, lore);
  void pilotRow(story.id).then(row => {
    if (openedArticle !== serial) return;
    const list = node('dl', '');
    for (const [label, value] of [['Räckvidd', row.range_text], ['Varaktighet', row.duration_text], ['Kostnad', row.psy_cost_text]]) {
      if (!value) continue;
      const pair = node('div', '');
      pair.append(node('dt', label), node('dd', value));
      list.append(pair);
    }
    values.replaceChildren(list);
  }).catch(() => { if (openedArticle === serial) values.textContent = 'Grundvärdena kunde inte hämtas.'; });
  void pilotImage(image, story.id, 'illustration', () => openedArticle === serial && dialog.open);
}
function pilotEdition(cards) {
  const spell = stories.find(story => story.id === previewSpell);
  const skill = skillPreview ? stories.find(story => story.id === 'Spåra') : null;
  const next = cards.filter(story => story.category !== spell?.category && story.category !== skill?.category);
  if (spell) next.splice(previewMode === 'lead' ? 0 : 1, 0, {...spell, ...pilots[spell.id], spellPilot: true});
  if (skill) next.splice(spell && previewMode !== 'lead' ? 2 : 1, 0, {...skill, ...skillPilot, skillPilot: true});
  // Preserve both pilot desks and the reserved weapon slot.
  while (next.length > 5) {
    const removable = next.findLastIndex(story => !story.spellPilot && !story.skillPilot && !story.weapon_image_path);
    if (removable < 0) break;
    next.splice(removable, 1);
  }
  return next;
}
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
        button.dataset.newsDesk = key;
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
function setArticleImage(image, story, src) {
  image.hidden = !src;
  image.alt = story.weapon_image_path ? story.title : '';
  if (src) image.src = src;
  else image.removeAttribute('src');
}
function weaponFacts(story) {
  const box = node('section', '');
  box.className = 'chronicle-weapon-facts';
  const content = node('div', '');
  content.setAttribute('aria-live', 'polite');
  content.append(node('p', 'Hämtar grundvärden …'));
  box.append(node('h3', 'Grundvärden i spelet'), content);
  const id = weaponRuleId(story);
  const missing = () => content.replaceChildren(node('p', 'Grundvärdena kunde inte hämtas.'));
  if (!id) { missing(); return box; }
  void Promise.resolve().then(() => window.dbJson(
    'rule_weapons?select=' + weaponStatColumns + '&id=eq.' + encodeURIComponent(id) + '&limit=1'
  )).then(rows => {
    if (!box.isConnected) return;
    const values = rows?.[0]?.id === id ? weaponStats(rows[0]) : [];
    if (!values.length) { missing(); return; }
    const list = node('dl', '');
    for (const [label, value] of values) {
      const pair = node('div', '');
      pair.append(node('dt', label), node('dd', value));
      list.append(pair);
    }
    content.replaceChildren(list);
  }).catch(() => { if (box.isConnected) missing(); });
  return box;
}
function read(story, src) {
  const isWeapon = Boolean(story.weapon_image_path);
  const serial = ++openedArticle;
  dialog.classList.toggle('chronicle-spell-reader', Boolean(story.spellPilot));
  dialog.classList.toggle('chronicle-skill-reader', Boolean(story.skillPilot));
  dialog.classList?.toggle('chronicle-weapon-reader', isWeapon);
  const illustration = dialog.querySelector('img');
  if ((isWeapon || story.spellPilot || story.skillPilot) && !illustration.parentElement.classList.contains('chronicle-armory-stage')) {
    const stage = node('div', '');
    stage.className = 'chronicle-armory-stage';
    illustration.before(stage);
    stage.append(illustration);
  }
  setArticleImage(illustration, story, story.spellPilot || story.skillPilot ? '' : src);
  if (story.spellPilot) illustration.alt = 'Illustration: ' + (story.id === 'antimagi' ? 'Antimagi' : 'Mörkerväg');
  if (story.skillPilot) illustration.alt = 'Illustration: Spåra';
  dialog.querySelector('small').textContent = isWeapon ? 'Arcane News · Vapen' : story.spellPilot || story.skillPilot ? 'Arcane News · ' + story.category : story.category;
  dialog.querySelector('h2').textContent = story.title;
  const text = dialog.querySelector('.chronicle-text');
  if (story.spellPilot) readPilot(story, illustration, text, serial);
  else if (story.skillPilot) readSkillPilot(illustration, text, serial);
  else if (isWeapon) {
    text.replaceChildren(node('strong', story.deck), weaponFacts(story));
    for (const [kind, heading, content] of [
      ['description', 'Vapnet', story.description], ['history', 'Historia i vår värld', story.history],
      ['legend', story.legendTitle, story.legend],
    ]) {
      const section = node('section', '');
      if (kind === 'legend') {
        section.className = 'chronicle-ereb-story';
        section.append(node('small', 'Ereb Altor'));
      }
      section.append(node('h3', heading), node('p', content));
      if (kind === 'history' && story.source) {
        const [label, href] = story.source;
        const link = node('a', label);
        link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer';
        section.append(link);
      }
      text.append(section);
    }
  } else text.replaceChildren(node('strong', story.deck), ...story.body.map(p => node('p', p)));
  dialog.showModal();
}
function render(session, campaign) {
  const seed = weaponSeed(campaign, session);
  if (seed === issueKey) return;
  issueKey = seed;
  const edition = newsEdition(stories, weaponStories, session, seed);
  const cards = (previewSpell || skillPreview ? pilotEdition(edition) : edition).map((story, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    const isWeapon = Boolean(story.weapon_image_path);
    button.className = isWeapon ? 'chronicle-card chronicle-weapon-card' : 'chronicle-card';
    if (story.spellPilot) {
      button.classList.add('chronicle-spell-card');
      button.dataset.spellNews = story.id;
    }
    if (story.skillPilot) button.classList.add('chronicle-skill-card');
    if (['arcane-banner-skymning', 'arcane-trophy-room-v2.2'].includes(story.id)) button.dataset.landscape = '';
    button.setAttribute('aria-haspopup', 'dialog');
    const src = isWeapon ? weaponImageUrl(story) : verifiedHonorImageUrl(story);
    const image = document.createElement('img');
    setArticleImage(image, story, src);
    image.alt = '';
    const copy = document.createElement('span');
    copy.className = 'chronicle-copy';
    const teaser = index > 0 ? (story.bannerDeck ?? story.deck) : story.deck;
    copy.append(node('small', story.category), node('strong', (index > 0 ? story.bannerTitle : story.leadTitle) ?? story.title), node('span', teaser));
    if (story.spellPilot) {
      const art = node('span', '');
      art.className = 'chronicle-spell-art';
      art.setAttribute('aria-hidden', 'true');
      art.append(image);
      button.append(art, copy);
      void pilotImage(image, story.id, index === 0 ? 'wide' : 'cutout', () => button.isConnected);
    } else if (isWeapon && index > 0) {
      const detail = node('span', '');
      detail.className = 'chronicle-weapon-detail';
      detail.setAttribute('aria-hidden', 'true');
      detail.append(image);
      button.append(detail, copy);
    } else button.append(image, copy);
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
  if (previewSpell || skillPreview) { render(null, 'news-design-preview'); return; }
  const campaign = typeof centralCampaignId === 'undefined' ? null : centralCampaignId;
  if (issueKey === undefined || !campaign) render(null, campaign);
  if (!campaign) return;
  try {
    const rows = await window.dbJson('game_sessions?campaign_id=eq.' + encodeURIComponent(campaign) +
      '&status=in.(active,paused)&select=id&order=started_at.desc,id.asc&limit=1');
    if (token === request && campaign === centralCampaignId) render(rows[0]?.id || null, campaign);
  } catch (error) {
    if (token === request && campaign === centralCampaignId && issueKey?.split('/')[0] !== campaign) render(null, campaign);
    console.warn('Spelmötet för Arcane Chronicle kunde inte läsas.', error);
  }
}
window.aleaRefreshChronicleEdition = refresh;
new MutationObserver(refresh).observe(login, { attributes: true, attributeFilter: ['class'] });
new MutationObserver(() => {
  if (!document.getElementById('landing').classList.contains('hidden')) void refresh();
}).observe(document.getElementById('landing'), { attributes: true, attributeFilter: ['class'] });
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
void refresh();
