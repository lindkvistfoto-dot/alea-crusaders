const edition = new Map([
  ['skelettbyns hemlighet', {
    title: 'Skelettbyns hemlighet',
    artwork: new URL('./skelettbyn-campaign-poster.webp', import.meta.url).href,
    blurb: 'I en by där vägen nästan har vuxit igen lyser ännu ett fönster.',
  }],
]);

let mountedCampaign;
let mountedAccount;
function el(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value) node.textContent = value;
  return node;
}

export function refreshCampaignPoster(context) {
  const slot = document.getElementById('currentCampaignPoster');
  const dialog = document.getElementById('currentCampaignIntro');
  if (!slot || !dialog) return;
  const story = context && edition.get(context.name?.trim().toLocaleLowerCase('sv-SE'));
  const campaign = story ? context.id : null;
  const account = story ? context.account : null;
  if (mountedCampaign === campaign && mountedAccount === account) return;
  mountedCampaign = campaign;
  mountedAccount = account;
  if (dialog.open) dialog.close();
  slot.replaceChildren();
  dialog.replaceChildren();
  slot.hidden = !story;
  if (!story) return;

  const card = el('button', 'campaign-poster');
  card.type = 'button';
  card.setAttribute('aria-haspopup', 'dialog');
  card.setAttribute('aria-label', 'Öppna kampanjen: ' + story.title);
  const art = el('img', 'campaign-poster-art');
  art.src = story.artwork;
  art.alt = '';
  art.decoding = 'async';
  art.width = 800;
  art.height = 1200;
  art.addEventListener('error', () => { art.hidden = true; }, { once: true });
  const label = el('span', 'campaign-poster-plaque', 'Aktuell kampanj');
  const copy = el('span', 'campaign-poster-copy');
  const divider = el('span', 'campaign-poster-divider');
  divider.setAttribute('aria-hidden', 'true');
  copy.append(el('strong', 'campaign-poster-title', story.title), divider,
    el('span', 'campaign-poster-link', 'Öppna kampanjen →'));
  card.append(art, label, copy);
  slot.append(card);

  const closeForm = el('form');
  closeForm.method = 'dialog';
  closeForm.append(el('button', 'btn', 'Stäng ×'));
  const heading = el('h2', '', story.title);
  heading.id = 'currentCampaignIntroTitle';
  const actions = el('div', 'campaign-poster-actions');
  const meetings = el('button', 'btn', 'Spelmöten');
  meetings.type = 'button';
  const map = el('button', 'btn', 'Öppna kartan');
  map.type = 'button';
  meetings.addEventListener('click', () => { dialog.close(); window.openGameSessionPanel?.(); });
  map.addEventListener('click', () => { dialog.close(); window.openMap?.(); });
  actions.append(meetings, map);
  dialog.append(closeForm, el('p', 'campaign-poster-kicker', 'Aktuell kampanj'), heading,
    el('p', '', story.blurb), actions);
  card.addEventListener('click', () => { if (!slot.hidden && !dialog.open) dialog.showModal(); });
}
