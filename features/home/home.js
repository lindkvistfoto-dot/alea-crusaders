/* Alea Crusaders v0.35.62 — landing page and character navigation.
 * Existing home (#home) remains the character roster; this module owns #landing.
 * Gallery images can be extended by adding approved image assets to HOME_GALLERY.
 */
(function () {
  'use strict';
  const HOME_GALLERY = [
    { src: './assets/targans-gille-clean.jpg', title: 'Targans Gille', subtitle: 'En värld full av äventyr' },
    { src: './assets/innkeeper-hero.jpg', title: 'Värdshuset', subtitle: 'Där varje berättelse börjar' },
    { src: './features/character/assets/gandalf-hall.webp', title: 'Sagornas salar', subtitle: 'Vägen vidare väntar' }
  ];
  let currentIndex = -1;
  let characterMode = false;
  const el = id => document.getElementById(id);
  const landing = el('landing');
  const roster = el('home');
  if (!landing || !roster || typeof window.goHome !== 'function') return;
  const previousGoHome = window.goHome;
  // Load the magazine with its route, independently of the dice renderer.
  void import('./chronicle.js').catch(error => console.error('Arcane Chronicle kunde inte öppnas', error));

  // ARCANE CHRONICLE design pilot: static content only, no DB writes.
  function mountChronicleDraft() {
    if (el('arcaneChronicleDraft')) return;
    const block = document.createElement('section');
    block.id = 'arcaneChronicleDraft';
    block.className = 'arcane-chronicle-draft';
    block.setAttribute('aria-label', 'Arcane Chronicle — fyra artiklar');
    const articles = [
      {category:'HJÄLTAR',title:'Evalin Hugger',subtitle:'Äventyraren från Caddo',icon:'♟',body:'Evalins ordinarie Battlepose ska monteras som en riktig fysisk spelpjäs på HEXAGONIA LOW ANGLE-bas. Bildkoppling återstår.'},
      {category:'MAGI & FÄRDIGHETER',title:'Beskyddare',subtitle:'En besvärjelse om skydd och kraft',icon:'✧',body:'Här visas besvärjelsens berättande artikel. I nästa fas hämtas text och ordinarie bild från besvärjelsens databaspost.'},
      {category:'EREB ALTOR',title:'Tvåhandssvärd',subtitle:'Legenden om Järnväktarens ed',icon:'⚔',body:'Det berättas att Arved av Kardien höll en bergsfästnings port med det stora svärdet Järnväktarens ed tills de sista försvararna nått säkerhet. Nyskriven världsfiktion, inte etablerad kanon.'},
      {category:'HEDER',title:'Perfektionisten',subtitle:'Det särskilda handlaget',icon:'✹',body:'Utmärkelsens beskrivning och bild ska i nästa fas hämtas från dess befintliga databaspost.'}
    ];
    const heading = document.createElement('div');
    heading.className = 'arcane-chronicle-heading';
    heading.innerHTML = '<span>BERÄTTELSER UR EREB ALTOR</span><h2>Arcane Chronicle</h2><p>Fyra röster ur en levande värld</p>';
    block.append(heading);
    const grid = document.createElement('div');
    grid.className = 'arcane-chronicle-grid';
    articles.forEach(article => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'arcane-chronicle-card';
      const art = document.createElement('span');
      art.className = 'arcane-chronicle-art';
      art.textContent = article.icon;
      art.setAttribute('aria-hidden','true');
      const copy = document.createElement('span');
      copy.className = 'arcane-chronicle-copy';
      for (const [cls,value] of [['category',article.category],['title',article.title],['subtitle',article.subtitle]]) {
        const item = document.createElement('span');
        item.className = cls;
        item.textContent = value;
        copy.append(item);
      }
      card.append(art,copy);
      card.addEventListener('click', () => {
        const dialog = el('arcaneChronicleDialog');
        if (!dialog) return;
        dialog.querySelector('[data-chronicle-category]').textContent = article.category;
        dialog.querySelector('[data-chronicle-title]').textContent = article.title;
        dialog.querySelector('[data-chronicle-body]').textContent = article.body;
        if (!dialog.open) dialog.showModal();
      });
      grid.append(card);
    });
    block.append(grid);
    const note = document.createElement('p');
    note.className = 'arcane-chronicle-note';
    note.textContent = 'DESIGNUTKAST — bildsymboler är platshållare. Inga databaser är kopplade.';
    block.append(note);
    const cinematic = landing.querySelector('.landing-cinematic');
    if (cinematic) cinematic.before(block);
    else landing.prepend(block);
    const dialog = document.createElement('dialog');
    dialog.id = 'arcaneChronicleDialog';
    dialog.className = 'arcane-chronicle-dialog';
    dialog.innerHTML = '<div data-chronicle-category class="category"></div><h2 data-chronicle-title></h2><p data-chronicle-body></p><button type="button">Stäng</button>';
    dialog.querySelector('button').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    document.body.append(dialog);
  }
  mountChronicleDraft();

  // Reuse the existing domain resolvers and the equipment-view figure source.
  async function hydrateChronicleImages() {
    const host = el('arcaneChronicleDraft');
    if (!host || typeof dbJson !== 'function') return;
    const cards = host.querySelectorAll('.arcane-chronicle-card');
    if (cards.length !== 4) return;
    function paint(index, url, alt) {
      if (!url) return;
      const stage = cards[index].querySelector('.arcane-chronicle-art');
      if (!stage) return;
      const img = document.createElement('img');
      img.alt = alt;
      img.loading = 'lazy';
      img.className = 'arcane-chronicle-real-image';
      img.addEventListener('load', () => stage.replaceChildren(img), {once:true});
      img.src = url;
    }
    try {
      const spells = await dbJson('rule_spells?select=name,illustration_path,image_path&name=ilike.BESKYDDARE&limit=1');
      const spell = spells?.[0];
      // The illustration bucket is resolved through the app's existing magic-art adapter.
      const spellPath = spell?.illustration_path || spell?.image_path;
      const magicResolvers = [window.aleaSpellArt,window.aleaMagicArt,window.aleaSpellIllustrations];
      for (const resolver of magicResolvers) {
        const url = resolver?.src?.(spellPath) || resolver?.url?.(spellPath);
        if (url) { paint(1,url,'Beskyddare'); break; }
      }
    } catch (error) { console.warn('Chronicle spell image unavailable',error); }
    try {
      const weapons = await dbJson('rule_weapons?select=name,image_path,image_asset_id&name=ilike.Tvåhandssvärd&limit=1');
      const weapon = weapons?.[0];
      paint(2,window.aleaEquipmentArt?.src?.(weapon?.image_asset_id || weapon?.image_path),'Tvåhandssvärd');
    } catch (error) { console.warn('Chronicle weapon image unavailable',error); }
    try {
      const evalin = typeof chars !== 'undefined' && Array.isArray(chars)
        ? chars.find(c => /evalin hugger/i.test(c.name || ''))
        : null;
      const image = evalin?.figureImages?.base;
      if (typeof image === 'string' && /^data:image\\/(png|jpeg|webp);base64,/.test(image)) paint(0,image,'Evalin Hugger — helfigur');
    } catch (error) { console.warn('Chronicle character image unavailable',error); }
    // Honor artwork intentionally remains unresolved until its authoritative
    // published asset is identified; never substitute a fabricated medal.
  }
  window.aleaChronicleRefreshImages = hydrateChronicleImages;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !landing.classList.contains('hidden')) hydrateChronicleImages();
  });



  function activeSections() {
    return Array.from(document.querySelectorAll('main > section[id]'));
  }
  function hideSection(section, hidden) {
    if (section && section.classList.contains('hidden') !== hidden) {
      section.classList.toggle('hidden', hidden);
    }
  }
  function setNavigation() {
    const home = el('landingHomeNavBtn');
    const bannerHome = el('aleaBannerHomeLink');
    const characters = el('landingCharactersNavBtn');
    const landingCurrent = !landing.classList.contains('hidden') ? 'page' : 'false';
    if (home) home.setAttribute('aria-current', landingCurrent);
    if (bannerHome) bannerHome.setAttribute('aria-current', landingCurrent);
    if (characters) characters.setAttribute('aria-current', (!roster.classList.contains('hidden') || !el('view')?.classList.contains('hidden')) ? 'page' : 'false');
  }
  function chooseImage(index) {
    if (!HOME_GALLERY.length) return;
    currentIndex = (index + HOME_GALLERY.length) % HOME_GALLERY.length;
    const item = HOME_GALLERY[currentIndex];
    const image = el('landingHeroImage');
    if (image) {
      image.onerror = function () {
        this.onerror = null;
        this.style.opacity = '0';
        el('landingHeroFallback')?.classList.remove('hidden');
      };
      image.onload = function () {
        this.style.opacity = '1';
        el('landingHeroFallback')?.classList.add('hidden');
      };
      image.src = item.src;
      image.alt = item.title;
    }
    if (el('landingImageTitle')) el('landingImageTitle').textContent = item.title;
    if (el('landingImageSubtitle')) el('landingImageSubtitle').textContent = item.subtitle;
    const indicators = el('landingGalleryDots');
    if (indicators) {
      indicators.replaceChildren(...HOME_GALLERY.map((entry, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'landing-gallery-dot' + (i === currentIndex ? ' active' : '');
        button.setAttribute('aria-label', 'Visa bild ' + (i + 1) + ': ' + entry.title);
        button.setAttribute('aria-pressed', String(i === currentIndex));
        button.addEventListener('click', () => chooseImage(i));
        return button;
      }));
    }
  }
  function pickRandomImage() {
    if (!HOME_GALLERY.length) return;
    let next = Math.floor(Math.random() * HOME_GALLERY.length);
    if (HOME_GALLERY.length > 1 && next === currentIndex) {
      next = (next + 1 + Math.floor(Math.random() * (HOME_GALLERY.length - 1))) % HOME_GALLERY.length;
    }
    chooseImage(next);
  }

  function hideOtherPages(keep) {
    activeSections().forEach(section => {
      if (section.id !== keep) hideSection(section, true);
    });
  }

  function openLanding() {
    previousGoHome();
    characterMode = false;
    hideOtherPages('landing');
    hideSection(landing, false);
    pickRandomImage();
    hydrateChronicleImages();
    setNavigation();
    window.scrollTo?.(0, 0);
  }
  function openCharacters() {
    previousGoHome();
    characterMode = true;
    hideOtherPages('home');
    hideSection(roster, false);
    hideSection(landing, true);
    setNavigation();
    window.scrollTo?.(0, 0);
  }

  // Legacy buttons call goHome(), so it now means the genuine app landing page.
  window.goHome = openLanding;
  window.openLanding = openLanding;
  window.openCharacters = openCharacters;
  window.landingNextImage = function (delta) {
    chooseImage(currentIndex + (Number(delta) || 1));
  };
  window.landingRandomImage = pickRandomImage;

  // Legacy close-map/close-dice/close-admin paths still reveal #home directly.
  // Redirect those returns to the new landing page, without changing their state.
  let syncing = false;
  function reconcile() {
    if (syncing) return;
    syncing = true;
    try {
      const otherVisible = activeSections().some(section =>
        section.id !== 'home' && section.id !== 'landing' && !section.classList.contains('hidden')
      );
      if (otherVisible) {
        hideSection(landing, true);
        hideSection(roster, true);
      } else if (!roster.classList.contains('hidden')) {
        hideSection(landing, true);
        if (!characterMode) {
          hideSection(roster, true);
          hideSection(landing, false);
        }
      } else if (characterMode) {
        hideSection(landing, true);
      } else if (el('loginScreen')?.classList.contains('hidden')) {
        hideSection(landing, false);
      }
      setNavigation();
    } finally {
      syncing = false;
    }
  }
  const observer = new MutationObserver(() => reconcile());
  for (const page of activeSections()) {
    observer.observe(page, { attributes: true, attributeFilter: ['class'] });
  }
  // A player opening a page from the header should never keep the hero over it.
  const header = document.querySelector('header');
  header?.addEventListener('click', event => {
    const btn = event.target.closest?.('button');
    if (btn && /^(shopNavBtn|alchemyNavBtn|innNavBtn|combatNavBtn|mapNavBtn|diceNavBtn|materialNavBtn|journalNavBtn)$/.test(btn.id)) {
      hideSection(landing, true);
    }
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reconcile();
  });

  // Before authentication the app's existing login page remains authoritative.
  hideSection(roster, true);
  if (currentIndex === -1) pickRandomImage();
  reconcile();
})();