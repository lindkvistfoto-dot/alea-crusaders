// ARCANE AWARD SYSTEM V2.1 frames and fixed gem assets, shared by admin and Trophy Room.
(function (root) {
  'use strict';
  const AWARD_FRAME_KEYS = Object.freeze({
    bronze: 'arcane-award-frame-bronze',
    silver: 'arcane-award-frame-silver',
    gold: 'arcane-award-frame-gold'
  });
  const AWARD_TIERS = Object.freeze(['bronze', 'silver', 'gold']);
  const AWARD_ACCENTS = Object.freeze([
    'red','blue','green','yellow','orange','purple','pink','turquoise',
    'cyan','black','white','brown','light-gray','dark-gray','amber'
  ]);
  const GEM_POSITIONS = Object.freeze({
    top: Object.freeze({ x: 49.955223945159325, y: 7.3, s: 11.6, form: 'diamond' }),
    right: Object.freeze({ x: 91.6, y: 49.3, s: 9.8, form: 'diamond' }),
    bottom: Object.freeze({ x: 50.038125624977305, y: 94.0, s: 8.2, form: 'diamond' }),
    left: Object.freeze({ x: 8.245696851589353, y: 49.1, s: 9.4, form: 'diamond' }),
    crown: Object.freeze({ x: 50.4, y: 84.99007316678366, s: 18.4, form: 'round' })
  });
  const ACCENT_HEX = Object.freeze({
    red:'#b51232',blue:'#3189d6',green:'#398c53',yellow:'#edc634',orange:'#e88324',
    purple:'#8e57b7',pink:'#d96b9c',turquoise:'#36b8ae',cyan:'#39c6d3',
    black:'#202020',white:'#f4f0e7',brown:'#835532','light-gray':'#c7c9cc',
    'dark-gray':'#55585c',amber:'#d89a24'
  });

  const TIER_LABELS = Object.freeze({ bronze: 'Brons', silver: 'Silver', gold: 'Guld' });
  // The 1254px HERMES revision registered these three masters under permuted keys.
  // All other revisions follow the canonical tier key. See ARCANE_AWARDS_V3.md.
  const FRAME_MATERIAL = Object.freeze({
    'c59bb2128a313b85972fc63fc50b2726925256d3308ed02eed30302c8db73876': 'gold',
    '6ed080a3d384641a6fc78a1d68e26e1fa3aa587ec4ef87cf471a7d1a19c20a05': 'bronze',
    'e86359cb41f7d66cdbac90a26468c7a112ccf61a5664f6abf78fcdb9a077bdc7': 'silver',
  });
  const STAR_KEY = 'arcane-badge-star-master';
  const accentCache = new Map();

  function earnedGoldStars(value) {
    return [1, 2, 3].includes(value) ? value : 0;
  }

  function mountStars(marker, value, url) {
    const count = earnedGoldStars(value);
    marker.classList.add('arcane-badge-stars');
    marker.replaceChildren();
    marker.hidden = !count || !url;
    if (marker.hidden) return;
    marker.setAttribute('role', 'img');
    marker.setAttribute('aria-label', count === 1 ? '1 guldstjärna' : count + ' guldstjärnor');
    for (let index = 0; index < count; index++) {
      const star = marker.ownerDocument.createElement('img');
      star.src = url;
      star.alt = '';
      marker.append(star);
    }
  }

  function awardFrameKey(tier) {
    return AWARD_TIERS.includes(tier) ? AWARD_FRAME_KEYS[tier] : null;
  }

  function frameUrlFor(tier, resolve) {
    const canonical = resolve(awardFrameKey(tier));
    const material = url => FRAME_MATERIAL[url?.split('/').pop()?.split('.')[0]];
    if (!material(canonical) || material(canonical) === tier) return canonical;
    return Object.values(AWARD_FRAME_KEYS).map(resolve).find(url => material(url) === tier);
  }

  async function accentFor(selection, motifUrl) {
    if (AWARD_ACCENTS.includes(selection)) return selection;
    if (!motifUrl) return 'red';
    if (!accentCache.has(motifUrl)) {
      if (accentCache.size >= 64) accentCache.delete(accentCache.keys().next().value);
      accentCache.set(motifUrl, detectAwardAccentFromUrl(motifUrl).catch(() => {
        accentCache.delete(motifUrl);
        return 'red';
      }));
    }
    return accentCache.get(motifUrl);
  }

  function awardRenderLayers(imageAssetId, tier, accent = 'red') {
    const metal = awardFrameKey(tier);
    const color = AWARD_ACCENTS.includes(accent) ? accent : 'red';
    return {
      imageAssetId: Object.values(AWARD_FRAME_KEYS).includes(imageAssetId) ? null : imageAssetId,
      tier: metal ? tier : null, frameAssetKey: metal, accent: color,
      diamond: metal && 'arcane-award-gem-diamond-' + color,
      round: metal && 'arcane-award-gem-round-' + color
    };
  }

  function mountAward(art, layers, resolve, label) {
    const doc = art.ownerDocument;
    art.classList.add('arcane-award-mount');
    art.replaceChildren();
    art.dataset.awardMetal = layers.tier || '';
    art.dataset.awardAccent = layers.accent;
    function image(role, url, alt = '') {
      if (!url) return null;
      const node = doc.createElement('img');
      node.className = 'arcane-award-' + role;
      node.src = url;
      node.alt = alt;
      node.draggable = false;
      art.append(node);
      return node;
    }
    if (!image('motif', layers.imageAssetId && resolve(layers.imageAssetId), label)) {
      const fallback = doc.createElement('span');
      fallback.className = 'arcane-award-label';
      fallback.textContent = label;
      art.append(fallback);
    }
    if (!layers.tier) return;
    const crown = doc.createElement('span');
    crown.className = 'arcane-award-crown-background';
    crown.style.setProperty('--award-accent', ACCENT_HEX[layers.accent]);
    crown.setAttribute('aria-hidden', 'true');
    art.append(crown);
    for (const [position, point] of Object.entries(GEM_POSITIONS)) {
      const gem = image('gem', resolve(layers[point.form]));
      if (!gem) continue;
      gem.dataset.gemPosition = position;
      gem.style.left = point.x + '%';
      gem.style.top = point.y + '%';
      gem.style.width = point.s + '%';
      gem.style.height = point.s + '%';
    }
    image('frame', frameUrlFor(layers.tier, resolve));
  }

  function awardAccentFromHue(hue, brightness) {
    if (hue < 15 || hue >= 345) return 'red';
    if (hue < 38) return brightness < .48 ? 'brown' : 'orange';
    if (hue < 52) return 'amber';
    if (hue < 72) return 'yellow';
    if (hue < 150) return 'green';
    if (hue < 175) return 'turquoise';
    if (hue < 200) return 'cyan';
    if (hue < 255) return 'blue';
    if (hue < 290) return 'purple';
    return 'pink';
  }

  async function detectAwardAccent(file) {
    if (typeof createImageBitmap !== 'function') return 'red';
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 64;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return 'red';
      context.drawImage(bitmap, 0, 0, 64, 64);
      const pixels = context.getImageData(0, 0, 64, 64).data;
      const bins = new Map();
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 180) continue;
        const r = pixels[i] / 255, g = pixels[i + 1] / 255, b = pixels[i + 2] / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
        if (max < .12 || delta < .12) continue;
        let hue = 0;
        if (max === r) hue = ((g - b) / delta + 6) % 6;
        else if (max === g) hue = (b - r) / delta + 2;
        else hue = (r - g) / delta + 4;
        hue *= 60;
        const key = Math.floor(hue / 15);
        const weight = delta * (.5 + max);
        const bin = bins.get(key) || { x: 0, y: 0, weight: 0, brightness: 0 };
        const radians = hue * Math.PI / 180;
        bin.x += Math.cos(radians) * weight;
        bin.y += Math.sin(radians) * weight;
        bin.brightness += max * weight;
        bin.weight += weight;
        bins.set(key, bin);
      }
      const dominant = [...bins.values()].sort((a, b) => b.weight - a.weight)[0];
      if (!dominant) return 'red';
      const hue = (Math.atan2(dominant.y, dominant.x) * 180 / Math.PI + 360) % 360;
      return awardAccentFromHue(hue, dominant.brightness / dominant.weight);
    } finally {
      bitmap.close?.();
    }
  }


  async function detectAwardAccentFromUrl(url) {
    const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!response.ok) throw new Error('Kunde inte läsa utmärkelsebilden för färganalys.');
    return detectAwardAccent(await response.blob());
  }

  function systemAssetUrl(path){
   if(typeof path!=='string'||!/^hermes\/system-asset\/[a-z0-9][a-z0-9_.-]*\/[a-f0-9]{64}\.webp$/.test(path)||!root.ALEA_SUPABASE_CONFIG?.url)return null;
   return root.ALEA_SUPABASE_CONFIG.url.replace(/\/$/,'')+'/storage/v1/object/public/alea-hermes-public/'+path.split('/').map(encodeURIComponent).join('/');
  }
  // Resolve just this character's visible art. An unavailable private motif must
  // not prevent independent CORE motifs, frames or other walls from rendering.
  async function trophyImageUrls(keys){
   const unique=[...new Set(keys.filter(Boolean))];
   const core=unique.filter(key=>/^arcane-[a-z0-9_.-]+$/.test(key));
   const managed=unique.filter(key=>key.startsWith('hermes-alea:'));
   const urls=new Map();
   await Promise.all([
    ...Array.from({length:Math.ceil(core.length/30)},async (_,i)=>{
     const batch=core.slice(i*30,i*30+30);
     const rows=await root.dbJson('arcane_system_assets?select=asset_key,asset_path&asset_key=in.('+batch.join(',')+')');
     for(const row of rows||[])urls.set(row.asset_key,systemAssetUrl(row.asset_path));
    }),
    ...managed.map(async key=>{
     try{urls.set(key,await root.aleaHermesAssetResolver.signedDisplayUrl(key))}
     catch{console.warn('Troférummets signerade motiv kunde inte hämtas.')}
    })
   ]);
   return urls;
  }


  // Resolve motifs first so a missing manual override can be sampled from the actual image.
  async function prepareAwards(entries) {
    const motifs = await trophyImageUrls(entries.map(entry => entry.definition.image_asset_id));
    const layers = await Promise.all(entries.map(async ({definition, tier}) => {
      const accent = awardFrameKey(tier)
        ? await accentFor(definition.badge_frame_assets?.accent_color, motifs.get(definition.image_asset_id))
        : null;
      return awardRenderLayers(definition.image_asset_id, tier, accent);
    }));
    const frameKeys = layers.some(layer => layer.tier) ? Object.values(AWARD_FRAME_KEYS) : [];
    const mounts = await trophyImageUrls([...frameKeys, ...layers.flatMap(layer => [layer.diamond, layer.round])]);
    const urlFor = key => motifs.get(key) || mounts.get(key);
    return entries.map(({definition}, i) => art => mountAward(art, layers[i], urlFor, definition.name));
  }

  async function mountGrantedMessage(art, grantId) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(grantId)) return;
    const [grant] = await root.dbJson('arcane_trophy_public_grants?select=honor_id,award_tier&grant_id=eq.' + grantId);
    if (!grant) return;
    const [definition] = await root.dbJson('arcane_trophy_public_definitions?select=id,name,image_asset_id,badge_frame_assets&category=eq.award&id=eq.' + encodeURIComponent(grant.honor_id));
    if (!definition) return;
    const [mount] = await prepareAwards([{definition, tier:grant.award_tier}]);
    mount(art);
    art.hidden = false;
  }
  root.ArcaneAwardRenderer = Object.freeze({
    AWARD_FRAME_KEYS, AWARD_TIERS, AWARD_ACCENTS, TIER_LABELS, STAR_KEY,
    earnedGoldStars, mountStars, accentFor, awardFrameKey, frameUrlFor, awardRenderLayers, mountAward,
    systemAssetUrl, trophyImageUrls, prepareAwards, mountGrantedMessage
  });
})(typeof window !== 'undefined' ? window : globalThis);
