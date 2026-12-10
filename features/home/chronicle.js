import { stories } from './chronicle-issue.js';
import { storiesWithSkillRegistry } from './chronicle-skills.js';
import { newsEdition, stockholmNewsDay, leadBackground, squareKeys } from './chronicle-selection.js';
import { personArt, personNews } from './chronicle-person-art.js';
import { weaponStories, weaponImageUrl, weaponRuleId, weaponStatColumns, weaponStats } from './chronicle-weapons.js';
import { verifiedHonorImageUrl } from '../honors/honors-image-resolver.js';

const grid = document.getElementById('chronicleGrid');
const dialog = document.getElementById('arcaneChronicleDialog');
const login = document.getElementById('loginScreen');
let issueDay, issueCampaign, issueAccount, issueRequiredStories, issueSkillRows, readerPerson;
const portraitCards = new Map();
const newsKeys = {
  'Personer':'personer', 'Rollpersoner':'personer', 'Ereb Altor':'spelvarlden', 'Platser':'spelvarlden',
  'Besvärjelser':'besvarjelser', 'Färdigheter':'fardigheter',
  'Utmärkelser':'utmarkelser', 'Vapen':'vapen'
};
const newsAssets = new Map();
// Editorial details for the stories in the current spell catalogue.
const spellArticles = {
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
const trackingArticle = {
  title: 'Spåra',
  deck: 'Det sista spåret berättade en annan historia.',
  bannerDeck: 'Avtrycket gav svaret.',
  description: 'Spåra hjälper dig att upptäcka och följa spår efter människor och djur. Underlag, väder och spårens ålder avgör hur lätta de är att läsa.',
  legend: 'Fotspåret vid färjeläget',
  tale: 'Sällskapet trodde att kuriren hade tagit färjan från Kandra. Men under bryggan hittade Caelion Dimmspår ett avtryck av den lagade stöveln, med tån vänd uppströms. Han följde strandkanten i stället. Kuriren satt ännu under alarna med brevet innanför rocken.'
};
const skillKeys = { 'Spåra': 'spara', 'Grottorientering': 'grottorientering' };
async function loadSkillImage(image, row, kind, isCurrent) {
  const path = row[kind === 'icon' ? 'icon_path' : 'illustration_path'];
  if (!window.aleaSkillArt?.validPath?.(path, row.id, kind) || typeof mapStorageFetch !== 'function') return;
  const bucket = kind === 'icon' && path.startsWith('hermes/skill/') ? 'alea-hermes-public' : 'alea-skill-art';
  let url;
  try {
    const response = await mapStorageFetch('object/' + bucket + '/' + path.split('/').map(encodeURIComponent).join('/'), {method:'GET'});
    if (!response.ok || !isCurrent()) return;
    const blob = await response.blob();
    if (!blob.size || !['image/png', 'image/jpeg', 'image/webp'].includes(blob.type) || !isCurrent()) return;
    url = URL.createObjectURL(blob);
    const ready = new Image();
    ready.src = url;
    await ready.decode();
    if (!isCurrent()) return;
    image.src = url;
    image.hidden = false;
    await image.decode();
  } catch {
    // Keep the reviewed fallback image or the category frame.
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
function readSkill(story, image, text, serial) {
  const row = story.registrySkill;
  if (story.skillNews === 'spara') {
    const technique = node('section', '');
    technique.append(node('h3', 'Att läsa ett spår'), node('p', row?.description ?? trackingArticle.description));
    const lore = node('section', '');
    lore.className = 'chronicle-ereb-story';
    lore.append(node('small', 'Berättelse från Ereb Altor'), node('h3', trackingArticle.legend), node('p', trackingArticle.tale));
    text.replaceChildren(node('strong', trackingArticle.deck), technique, lore);
  } else if (row) {
    text.replaceChildren(node('p', row.description), ...story.body.map(p => node('p', p)));
  } else {
    text.replaceChildren(node('strong', story.deck), ...story.body.map(p => node('p', p)));
  }
  if (row) void loadSkillImage(image, row, 'illustration', () => openedArticle === serial && dialog.open);
}
const spellRows = new Map();
function spellRow(key) {
  if (!spellRows.has(key)) {
    const pending = Promise.resolve().then(() => window.dbJson(
      'rule_spells?select=spell_key,illustration_path,cutout_path,range_text,duration_text,psy_cost_text&spell_key=eq.' + encodeURIComponent(key) + '&limit=1'
    )).then(rows => {
      if (rows?.[0]?.spell_key !== key) throw Error('Besvärjelsen saknas');
      return rows[0];
    });
    spellRows.set(key, pending);
    pending.catch(() => spellRows.delete(key));
  }
  return spellRows.get(key);
}
async function loadSpellImage(image, key, kind, isCurrent) {
  try {
    const row = await spellRow(key);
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
    if (isCurrent()) console.warn('ARCANE NEWS spell illustration unavailable.', error);
  }
}
let openedArticle = 0;
function readSpell(story, image, text, serial) {
  const article = spellArticles[story.id];
  const facts = node('section', '');
  facts.className = 'chronicle-weapon-facts';
  const values = node('div', 'Hämtar grundvärden …');
  values.setAttribute('aria-live', 'polite');
  facts.append(node('h3', 'Grundvärden i spelet'), values);
  const lore = node('section', '');
  lore.className = 'chronicle-ereb-story';
  lore.append(node('small', 'Berättelse från Ereb Altor'), node('h3', article.legend), node('p', article.tale));
  text.replaceChildren(node('strong', story.deck), ...story.body.map(p => node('p', p)), facts, lore);
  void spellRow(story.id).then(row => {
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
  void loadSpellImage(image, story.id, 'illustration', () => openedArticle === serial && dialog.open);
}
function presentStory(story) {
  if (story.category === 'Besvärjelser' && Object.hasOwn(spellArticles, story.id)) {
    return {...story, ...spellArticles[story.id], spellNews: true};
  }
  if (story.registrySkill) return {...story, skillNews: story.registrySkill.id};
  if (story.category === 'Färdigheter' && Object.hasOwn(skillKeys, story.id)) {
    const copy = story.id === 'Spåra' ? trackingArticle : {};
    return {...story, ...copy, skillNews: skillKeys[story.id]};
  }
  return story;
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
function read(story, src, news) {
  const isWeapon = Boolean(story.weapon_image_path);
  const serial = ++openedArticle;
  readerPerson = story.category === 'Personer' ? { story, src, news } : null;
  dialog.classList.toggle('chronicle-person-reader', Boolean(readerPerson));
  dialog.classList.toggle('chronicle-spell-reader', Boolean(story.spellNews));
  dialog.classList.toggle('chronicle-skill-reader', Boolean(story.skillNews));
  dialog.classList?.toggle('chronicle-weapon-reader', isWeapon);
  const illustration = dialog.querySelector('img');
  if ((isWeapon || story.spellNews || story.skillNews) && !illustration.parentElement.classList.contains('chronicle-armory-stage')) {
    const stage = node('div', '');
    stage.className = 'chronicle-armory-stage';
    illustration.before(stage);
    stage.append(illustration);
  }
  setArticleImage(illustration, story, src);
  if (story.spellNews) illustration.alt = 'Illustration: ' + story.leadTitle;
  if (story.skillNews) illustration.alt = 'Illustration: ' + story.title;
  dialog.querySelector('small').textContent = isWeapon ? 'Arcane News · Vapen' : (story.spellNews || story.skillNews) ? 'Arcane News · ' + story.category : story.category;
  dialog.querySelector('h2').textContent = story.title;
  const text = dialog.querySelector('.chronicle-text');
  if (story.spellNews) readSpell(story, illustration, text, serial);
  else if (story.skillNews) readSkill(story, illustration, text, serial);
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
  } else if(news){
    text.replaceChildren(...(news.headline?[node('h3',news.headline)]:[]),...news.paragraphs.map(p=>node('p',p)));
    for(const paragraph of text.querySelectorAll('p'))paragraph.style.whiteSpace='pre-line';
  } else text.replaceChildren(node('strong', story.deck), ...story.body.map(p => node('p', p)));
  dialog.showModal();
}
function render(campaign, day, reviewedCharacterIds, skillRows) {
  issueSkillRows = skillRows;
  issueDay = day;
  issueCampaign = campaign;
  portraitCards.clear();
  const edition = newsEdition(storiesWithSkillRegistry(stories, skillRows), weaponStories, campaign, day, reviewedCharacterIds);
  const cards = edition.map(presentStory).map((story, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    const isWeapon = Boolean(story.weapon_image_path);
    button.className = isWeapon ? 'chronicle-card chronicle-weapon-card' : 'chronicle-card';
    if (isWeapon) button.dataset.newsWeapon = story.id;
    if (story.spellNews) {
      button.classList.add('chronicle-spell-card');
      button.dataset.spellNews = story.id;
    }
    if (story.skillNews) {
      button.classList.add('chronicle-skill-card');
      button.dataset.skillNews = story.skillNews;
    }
    const isPerson = story.category === 'Personer';
    if (isPerson) button.classList.add('chronicle-person-card');
    if (['arcane-banner-skymning', 'arcane-trophy-room-v2.2'].includes(story.id)) button.dataset.landscape = '';
    button.setAttribute('aria-haspopup', 'dialog');
    // Keep the desk background while the correctly framed spell art decodes.
    // Use the cutout on the cover and keep the full illustration in the reader.
    const src = isWeapon ? weaponImageUrl(story) : (isPerson || story.spellNews) ? null : verifiedHonorImageUrl(story);
    const image = document.createElement('img');
    setArticleImage(image, story, src);
    image.alt = '';
    const copy = document.createElement('span');
    copy.className = 'chronicle-copy';
    const teaser = index > 0 ? (story.bannerDeck ?? story.deck) : story.deck;
    copy.append(node('small', story.category), node('strong', (index > 0 ? story.bannerTitle : story.leadTitle) ?? story.title), node('span', teaser));
    if (story.spellNews) void loadSpellImage(image, story.id, 'cutout', () => button.isConnected);
    if (story.registrySkill) void loadSkillImage(image, story.registrySkill, index ? 'icon' : 'illustration', () => button.isConnected);
    // Only the narrow banner needs a separate crop. The lead follows its square frame.
    if (story.spellNews && index > 0) {
      const art = node('span', '');
      art.className = 'chronicle-spell-art';
      art.setAttribute('aria-hidden', 'true');
      art.append(image);
      button.append(art, copy);
    } else if (isWeapon && index > 0) {
      const detail = node('span', '');
      detail.className = 'chronicle-weapon-detail';
      detail.setAttribute('aria-hidden', 'true');
      detail.append(image);
      button.append(detail, copy);
    } else if (isPerson) {
      const portrait = node('span', '');
      portrait.className = 'chronicle-shoulder-art';
      portrait.setAttribute('aria-hidden', 'true');
      portrait.append(image);
      portraitCards.set(story.id, { image, story, src: null });
      button.append(portrait, copy);
    } else button.append(image, copy);
    if (index > 0) applyNewsBackground(button, newsKeys[story.category]);
    else {
      button.dataset.newsLead = story.id;
      applyNewsBackground(button, leadBackground(story.id), true);
    }
    button.addEventListener('click', () => read(story, isPerson ? portraitCards.get(story.id)?.src : src, isPerson ? portraitCards.get(story.id)?.news : null));
    return button;
  });
  grid.replaceChildren(...cards);
}
dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

function resetReader() {
  if (dialog.open) dialog.close();
  if (readerPerson) setArticleImage(dialog.querySelector('img'), readerPerson.story, null);
  if (readerPerson?.news) dialog.querySelector('.chronicle-text').replaceChildren();
  readerPerson = null;
}
function clearIssue() {
  issueDay = issueCampaign = issueAccount = issueRequiredStories = issueSkillRows = undefined;
  portraitCards.clear();
  grid.replaceChildren();
}
function refresh() {
  if (!login.classList.contains('hidden')) {
    resetReader();
    clearIssue();
    return;
  }
  const campaign = typeof centralCampaignId === 'undefined' ? null : centralCampaignId;
  const account = typeof activeUser === 'function' ? (activeUser()?.id ?? null) : null;
  if (issueDay !== undefined && (issueCampaign !== campaign || issueAccount !== account)) {
    resetReader();
    clearIssue();
  }
  // Do not briefly render the hall edition or use a cached sheet while the
  // signed-in account's authorized campaign roster is still being loaded.
  const loadingRoster = typeof centralReady !== 'undefined' && !centralReady;
  if (loadingRoster) {
    for (const portrait of portraitCards.values()) {
      portrait.news = null;
      if (!portrait.src) continue;
      portrait.src = null;
      setArticleImage(portrait.image, portrait.story, null);
    }
    if (readerPerson?.src || readerPerson?.news) resetReader();
    return;
  }
  const day = stockholmNewsDay();
  const roster = campaign && account && typeof centralReady !== 'undefined' && centralReady &&
    typeof chars !== 'undefined' ? chars : [];
  const reviewedCharacterIds=new Set(stories.filter(story=>story.requiresCharacterNews&&personNews(story.id,campaign,roster)).map(story=>story.id));
  const requiredStories=[...reviewedCharacterIds].join(',');
  // Reuse the same authenticated snapshot as Admin → Färdigheter.
  const skillRows = account && typeof ruleSkillsLoaded !== 'undefined' && ruleSkillsLoaded &&
    typeof ruleSkills !== 'undefined' ? ruleSkills : undefined;
  if (issueDay !== day || issueRequiredStories !== requiredStories || issueSkillRows !== skillRows) {
    issueAccount = account;issueRequiredStories=requiredStories;
    render(campaign, day, reviewedCharacterIds, skillRows);
  }
  for (const [id, portrait] of portraitCards) {
    portrait.news = personNews(id,campaign,roster);
    const src = personArt(id, roster);
    if (src === portrait.src) continue;
    portrait.src = src;
    setArticleImage(portrait.image, portrait.story, src);
  }
  // The open article may no longer be in today's issue. Inspect its own
  // authorization, not whether it happens to be in the new selection.
  if (readerPerson?.news && !personNews(readerPerson.story.id,campaign,roster)) resetReader();
  if (readerPerson?.src) {
    const src = personArt(readerPerson.story.id, roster);
    if (!src) resetReader();
    else if (src !== readerPerson.src) {
      readerPerson.src = src;
      setArticleImage(dialog.querySelector('img'), readerPerson.story, src);
    }
  }
}
window.aleaRefreshChronicleEdition = refresh;
new MutationObserver(refresh).observe(login, { attributes: true, attributeFilter: ['class'] });
new MutationObserver(() => {
  if (!document.getElementById('landing').classList.contains('hidden')) refresh();
}).observe(document.getElementById('landing'), { attributes: true, attributeFilter: ['class'] });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
// Follow midnight also for players who stay on the page, without adding a network poll.
window.setInterval?.(() => { if (!document.hidden) refresh(); }, 30_000);
refresh();
